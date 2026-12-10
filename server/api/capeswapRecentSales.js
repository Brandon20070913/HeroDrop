/**
 * CapeSwap trust rebuild (1-7): recent sale prices of a listing's item.
 *
 *   GET /api/capeswap/recent-sales?listingId=
 *     { ok, available, count, days, sales: [{ soldOn, amount, facts }], range }
 *     sales and range only with enough sales (src/util/capeswapRecentSalesCore.js)
 *
 * Anyone may ask about a published or closed listing. A draft or a listing waiting for approval
 * only its seller (the price step shows the range under "You receive").
 *
 * The completed orders are read with the Integration API and kept for a few hours
 * (recentSales.refreshHours); one listing's answer is kept for some minutes
 * (recentSales.listingCacheMinutes). Nothing is saved. Amounts are US cents of the item itself.
 * Nothing about who sold or bought is sent. Without the Integration API keys it answers
 * { available: false }. With the "recentSales" switch off: 404.
 */
const settings = require('../../src/config/configCapeSwapTrust');
const core = require('../../src/util/capeswapRecentSalesCore');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { createSalesIndex } = require('../api-util/capeswapCollectionValues/salesIndex');
const {
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const rules = () => settings.recentSales || {};
const OPEN_STATES = ['published', 'closed'];
// The most listings whose answer is kept at once
const MAX_CACHED = 500;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const log = entry => {
  // Counts only. Never a person or a price.
  console.log(`[capeswap-recent-sales] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

let salesIndex = null;
let indexClient = null;
const salesOf = client => {
  if (!salesIndex || indexClient !== client) {
    indexClient = client;
    salesIndex = createSalesIndex(client, {
      toSale: core.recentSaleOf,
      windowDays: rules().windowDays || 90,
      cacheMs: (rules().refreshHours || 6) * 60 * 60 * 1000,
    });
  }
  return salesIndex.get();
};

const answers = new Map(); // listingId => { at, body }
const keepMs = () => (rules().listingCacheMinutes || 10) * 60 * 1000;
const remember = (listingId, body) => {
  if (answers.size >= MAX_CACHED) {
    answers.delete(answers.keys().next().value);
  }
  answers.set(listingId, { at: Date.now(), body });
};

const bodyOf = found => ({
  available: true,
  count: found.count,
  days: found.days,
  sales: found.sales,
  range: found.range,
});

const recentSales = async (req, res) => {
  if (!core.isRecentSalesOn()) {
    return sendError(res, 'not-found');
  }
  const listingId = `${req.query?.listingId || ''}`;
  if (!isUuid(listingId)) {
    return sendError(res, 'bad-request');
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendOk(res, { available: false, count: 0, sales: [], range: null });
  }
  const kept = answers.get(listingId);
  if (kept && Date.now() - kept.at < keepMs()) {
    return sendOk(res, kept.body);
  }

  let listing;
  let sellerId;
  try {
    const shown = await client.get('listings/show', { id: listingId, include: 'author' });
    listing = shown?.data || null;
    sellerId = idOf(listing?.relationships?.author?.data?.id);
  } catch (e) {
    return e?.status === 404 ? sendError(res, 'not-found') : sendError(res, 'failed');
  }
  if (!listing || listing.attributes?.deleted) {
    return sendError(res, 'not-found');
  }
  const isOpen = OPEN_STATES.includes(listing.attributes?.state);
  if (!isOpen) {
    // A draft: its seller only, and never kept for others
    const signedIn = await requireUser(req, res);
    if (!signedIn) {
      return undefined;
    }
    if (!sellerId || signedIn.userId !== sellerId) {
      return sendError(res, 'not-found');
    }
  }

  try {
    const sales = await salesOf(client);
    const body = bodyOf(core.recentSalesFor(listing, sales, new Date()));
    if (isOpen) {
      remember(listingId, body);
    }
    return sendOk(res, body);
  } catch (e) {
    log({ event: 'read-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// Tests only
const clearForTests = () => {
  salesIndex = null;
  indexClient = null;
  answers.clear();
};

module.exports = { recentSales, clearForTests };
