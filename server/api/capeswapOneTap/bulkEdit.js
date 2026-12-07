/**
 * CapeSwap one-tap feature 13: Bulk edit by sentence (the "Edit many listings" page).
 *
 * POST /api/ai/bulk-edit/preview  { sentence }            => the plan and every change, or a question
 * POST /api/ai/bulk-edit/apply    { plan, listingIds }     => makes the changes the seller saw
 * POST /api/ai/bulk-edit/undo     { runId }                => puts the old values back (24 hours)
 * GET  /api/ai/bulk-edit/last                              => the last run that can still be undone
 *
 * Everything is read and written with the seller's own Sharetribe session, so only their own
 * listings can ever be touched. Apply works the changes out again from the plan and today's
 * listings, and makes only those the seller saw in the preview. Undo and "last" need no AI and
 * work even when the switch is off.
 */
const { types } = require('sharetribe-flex-sdk');

const bulkEdit = require('../../api-util/capeswapAi/bulkEdit');
const marketplaceSetup = require('../../api-util/capeswapAi/marketplaceSetup');
const { createAnswerCache, cacheKey, DAY_MS } = require('../../api-util/capeswapAi/answerCache');
const { createVisitorLimiter } = require('../../api-util/capeswapAi/visitorLimits');
const { getSdk, settings, sendError, sendOk, userIdOrNull, runLimited } = require('./common');

const { Money, UUID } = types;
const { LIMITS } = settings;

const MAX_PAGES = 10; // up to 1,000 live and closed listings
const RUN_ID = /^[0-9a-f]{16}$/;
const LISTING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const limiters = {
  previews: createVisitorLimiter({
    perDay: LIMITS.bulkEditPreviewsPerSellerPerDay,
    perMinute: LIMITS.perMinute,
  }),
  runs: createVisitorLimiter({ perDay: LIMITS.bulkEditRunsPerSellerPerDay, perMinute: 5 }),
};

// The same sentence gets the same plan: kept a day
const plans = createAnswerCache({ ttlMs: DAY_MS });

/**
 * The seller's own live and closed listings, with what is left in stock.
 */
const loadOwnListings = async sdk => {
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const response = await sdk.ownListings.query({
      states: ['published', 'closed'],
      perPage: 100,
      page,
      include: ['currentStock'],
    });
    const { data = [], included = [], meta = {} } = response?.data || {};
    const stockById = new Map(
      included.filter(i => i.type === 'stock').map(s => [s.id.uuid, s.attributes?.quantity])
    );
    data.forEach(l => {
      const ref = l.relationships?.currentStock?.data;
      const stock = ref ? stockById.get(ref.id.uuid) : undefined;
      all.push({ id: l.id, attributes: l.attributes || {}, stock: stock == null ? null : stock });
    });
    if (page >= (meta.totalPages || 1)) {
      break;
    }
  }
  return all;
};

const signedInSeller = async (req, res) => {
  const sdk = getSdk(req, res);
  const userId = await userIdOrNull(sdk);
  if (!userId) {
    sendError(res, 'login');
    return null;
  }
  return { sdk, userId };
};

const startWithSetup = async (req, res) => {
  if (!settings.isFeatureOn('bulkEdit')) {
    sendError(res, 'off');
    return null;
  }
  const ctx = await signedInSeller(req, res);
  if (!ctx) {
    return null;
  }
  try {
    return { ...ctx, setup: await marketplaceSetup.loadSetup(ctx.sdk) };
  } catch (e) {
    sendError(res, 'failed');
    return null;
  }
};

/**
 * POST /api/ai/bulk-edit/preview with { sentence }
 * Answers { ok, ask: { code, text?, count? } } or { ok, plan, changes, skipped, soldOrLocked }
 */
