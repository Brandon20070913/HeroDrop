/**
 * CapeSwap AI features: the server addresses the site calls.
 *
 *   GET  /api/ai/features     which features are on: { snap, import, ask }
 *   POST /api/ai/snap         Snap and list: photos in, suggested listing out
 *   POST /api/ai/import/read  Import your listings: reads the listings file from eBay
 *   POST /api/ai/import/map   Import your listings: turns the next 20 rows into drafts
 *   POST /api/ai/ask          Ask about this item: a shopper's question, answered from the listing
 *   POST /api/ai/photos/start Add all your photos at once: starts an AI sort (3 a day per seller)
 *   POST /api/ai/photos/match Add all your photos at once: which draft each group of photos shows
 *
 * Every answer is JSON. A failure is { ok: false, error } with one of these error codes, which
 * the site turns into a friendly message (and the seller can always fill in by hand):
 *   off, login, bad-request, not-found, bad-file, empty-file, expired, limit-day, limit-minute,
 *   busy, timeout, refused, failed
 */
const crypto = require('crypto');
const { types } = require('sharetribe-flex-sdk');

const { getSdk } = require('../api-util/sdk');
const { listingStats } = require('../api-util/capeswapListingStats');
const settings = require('../api-util/capeswapAi/settings');
const { AiError } = require('../api-util/capeswapAi/claudeClient');
const { createLimiter } = require('../api-util/capeswapAi/limits');
const marketplaceSetup = require('../api-util/capeswapAi/marketplaceSetup');
const { snapAndList, checkPhotos } = require('../api-util/capeswapAi/snap');
const { readEbayCsv } = require('../api-util/capeswapAi/ebayCsv');
const { mapRowsWithAi, buildDraft } = require('../api-util/capeswapAi/ebayImport');
const ask = require('../api-util/capeswapAi/ask');
const photoMatch = require('../api-util/capeswapAi/photoMatch');
const { visitorKey } = require('../api-util/capeswapAi/limits');

// CapeSwap: the listing type of collection items (src/util/capeswapCollection.js)
const COLLECTION_LISTING_TYPE = 'capeswap-collection';

const limiters = {
  snap: createLimiter({ perDay: settings.LIMITS.snapPerSellerPerDay }),
  importFiles: createLimiter({ perDay: settings.LIMITS.importFilesPerSellerPerDay }),
  ask: createLimiter({
    perDay: settings.LIMITS.askPerVisitorPerDay,
    perMinute: settings.LIMITS.askPerVisitorPerMinute,
  }),
  photoBatches: createLimiter({ perDay: settings.LIMITS.photoBatchesPerSellerPerDay }),
};

// Error code => HTTP status
const STATUSES = {
  off: 404,
  login: 401,
  'bad-request': 400,
  'not-found': 404,
  'bad-file': 400,
  'empty-file': 400,
  'photo-type': 415,
  expired: 410,
  'limit-day': 429,
  'limit-minute': 429,
  busy: 503,
  timeout: 504,
  refused: 422,
  failed: 502,
};

const sendError = (res, error, extra = {}) => {
  res
    .status(STATUSES[error] || 500)
    .json({ ok: false, error, ...extra })
    .end();
};

// AiError codes => what the site is told
const errorFor = e => {
  const code = e instanceof AiError ? e.code : 'failed';
  switch (code) {
    case 'not-configured':
      return 'off';
    case 'site-limit':
    case 'budget':
      return 'busy';
    case 'bad-request':
    case 'timeout':
    case 'refused':
      return code;
    default:
      return 'failed';
  }
};

// Failures where Claude gave no answer (so cost nothing, or close to it) don't use up the
// person's daily count.
const shouldRefund = error => ['off', 'busy', 'failed'].includes(error);

/**
 * The signed-in user's ID, or null for a visitor.
 */
const signedInUserId = async sdk => {
  try {
    const response = await sdk.currentUser.show();
    return response?.data?.data?.id?.uuid || null;
  } catch (e) {
    if (e && (e.status === 401 || e.status === 403)) {
      return null;
    }
    throw e;
  }
};

