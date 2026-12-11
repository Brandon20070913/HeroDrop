/**
 * CapeSwap trust rebuild (6-4): this month's leaderboards, for everyone (no sign-in).
 *
 *   GET /api/capeswap/leaderboards
 *     { ok, available, month: 'YYYY-MM', sellers: [seller], collectors: [collector] }
 *     seller: { id, name, initials, image, rank, sales, matchedPercent }
 *     collector: { id, name, initials, image, rank, orders } with "Show my name" on,
 *                otherwise { hidden: true, orders }
 *
 * Worked out from CapeSwap's orders with the Integration API (src/util/capeswapLeaderboardsCore.js)
 * and kept for an hour (leaderboards.cacheMinutes), and never past the end of the month: on the
 * 1st everything starts again. Nothing is saved, and no amount is read or sent. Without the
 * Integration API keys it answers { available: false }. With the "leaderboards" switch off: 404.
 */
const settings = require('../../src/config/configCapeSwapTrust');
const core = require('../../src/util/capeswapLeaderboardsCore');
const { buyerNumbersOf } = require('../../src/util/capeswapBuyerBadgesCore');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { fetchBuyerOrders } = require('../api-util/capeswapSellerStats/recountSeller');

const DAY_MS = 24 * 60 * 60 * 1000;
const PER_PAGE = 100;
// A safety stop: 50 pages of 100 orders
const MAX_PAGES = 50;
// An order completes some time after it was placed (14 days after "shipped", or later after a
// claim), so orders placed this many days before the month can still complete in it. It also
// covers the 90 days of claims against a seller.
const EXTRA_DAYS = 90;

const rules = () => settings.leaderboards || {};
const cacheMs = () => (rules().cacheMinutes || 60) * 60 * 1000;

const log = entry => {
  // Counts only. Never a person.
  console.log(`[capeswap-leaderboards] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * Every order placed from EXTRA_DAYS before the month, with the seller, the buyer and their
 * profile photos.
 */
const readOrders = async (client, month) => {
  const createdAtStart = new Date(month.start - EXTRA_DAYS * DAY_MS).toISOString();
  const txs = [];
  const users = new Map();
  const images = new Map();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('transactions/query', {
      createdAtStart,
      include: 'provider,customer,provider.profileImage,customer.profileImage',
      'fields.image': core.IMAGE_VARIANTS.map(v => `variants.${v}`),
      perPage: PER_PAGE,
      page,
    });
    (res?.data || []).forEach(tx => txs.push(tx));
    (res?.included || []).forEach(r => {
      if (r?.type === 'user') {
        users.set(core.idOf(r.id), r);
      } else if (r?.type === 'image') {
        images.set(core.idOf(r.id), r);
      }
    });
    const totalPages = res?.meta?.totalPages || 1;
    const lastPage = res?.meta?.paginationLimit
      ? Math.min(totalPages, res.meta.paginationLimit)
      : totalPages;
    if (page >= lastPage) {
      break;
    }
  }
  return { txs, users, images };
};

/**
 * The two boards for the month a moment is in.
 *
 * @param {Object} client
 * @param {number} now milliseconds
 * @returns {Promise<{ month: string, sellers: Array<Object>, collectors: Array<Object> }>}
 */
const boardsFor = async (client, now) => {
  const month = core.monthOf(now);
  const { txs, users, images } = await readOrders(client, month);
  const deals = core.monthlyDealsOf(txs, month);
  const trouble = core.troubleSeenIn(txs, now);

  const sellers = core
    .topSellers(deals, users, trouble.sellers)
    .map(s => core.sellerEntryOf(users.get(s.id), images, s.count));

  // A collector is listed only after their own 12-month record is read and found clean
  const collectors = [];
  const candidates = core
    .collectorCandidates(deals, users, trouble)
    .slice(0, rules().maxBuyerChecks || 15);
  for (const candidate of candidates) {
    if (collectors.length >= (rules().topCount || 5)) {
      break;
    }
    const orders = await fetchBuyerOrders(client, candidate.id);
    if (buyerNumbersOf(orders, { now }).cleanRecord) {
      collectors.push(core.collectorEntryOf(users.get(candidate.id), images, candidate.count));
    }
  }

  log({
    event: 'worked-out',
    orders: txs.length,
    deals: deals.length,
    sellers: sellers.length,
    collectors: collectors.length,
  });
  return { month: month.key, sellers, collectors };
};

let cache = null; // { at, month, boards }
let working = null;

/**
 * The boards, worked out again when older than the cache time or when the month changed.
 * One at a time.
 */
const currentBoards = async (client, now = Date.now()) => {
  const monthKey = core.monthOf(now).key;
  if (cache && cache.month === monthKey && now - cache.at < cacheMs()) {
    return cache.boards;
  }
  if (!working) {
    working = boardsFor(client, now)
      .then(boards => {
        cache = { at: now, month: boards.month, boards };
        return boards;
      })
      .finally(() => {
        working = null;
      });
  }
  return working;
};

const leaderboards = async (req, res, { now = Date.now } = {}) => {
  if (!core.isLeaderboardsOn() || settings.switches?.ranks !== true) {
    return res.status(404).json({ ok: false, error: 'off' });
  }
  const client = getIntegrationClient();
  if (!client) {
    return res.status(200).json({ ok: true, available: false, sellers: [], collectors: [] });
  }
  try {
    const boards = await currentBoards(client, now());
    // Not kept by browsers, so the boards reset for everyone when the month changes
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true, available: true, ...boards });
  } catch (e) {
    log({ event: 'failed', status: e?.status || null });
    return res.status(502).json({ ok: false, error: 'failed' });
  }
};

// Tests only
const clearCacheForTests = () => {
  cache = null;
  working = null;
};

module.exports = { leaderboards, boardsFor, clearCacheForTests };