const preview = async (req, res) => {
  const ctx = await startWithSetup(req, res);
  if (!ctx) {
    return;
  }
  const sentence = bulkEdit.cleanSentence(req.body?.sentence);
  if (sentence.length < 5) {
    return sendError(res, 'bad-request');
  }
  const result = await runLimited({
    req,
    res,
    userId: ctx.userId,
    limiter: limiters.previews,
    cache: plans,
    feature: 'bulkEdit',
    key: cacheKey('bulkEdit', sentence.toLowerCase(), JSON.stringify(ctx.setup)),
    compute: () => bulkEdit.readSentence({ sentence, setup: ctx.setup }),
  });
  if (!result) {
    return;
  }
  if (result.value.ask) {
    return sendOk(res, { ask: result.value.ask, left: result.left });
  }
  let listings;
  try {
    listings = await loadOwnListings(ctx.sdk);
  } catch (e) {
    return sendError(res, 'failed');
  }
  const { plan } = result.value;
  const { changes, skipped, soldOrLocked } = bulkEdit.previewFor(listings, plan, ctx.setup);
  if (changes.length === 0) {
    return sendOk(res, {
      ask: { code: 'none-match', count: soldOrLocked },
      plan,
      left: result.left,
    });
  }
  if (changes.length > LIMITS.bulkEditMaxListings) {
    return sendOk(res, {
      ask: { code: 'too-many', count: changes.length, max: LIMITS.bulkEditMaxListings },
      plan,
      left: result.left,
    });
  }
  return sendOk(res, {
    plan,
    changes,
    skipped: skipped.slice(0, 50),
    skippedCount: skipped.length,
    soldOrLocked,
    left: result.left,
  });
};

const idOf = change => new UUID(change.id);

const applyOne = async (sdk, change, runId, now) => {
  const privateData = {
    [bulkEdit.UNDO_KEY]: bulkEdit.undoRecord({ runId, change, now }),
  };
  const id = idOf(change);
  switch (change.kind) {
    case 'price-percent':
    case 'price-amount':
      return sdk.ownListings.update({
        id,
        price: new Money(change.after.amount, change.after.currency),
        privateData,
      });
    case 'set-shipping':
      return sdk.ownListings.update({
        id,
        publicData: { shippingPriceInSubunitsOneItem: change.after.amount, shippingEnabled: true },
        privateData,
      });
    case 'set-field':
    case 'remove-field':
      return sdk.ownListings.update({
        id,
        publicData: { [change.key]: change.after },
        privateData,
      });
    case 'close':
      await sdk.ownListings.update({ id, privateData });
      return sdk.ownListings.close({ id });
    case 'reopen':
      await sdk.ownListings.update({ id, privateData });
      return sdk.ownListings.open({ id });
    default:
      throw new Error('unknown change');
  }
};

/**
 * POST /api/ai/bulk-edit/apply with { plan, listingIds }
 * Answers { ok, runId, changed, failed }
 */
const apply = async (req, res) => {
  const ctx = await startWithSetup(req, res);
  if (!ctx) {
    return;
  }
  const checked = bulkEdit.checkPlan({ ...req.body?.plan, question: null }, ctx.setup);
  const ids = Array.isArray(req.body?.listingIds)
    ? req.body.listingIds.filter(id => typeof id === 'string' && LISTING_ID.test(id))
    : [];
  if (!checked.plan || ids.length === 0 || ids.length > LIMITS.bulkEditMaxListings) {
    return sendError(res, 'bad-request');
  }
  const allowed = limiters.runs.take(req, res, ctx.userId);
  if (!allowed.ok) {
    return sendError(res, `limit-${allowed.reason}`, {
      retryAfterSeconds: allowed.retryAfterSeconds,
    });
  }
  let listings;
  try {
    listings = await loadOwnListings(ctx.sdk);
  } catch (e) {
    limiters.runs.refund(req, res, ctx.userId);
    return sendError(res, 'failed');
  }
  // Worked out again from today's listings: only the seller's own, never sold, and only the
  // ones they saw
  const wanted = new Set(ids);
  const { changes } = bulkEdit.previewFor(listings, checked.plan, ctx.setup);
  const toMake = changes.filter(c => wanted.has(c.id)).slice(0, LIMITS.bulkEditMaxListings);
  const runId = bulkEdit.newRunId();
  const now = Date.now();
  let changed = 0;
  const failed = [];
  for (const change of toMake) {
    try {
      await applyOne(ctx.sdk, change, runId, now);
      changed += 1;
    } catch (e) {
      failed.push({ id: change.id, title: change.title });
    }
  }
  // eslint-disable-next-line no-console
  console.log(
    `[capeswap-ai] ${JSON.stringify({
      feature: 'bulkEdit',
      event: 'applied',
      kind: checked.plan.action.kind,
      changed,
      failed: failed.length,
    })}`
  );
  return sendOk(res, { runId, changed, failed });
};

