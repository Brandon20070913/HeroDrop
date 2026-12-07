/**
 * CapeSwap AI features: the server addresses the site calls.
 *
 *   GET  /api/ai/features     which features are on: { snap, import, ask }
 *   POST /api/ai/snap         Snap and list: photos in, suggested listing out
 *   POST /api/ai/import/read  Bring my eBay store: reads the seller's eBay file
 *   POST /api/ai/import/map   Bring my eBay store: turns the next 20 rows into drafts
 *   POST /api/ai/ask          Ask about this item: a shopper's question, answered from the listing
 *
 * Every answer is JSON. A failure is { ok: false, error } with one of these error codes, which
 * the site turns into a friendly message (and the seller can always fill in by hand):
 *   off, login, bad-request, not-found, bad-file, empty-file, expired, limit-day, limit-minute,
 *   busy, timeout, refused, failed
 */
const crypto = require('crypto');
const { types } = require('sharetribe-flex-sdk');

const { getSdk } = require('../api-util/sdk');
const settings = require('../api-util/capeswapAi/settings');
const { AiError } = require('../api-util/capeswapAi/claudeClient');
const { createLimiter } = require('../api-util/capeswapAi/limits');
const marketplaceSetup = require('../api-util/capeswapAi/marketplaceSetup');
const { snapAndList, checkPhotos } = require('../api-util/capeswapAi/snap');
const { readEbayCsv } = require('../api-util/capeswapAi/ebayCsv');
const { mapRowsWithAi, buildDraft } = require('../api-util/capeswapAi/ebayImport');
const ask = require('../api-util/capeswapAi/ask');
const { visitorKey } = require('../api-util/capeswapAi/limits');

const limiters = {
  snap: createLimiter({ perDay: settings.LIMITS.snapPerSellerPerDay }),
  importFiles: createLimiter({ perDay: settings.LIMITS.importFilesPerSellerPerDay }),
  ask: createLimiter({
    perDay: settings.LIMITS.askPerVisitorPerDay,
    perMinute: settings.LIMITS.askPerVisitorPerMinute,
  }),
};

// Error code => HTTP status
const STATUSES = {
  off: 404,
  login: 401,
  'bad-request': 400,
  'not-found': 404,
  'bad-file': 400,
  'empty-file': 400,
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

// ================ Bring my eBay store ================ //

// The rows read from a seller's file wait here (in memory only) while they are turned into
// drafts, then are deleted: after the last group, or after 30 minutes. The file itself is
// never kept: it is read from the request and dropped.
const IMPORT_SESSION_MS = 30 * 60 * 1000;
const MAX_FILE_CHARACTERS = 5 * 1024 * 1024;
const importSessions = new Map(); // importId => { userId, rows, createdAt, mapCalls }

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
 * POST /api/ai/import/read with { csv: "the file's text" }
 * Answers { ok: true, importId, rows, rowsInFile, truncated, left }.
 */
const importRead = async (req, res) => {
  const csv = req.body?.csv;
  if (req.body) {
    // Drop the file's text from the request as soon as it is read
    req.body.csv = null;
  }
  if (!settings.isFeatureOn('import')) {
    return sendError(res, 'off');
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
  importSessions.set(importId, {
    userId: seller.userId,
    rows: read.rows,
    createdAt: Date.now(),
    mapCalls: 0,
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
 * Turns the next group of rows into drafts.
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
  let setup;
  let mapped;
  try {
    setup = await marketplaceSetup.loadSetup(seller.sdk);
    mapped = await mapRowsWithAi({ rows, setup });
  } catch (e) {
    return sendError(res, errorFor(e));
  }

  const results = await inGroups(rows, 4, async row => {
    const built = buildDraft({ row, mapped: mapped.get(row.row), setup });
    if (built.skip) {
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
        },
      };
    } catch (e) {
      return { skipped: { row: row.row, title: row.title, reason: 'save-failed' } };
    }
  });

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

// ================ Ask about this item ================ //

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sendAnswer = (res, result, extra = {}) =>
  res
    .status(200)
    .json({ ok: true, answer: result.answer, kind: result.kind, ...extra })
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
  limiters,
  errorFor,
  signedInUserId,
  logForReview,
  sendError,
  importSessionsForTests: importSessions,
};