// One line for the owner to review in Render's log: search for "capeswap-ai-review".
// It holds the seller's user ID (to find them in Console) and what looked off. Nothing else.
const logForReview = entry => {
  console.log(`[capeswap-ai-review] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * GET /api/ai/features
 */
const features = (req, res) => {
  res
    .status(200)
    .set('Cache-Control', 'no-store')
    .json(settings.featureSwitches())
    .end();
};

/**
 * POST /api/ai/snap with { photos: [{ mediaType, data }] }
 * Answers { ok: true, suggestion, left } (left: checks left today).
 */
const snap = async (req, res) => {
  if (!settings.isFeatureOn('snap')) {
    return sendError(res, 'off');
  }

  let photos;
  try {
    photos = checkPhotos(req.body?.photos);
  } catch (e) {
    return sendError(res, 'bad-request');
  }

  const sdk = getSdk(req, res);
  let userId;
  try {
    userId = await signedInUserId(sdk);
  } catch (e) {
    return sendError(res, 'failed');
  }
  if (!userId) {
    return sendError(res, 'login');
  }

  const who = `user:${userId}`;
  const allowed = limiters.snap.take(who);
  if (!allowed.ok) {
    return sendError(res, `limit-${allowed.reason}`, {
      retryAfterSeconds: allowed.retryAfterSeconds,
    });
  }

  try {
    const setup = await marketplaceSetup.loadSetup(sdk);
    const suggestion = await snapAndList({ photos, setup });
    if (suggestion.knockoffSigns.length > 0) {
      logForReview({ feature: 'snap', sellerId: userId, signs: suggestion.knockoffSigns });
    }
    return res
      .status(200)
      .json({ ok: true, suggestion, left: limiters.snap.left(who) })
      .end();
  } catch (e) {
    const error = errorFor(e);
    if (shouldRefund(error)) {
      limiters.snap.refund(who);
    }
    return sendError(res, error);
  }
};

// ================ Import your listings ================ //

// The rows read from a seller's file wait here (in memory only) while they are turned into
// drafts, then are deleted: after the last group, or after 30 minutes. The file itself is
// never kept: it is read from the request and dropped.
const IMPORT_SESSION_MS = 30 * 60 * 1000;
const MAX_FILE_CHARACTERS = 5 * 1024 * 1024;
// importId => { userId, rows, createdAt, mapCalls, confirmedAt, imported }
const importSessions = new Map();

// User friction #41: the eBay item numbers already on this seller's CapeSwap listings (drafts,
// waiting, live or closed), so a second import of the same file doesn't make a second copy.
// Read with the seller's own sign-in. When it can't be read, the import goes on as before.
const IMPORTED_PAGES = 10;
const loadImportedItemNumbers = async sdk => {
  const found = new Set();
  if (!sdk?.ownListings?.query) {
    return found;
  }
  try {
    for (let page = 1; page <= IMPORTED_PAGES; page += 1) {
      const response = await sdk.ownListings.query({
        states: ['draft', 'pendingApproval', 'published', 'closed'],
        perPage: 100,
        page,
      });
      (response?.data?.data || []).forEach(l => {
        const itemNumber = l?.attributes?.privateData?.capeswapAi?.ebayItemNumber;
        if (itemNumber) {
          found.add(`${itemNumber}`);
        }
      });
      const totalPages = response?.data?.meta?.totalPages || 1;
      if (page >= totalPages) {
        break;
      }
    }
  } catch (e) {
    console.log('capeswap-ai: could not read earlier imports', e?.message || e);
  }
  return found;
};

const forgetOldImports = () => {
  const now = Date.now();
  importSessions.forEach((session, id) => {
    if (now - session.createdAt > IMPORT_SESSION_MS) {
      importSessions.delete(id);
    }
  });
};

const requireSeller = async (req, res, feature) => {
  if (!settings.isFeatureOn(feature)) {
    sendError(res, 'off');
    return null;
  }
  const sdk = getSdk(req, res);
  let userId;
  try {
    userId = await signedInUserId(sdk);
  } catch (e) {
    sendError(res, 'failed');
    return null;
  }
  if (!userId) {
    sendError(res, 'login');
    return null;
  }
  return { sdk, userId };
};

/**
 * POST /api/ai/import/read with { csv: "the file's text", confirmed: true }
 * confirmed: the seller ticked "These are my own photos and words, and I'll end or update my
 * eBay listing when an item sells on CapeSwap". Without it nothing is read.
 * Answers { ok: true, importId, rows, rowsInFile, truncated, left }.
 */
const importRead = async (req, res) => {
  const csv = req.body?.csv;
  const confirmed = req.body?.confirmed === true;
  if (req.body) {
    // Drop the file's text from the request as soon as it is read
    req.body.csv = null;
  }
  if (!settings.isFeatureOn('import')) {
    return sendError(res, 'off');
  }
  if (!confirmed) {
    return sendError(res, 'bad-request');
  }
  if (typeof csv !== 'string' || csv.length === 0 || csv.length > MAX_FILE_CHARACTERS) {
    return sendError(res, 'bad-file');
  }
  const seller = await requireSeller(req, res, 'import');
  if (!seller) {
    return null;
  }
  const who = `user:${seller.userId}`;
  const allowed = limiters.importFiles.take(who);
  if (!allowed.ok) {
    return sendError(res, `limit-${allowed.reason}`, {
      retryAfterSeconds: allowed.retryAfterSeconds,
    });
  }

  let read;
  try {
    read = readEbayCsv(csv, { maxRows: settings.LIMITS.importRowsPerFile });
  } catch (e) {
    limiters.importFiles.refund(who);
    return sendError(res, 'bad-file');
  }
  if (read.rows.length === 0) {
    limiters.importFiles.refund(who);
    return sendError(res, 'empty-file');
  }

  forgetOldImports();
  // One import at a time per seller
  importSessions.forEach((session, id) => {
    if (session.userId === seller.userId) {
      importSessions.delete(id);
    }
  });
  const importId = crypto.randomUUID();
  const imported = await loadImportedItemNumbers(seller.sdk);
  importSessions.set(importId, {
    userId: seller.userId,
    rows: read.rows,
    createdAt: Date.now(),
    mapCalls: 0,
    confirmedAt: new Date().toISOString(),
    imported,
  });

  return res
    .status(200)
    .json({
      ok: true,
      importId,
      rows: read.rows.length,
      rowsInFile: read.totalRows,
      truncated: read.truncated,
      batchSize: settings.IMPORT_ROWS_PER_CALL,
      left: limiters.importFiles.left(who),
    })
    .end();
};

// Runs the jobs a few at a time
const inGroups = async (items, size, job) => {
  const results = [];
  for (let i = 0; i < items.length; i += size) {
    const group = await Promise.all(items.slice(i, i + size).map(job));
    results.push(...group);
  }
  return results;
};

/**
 * POST /api/ai/import/map with { importId, offset }
 * Turns the next group of rows into drafts. Always drafts: nothing here publishes a listing.
 * Answers { ok: true, created: [...], skipped: [...], next } (next: null after the last group).
 */
const importMap = async (req, res) => {
  const { importId, offset } = req.body || {};
  const seller = await requireSeller(req, res, 'import');
  if (!seller) {
    return null;
  }
  forgetOldImports();
  const session = typeof importId === 'string' ? importSessions.get(importId) : null;
  if (!session || session.userId !== seller.userId) {
    return sendError(res, 'expired');
  }
  const batchSize = settings.IMPORT_ROWS_PER_CALL;
  if (
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset >= session.rows.length ||
    offset % batchSize
  ) {
    return sendError(res, 'bad-request');
  }
  // Each group may be tried twice at most
  const batches = Math.ceil(session.rows.length / batchSize);
  session.mapCalls += 1;
  if (session.mapCalls > batches * 2) {
    importSessions.delete(importId);
    return sendError(res, 'limit-day');
  }

  const rows = session.rows.slice(offset, offset + batchSize);
  // User friction #41: an item already on CapeSwap from an earlier import (or earlier in this
  // file) is skipped, and isn't sent to the AI. Taken before the drafts are made, all at once.
  const imported = session.imported || new Set();
  const alreadyImported = [];
  const freshRows = rows.filter(row => {
    const itemNumber = row.itemNumber ? `${row.itemNumber}` : null;
    if (itemNumber && imported.has(itemNumber)) {
      alreadyImported.push({
        skipped: { row: row.row, title: row.title, reason: 'already-imported' },
      });
      return false;
    }
    if (itemNumber) {
      imported.add(itemNumber);
    }
    return true;
  });
  // A failed save frees the item number again, so a later try can make it
  const release = row => {
    if (row.itemNumber) {
      imported.delete(`${row.itemNumber}`);
    }
  };

  let setup;
  let mapped;
  try {
    setup = await marketplaceSetup.loadSetup(seller.sdk);
    mapped = freshRows.length > 0 ? await mapRowsWithAi({ rows: freshRows, setup }) : new Map();
  } catch (e) {
    freshRows.forEach(release);
    return sendError(res, errorFor(e));
  }

  const madeResults = await inGroups(freshRows, 4, async row => {
    const built = buildDraft({
      row,
      mapped: mapped.get(row.row),
      setup,
      confirmedAt: session.confirmedAt,
    });
    if (built.skip) {
      release(row);
      return { skipped: { row: row.row, title: row.title, reason: built.skip } };
    }
    try {
      const response = await seller.sdk.ownListings.createDraft(built.draft, { expand: false });
      return {
        created: {
          row: row.row,
          id: response?.data?.data?.id?.uuid,
          title: built.summary.title,
          price: built.summary.price,
          ebayPrice: built.summary.ebayPrice,
          ebayQuantity: row.quantity && row.quantity > 1 ? row.quantity : null,
          toFix: built.toFix,
          // For Add all your photos at once, before Sharetribe's search shows the new draft
          listingType: built.draft.publicData?.listingType || null,
          photoCount: 0,
          itemNumber: row.itemNumber || null,
          customLabel: row.customLabel || null,
        },
      };
    } catch (e) {
      release(row);
      return { skipped: { row: row.row, title: row.title, reason: 'save-failed' } };
    }
  });
  const results = [...madeResults, ...alreadyImported].sort(
    (a, b) => (a.created || a.skipped).row - (b.created || b.skipped).row
  );

  const next = offset + batchSize < session.rows.length ? offset + batchSize : null;
  if (next === null) {
    importSessions.delete(importId);
  }

  return res
    .status(200)
    .json({
      ok: true,
      created: results.filter(r => r.created).map(r => r.created),
      skipped: results.filter(r => r.skipped).map(r => r.skipped),
      next,
    })
    .end();
};

// ================ Add all your photos at once ================ //

// An AI sort waits here (in memory only) while the browser sends its groups of photos: the
// seller's drafts as the AI sees them, and how many groups the AI has looked at. It is deleted
// after an hour. No photo is kept: each one is sent on to the AI and dropped.
const PHOTO_SORT_MS = 60 * 60 * 1000;
// sortId => { userId, drafts, system, schema, createdAt, calls, firstCall }
const photoSorts = new Map();

const forgetOldPhotoSorts = () => {
  const now = Date.now();
  photoSorts.forEach((sort, id) => {
    if (now - sort.createdAt > PHOTO_SORT_MS) {
      photoSorts.delete(id);
    }
  });
};

// The seller's imported drafts, newest first, read with their own sign-in
const loadEbayDrafts = async sdk => {
  const drafts = [];
  for (let page = 1; page <= 3 && drafts.length < photoMatch.MAX_DRAFTS; page += 1) {
    const response = await sdk.ownListings.query({ states: ['draft'], perPage: 100, page });
    const listings = response?.data?.data || [];
    listings
      .filter(l => l?.attributes?.privateData?.capeswapAi?.source === 'ebay')
      .forEach(l => drafts.push(l));
    const totalPages = response?.data?.meta?.totalPages || 1;
    if (page >= totalPages) {
      break;
    }
  }
  return drafts;
};

/**
 * POST /api/ai/photos/start with { photos, groups }: the number of photos the seller added
 * and of groups the browser will ask about.
 * Uses one of the seller's 3 AI sorts of the day.
 * Answers { ok: true, sortId, maxGroups, left }.
 */
const photosStart = async (req, res) => {
  const { photos, groups } = req.body || {};
  const seller = await requireSeller(req, res, 'photoMatch');
  if (!seller) {
    return null;
  }
  if (
    !Number.isInteger(photos) ||
    photos < 1 ||
    photos > settings.LIMITS.photosPerBatch ||
    !Number.isInteger(groups) ||
    groups < 1 ||
    groups > photos
  ) {
    return sendError(res, 'bad-request');
  }
  const who = `user:${seller.userId}`;
  const allowed = limiters.photoBatches.take(who);
  if (!allowed.ok) {
    return sendError(res, `limit-${allowed.reason}`, {
      retryAfterSeconds: allowed.retryAfterSeconds,
    });
  }

  let drafts;
  try {
    const setup = await marketplaceSetup.loadSetup(seller.sdk);
    drafts = photoMatch.draftsForAi(await loadEbayDrafts(seller.sdk), setup);
  } catch (e) {
    limiters.photoBatches.refund(who);
    return sendError(res, 'failed');
  }
  if (drafts.length === 0) {
    limiters.photoBatches.refund(who);
    return sendError(res, 'not-found');
  }

  forgetOldPhotoSorts();
  // One sort at a time per seller
  photoSorts.forEach((sort, id) => {
    if (sort.userId === seller.userId) {
      photoSorts.delete(id);
    }
  });
  const sortId = crypto.randomUUID();
  const maxGroups = settings.LIMITS.photoMatchCallsPerBatch;
  photoSorts.set(sortId, {
    userId: seller.userId,
    drafts,
    system: photoMatch.systemPrompt(drafts),
    schema: photoMatch.matchSchema(drafts),
    createdAt: Date.now(),
    calls: 0,
  });
  // Sizes only: no names, titles or photos
  // eslint-disable-next-line no-console
  console.log(
    `[capeswap-ai] ${JSON.stringify({
      feature: 'photo-match',
      event: 'sort-started',
      photos,
      groups,
      drafts: drafts.length,
    })}`
  );

  return res
    .status(200)
    .json({ ok: true, sortId, maxGroups, left: limiters.photoBatches.left(who) })
    .end();
};

/**
 * POST /api/ai/photos/match with { sortId, groups: [{ key, photos: [{ mediaType, data }] }] }
 * Up to 3 groups, each with 1 or 2 small photos. One AI call per group.
 * Answers { ok: true, results: [{ key, draftId, confidence, sameItem } or { key, error }] }.
 * A group the AI could not answer comes back with an error: its photos go to Unsorted.
 */
const photosMatch = async (req, res) => {
  const { sortId, groups } = req.body || {};
  const seller = await requireSeller(req, res, 'photoMatch');
  if (!seller) {
    return null;
  }
  forgetOldPhotoSorts();
  const sort = typeof sortId === 'string' ? photoSorts.get(sortId) : null;
  if (!sort || sort.userId !== seller.userId) {
    return sendError(res, 'expired');
  }
  if (
    !Array.isArray(groups) ||
    groups.length < 1 ||
    groups.length > settings.PHOTOS.matchGroupsPerRequest
  ) {
    return sendError(res, 'bad-request');
  }
  let checked;
  try {
    checked = groups.map(group => {
      if (!group || typeof group.key !== 'string' || !group.key || group.key.length > 40) {
        throw new Error('bad-request');
      }
      return { key: group.key, photos: photoMatch.checkMatchPhotos(group.photos) };
    });
  } catch (e) {
    return sendError(res, 'bad-request');
  }

  const maxGroups = settings.LIMITS.photoMatchCallsPerBatch;
  const results = await Promise.all(
    checked.map(async group => {
      if (sort.calls >= maxGroups) {
        return { key: group.key, error: 'limit' };
      }
      sort.calls += 1;
      try {
        // The sort's first AI call goes alone: Anthropic stores the drafts list once, and every
        // later call reads it at a tenth of the price. (Calls sent all at once would each pay
        // to store it.)
        if (sort.firstCall) {
          await sort.firstCall;
        }
        const call = photoMatch.matchGroup({
          photos: group.photos,
          drafts: sort.drafts,
          system: sort.system,
          schema: sort.schema,
        });
        if (!sort.firstCall) {
          sort.firstCall = call.catch(() => null);
        }
        const answer = await call;
        return { key: group.key, ...answer };
      } catch (e) {
        return { key: group.key, error: errorFor(e) };
      }
    })
  );

  return res
    .status(200)
    .json({ ok: true, results, left: Math.max(0, maxGroups - sort.calls) })
    .end();
};

// ================ Ask about this item ================ //

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sendAnswer = (res, result, extra = {}) =>
  res
    .status(200)
    .json({
      ok: true,
      answer: result.answer,
      kind: result.kind,
      // User friction 23 (Q3): the listing doesn't say, so the page points to its public
      // "Questions and answers"
      ...(result.notStated ? { notStated: true } : {}),
      ...extra,
    })
    .end();

/**
 * POST /api/ai/ask with { listingId, question }
 * Answers { ok: true, answer, kind: 'ai'|'fixed', saved?, left? }.
 *
 * The listing is read here, from Sharetribe, never taken from the browser. A question asked
 * before about the same listing (unchanged) gets the saved answer, which doesn't use up one
 * of the day's questions.
 */
const askAboutItem = async (req, res) => {
  if (!settings.isFeatureOn('ask')) {
    return sendError(res, 'off');
  }
  const { listingId } = req.body || {};
  const question = ask.cleanQuestion(req.body?.question);
  if (!question || typeof listingId !== 'string' || !UUID_PATTERN.test(listingId)) {
    return sendError(res, 'bad-request');
  }

  const sdk = getSdk(req, res);
  let userId;
  try {
    userId = await signedInUserId(sdk);
  } catch (e) {
    userId = null;
  }
  const who = visitorKey(req, userId);

  // Authenticity, contact details or outside deals: the same fixed answer, no AI
  const fixed = ask.fixedAnswerFor(question);
  if (fixed) {
    const allowed = limiters.ask.take(who, { countForDay: false });
    if (!allowed.ok) {
      return sendError(res, `limit-${allowed.reason}`, {
        retryAfterSeconds: allowed.retryAfterSeconds,
      });
    }
    // CapeSwap listing stats (fix #33): one more question asked about this item
    listingStats().recordQuestion(listingId);
    return sendAnswer(res, fixed);
  }

  let setup;
  let read;
  try {
    setup = await marketplaceSetup.loadSetup(sdk);
    const response = await sdk.listings.show({
      id: new types.UUID(listingId),
      include: ['images', 'currentStock'],
      'fields.image': [`variants.${ask.PHOTO_VARIANT}`],
      'limit.images': ask.MAX_PHOTOS,
    });
    // CapeSwap: a collection item is for showing only, never for sale, so nothing to ask about
    const listingType = response?.data?.data?.attributes?.publicData?.listingType;
    if (listingType === COLLECTION_LISTING_TYPE) {
      return sendError(res, 'not-found');
    }
    read = ask.listingFromResponse(response, setup);
  } catch (e) {
    return sendError(res, e && e.status === 404 ? 'not-found' : 'failed');
  }
  if (read.state !== 'published') {
    return sendError(res, 'not-found');
  }

  const key = ask.savedKey(
    ask.listingFingerprint(listingId, read.listing, read.photoUrls),
    question
  );
  const savedAnswer = ask.getSaved(key);
  if (savedAnswer) {
    const allowed = limiters.ask.take(who, { countForDay: false });
    if (!allowed.ok) {
      return sendError(res, `limit-${allowed.reason}`, {
        retryAfterSeconds: allowed.retryAfterSeconds,
      });
    }
    listingStats().recordQuestion(listingId);
    return sendAnswer(res, savedAnswer, { saved: true });
  }

  const allowed = limiters.ask.take(who);
  if (!allowed.ok) {
    return sendError(res, `limit-${allowed.reason}`, {
      retryAfterSeconds: allowed.retryAfterSeconds,
    });
  }

  try {
    const result = await ask.askAboutListing({
      listing: read.listing,
      photoUrls: read.photoUrls,
      question,
    });
    ask.save(key, result);
    listingStats().recordQuestion(listingId);
    return sendAnswer(res, result, { left: limiters.ask.left(who) });
  } catch (e) {
    const error = errorFor(e);
    if (shouldRefund(error)) {
      limiters.ask.refund(who);
    }
    return sendError(res, error);
  }
};

module.exports = {
  features,
  askAboutItem,
  snap,
  importRead,
  importMap,
  photosStart,
  photosMatch,
  limiters,
  errorFor,
  signedInUserId,
  logForReview,
  sendError,
  importSessionsForTests: importSessions,
  photoSortsForTests: photoSorts,
};
