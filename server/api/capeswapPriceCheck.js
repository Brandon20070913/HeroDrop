/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): what the pages ask for.
 *
 *   GET /api/capeswap/price-check?listingId=
 *     { ok, available, matched, canMatch, graded, days, compare, lastSold, suggested, active,
 *       retail,
 *       history, hearts }
 *       matched    does the listing have the answers that make an item's key?
 *       canMatch   can a listing in this category have a key at all? (clothing, cosplay props
 *                  and bundles cannot)
 *       compare    { count, middle, low, high, from, to } with 3 or more sales, else null. The
 *                  page works out the label from it and the price it shows.
 *       lastSold   up to 5 sales, newest first: { soldOn, amount, facts }
 *       suggested  { low, high, count } with 5 or more sales (the sell form), else null
 *       active     { count, lowest, search } for the same item for sale now, else null
 *       retail     { retailCents, releaseYear } when the seller gave a retail price, else null
 *       history    this listing's price changes, newest first: { on, from, to }
 *       hearts     how many collectors hearted it, from 3, else null
 *
 *   GET /api/capeswap/price-check/sold?category=&universe=&condition=&keywords=&page=&limit=
 *       &skipListings=&onePerListing=
 *     { ok, available, days, items: [{ title, category, universe, facts, amount, soldOn,
 *       photoUrl }], page, pages, total }
 *       An item is in this list from the moment its buyer paid, and leaves it when the order is
 *       cancelled or refunded (pre-launch fix 2). soldOn is the day it was paid for. The numbers
 *       of the first route still count completed orders only.
 *       limit         a smaller page (the home shelf and the empty search ask for a few)
 *       skipListings  listing IDs joined by commas, at most 12: their sales are left out (the
 *                     home shelf's live listings, round 2, fix 3)
 *       onePerListing 1: only the newest sale of each listing
 *
 * Anyone may ask about a live or closed listing; a draft only its seller (the sell form's
 * "Price it right"). Amounts are US cents of the item itself, without shipping. Nothing about
 * who sold or bought is sent, and no order or listing ID of a sale. While PRICE_CHECK is off:
 * 404. Without the Integration API keys: { available: false }.
 */
const sharetribeSdk = require('sharetribe-flex-sdk');

const settings = require('../../src/config/configCapeSwapBuying');
const core = require('../../src/util/capeswapPriceCheckCore');
const { getSdk } = require('../api-util/sdk');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { createLimiter, visitorKey } = require('../api-util/capeswapAi/limits');
const { listingStats } = require('../api-util/capeswapListingStats');
const { isPriceCheckOn, soldEntries } = require('../api-util/capeswapPriceCheck');
const { createPriceSources, readPriceSources } = require('../api-util/capeswapPriceCheck/sources');
const { isUuid, sendError, sendOk } = require('../api-util/capeswapFirsts/routeHelpers');

const { UUID } = sharetribeSdk.types;

const rules = () => settings.priceCheck || {};
// The most listings whose answer is kept at once
const MAX_CACHED = 500;
const OPEN_STATES = ['published', 'closed'];
// What the buyer's panel and the sell form read. The estimate is never asked for here.
const SHOWN_KINDS = ['sold', 'active', 'retail'];

const log = entry => {
  // Counts only. Never a person or a price.
  console.log(`[capeswap-price-check] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const newLimiter = () =>
  createLimiter({
    perMinute: rules().perMinute || 60,
    perDay: rules().perDay || 2000,
  });
let limiter = newLimiter();
const allowed = (req, res) => {
  const taken = limiter.take(visitorKey(req));
  if (!taken.ok) {
    sendError(res, `limit-${taken.reason}`, { retryAfterSeconds: taken.retryAfterSeconds });
    return false;
  }
  return true;
};

const answers = new Map(); // listingId => { at, body }
const keepMs = () => (rules().listingCacheMinutes || 10) * 60 * 1000;
const remember = (listingId, body) => {
  if (answers.size >= MAX_CACHED) {
    answers.delete(answers.keys().next().value);
  }
  answers.set(listingId, { at: Date.now(), body });
};

// The listing as the visitor may see it: a live or closed one for anyone, a draft for its seller
const showListing = async (sdk, listingId) => {
  const id = new UUID(listingId);
  try {
    const shown = await sdk.listings.show({ id });
    return { listing: shown?.data?.data || null, own: false };
  } catch (e) {
    if (!(e && (e.status === 403 || e.status === 404))) {
      throw e;
    }
  }
  try {
    const shown = await sdk.ownListings.show({ id });
    return { listing: shown?.data?.data || null, own: true };
  } catch (e) {
    if (e && [401, 403, 404].includes(e.status)) {
      return { listing: null, own: false };
    }
    throw e;
  }
};

const heartsOf = listingId => {
  try {
    const counts = listingStats().heartsFor([listingId]);
    return counts ? core.shownHeartsOf(counts[listingId]) : null;
  } catch (e) {
    return null;
  }
};

const priceCheck = async (req, res) => {
  if (!isPriceCheckOn()) {
    return sendError(res, 'not-found');
  }
  const listingId = `${req.query?.listingId || ''}`.toLowerCase();
  if (!isUuid(listingId)) {
    return sendError(res, 'bad-request');
  }
  if (!allowed(req, res)) {
    return undefined;
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendOk(res, { available: false });
  }
  const kept = answers.get(listingId);
  if (kept && Date.now() - kept.at < keepMs()) {
    return sendOk(res, kept.body);
  }

  const sdk = getSdk(req, res);
  let found;
  try {
    found = await showListing(sdk, listingId);
  } catch (e) {
    return sendError(res, 'failed');
  }
  const { listing, own } = found;
  if (!listing || listing.attributes?.deleted) {
    return sendError(res, 'not-found');
  }

  try {
    const sources = createPriceSources({
      entries: () => soldEntries(client),
      queryListings: async params => (await sdk.listings.query(params))?.data?.data || [],
    });
    const now = Date.now();
    const read = await readPriceSources(sources, { listing, now }, SHOWN_KINDS);
    const key = core.priceCheckKeyOf(listing);
    if (key && !read.sold) {
      // The orders could not be read. Saying "not enough sales" would be wrong, so nothing
      // shows, and nothing is kept: the next visit asks again.
      log({ event: 'sales-read-failed' });
      return sendOk(res, { available: false });
    }
    const body = {
      available: true,
      matched: !!key,
      canMatch: core.canHaveKey(listing),
      // Graded by its own answers, also when it has no key (an unknown company, no score)
      graded: core.gradedPartOf(listing.attributes?.publicData) !== core.RAW,
      days: rules().windowDays || 365,
      compare: read.sold?.stats || null,
      lastSold: read.sold?.lastSold || [],
      suggested: read.sold?.suggested || null,
      active: read.active || null,
      retail: read.retail || null,
      history: core.shownPriceChangesOf(core.priceHistoryIn(listing.attributes?.metadata)),
      hearts: heartsOf(listingId),
    };
    // A seller's draft is never kept for others
    if (!own && OPEN_STATES.includes(listing.attributes?.state)) {
      remember(listingId, body);
    }
    return sendOk(res, body);
  } catch (e) {
    log({ event: 'read-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

const textOf = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');

const sold = async (req, res) => {
  if (!isPriceCheckOn()) {
    return sendError(res, 'not-found');
  }
  if (!allowed(req, res)) {
    return undefined;
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendOk(res, { available: false, items: [], page: 1, pages: 1, total: 0 });
  }
  try {
    const entries = await soldEntries(client);
    const query = req.query || {};
    const page = core.soldPageOf(
      entries,
      {
        category: textOf(query.category, 200),
        universe: textOf(query.universe, 200),
        condition: textOf(query.condition, 200),
        keywords: textOf(query.keywords, 120),
        page: textOf(query.page, 6),
        limit: textOf(query.limit, 3),
        // 12 IDs of 36 letters, with commas
        skipListings: textOf(query.skipListings, 12 * 37),
        onePerListing: textOf(query.onePerListing, 5),
      },
      Date.now()
    );
    return sendOk(res, { available: true, days: rules().windowDays || 365, ...page });
  } catch (e) {
    log({ event: 'sold-read-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// Tests only
const clearForTests = () => {
  answers.clear();
  limiter = newLimiter();
};

module.exports = { priceCheck, sold, clearForTests };