const restoreOne = async (sdk, listing, record) => {
  const id = listing.id;
  const privateData = { [bulkEdit.UNDO_KEY]: null };
  switch (record.kind) {
    case 'price-percent':
    case 'price-amount':
      return sdk.ownListings.update({
        id,
        price: new Money(record.before.amount, record.before.currency),
        privateData,
      });
    case 'set-shipping':
      return sdk.ownListings.update({
        id,
        publicData: {
          shippingPriceInSubunitsOneItem: record.before?.amount ?? null,
          shippingEnabled: !!record.before?.enabled,
        },
        privateData,
      });
    case 'set-field':
    case 'remove-field':
      return sdk.ownListings.update({
        id,
        publicData: { [record.key]: record.before },
        privateData,
      });
    case 'close':
      await sdk.ownListings.update({ id, privateData });
      return sdk.ownListings.open({ id });
    case 'reopen':
      await sdk.ownListings.update({ id, privateData });
      return sdk.ownListings.close({ id });
    default:
      throw new Error('unknown change');
  }
};

/**
 * POST /api/ai/bulk-edit/undo with { runId }
 * Answers { ok, restored, skipped: [{ id, title, reason }] }
 */
const undo = async (req, res) => {
  const ctx = await signedInSeller(req, res);
  if (!ctx) {
    return;
  }
  const runId = `${req.body?.runId || ''}`;
  if (!RUN_ID.test(runId)) {
    return sendError(res, 'bad-request');
  }
  let listings;
  try {
    listings = await loadOwnListings(ctx.sdk);
  } catch (e) {
    return sendError(res, 'failed');
  }
  const now = Date.now();
  const inRun = listings.filter(l => bulkEdit.undoOf(l)?.runId === runId);
  if (inRun.length === 0 || !inRun.some(l => bulkEdit.undoIsFresh(bulkEdit.undoOf(l), now))) {
    return sendError(res, 'expired');
  }
  let restored = 0;
  const skipped = [];
  for (const listing of inRun) {
    const record = bulkEdit.undoOf(listing);
    const title = listing.attributes.title;
    const reason = !bulkEdit.undoIsFresh(record, now)
      ? 'expired'
      : bulkEdit.isSold(listing)
      ? 'sold'
      : !bulkEdit.stillAsChanged(listing, record)
      ? 'changed-since'
      : null;
    try {
      if (reason) {
        // Left as it is now; the undo note is cleared so it isn't offered again
        await ctx.sdk.ownListings.update({
          id: listing.id,
          privateData: { [bulkEdit.UNDO_KEY]: null },
        });
        skipped.push({ id: listing.id.uuid, title, reason });
      } else {
        await restoreOne(ctx.sdk, listing, record);
        restored += 1;
      }
    } catch (e) {
      skipped.push({ id: listing.id.uuid, title, reason: 'failed' });
    }
  }
  return sendOk(res, { restored, skipped });
};

/**
 * GET /api/ai/bulk-edit/last
 * Answers { ok, run: { runId, at, kind, count } | null }
 */
const lastRun = async (req, res) => {
  const ctx = await signedInSeller(req, res);
  if (!ctx) {
    return;
  }
  let listings;
  try {
    listings = await loadOwnListings(ctx.sdk);
  } catch (e) {
    return sendError(res, 'failed');
  }
  const now = Date.now();
  const runs = new Map();
  listings.forEach(l => {
    const record = bulkEdit.undoOf(l);
    if (record && bulkEdit.undoIsFresh(record, now)) {
      const run = runs.get(record.runId) || {
        runId: record.runId,
        at: record.at,
        kind: record.kind,
        count: 0,
      };
      run.count += 1;
      runs.set(record.runId, run);
    }
  });
  const newest = [...runs.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0] || null;
  return sendOk(res, { run: newest });
};

module.exports = { preview, apply, undo, lastRun, limiters, plans, loadOwnListings };
