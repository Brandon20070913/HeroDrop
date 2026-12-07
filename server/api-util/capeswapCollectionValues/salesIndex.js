/**
 * CapeSwap: the completed CapeSwap sales that "CapeSwap value" is worked out from. Only
 * CapeSwap's own orders, read with the Integration API. Nothing is ever read from another site.
 *
 * The list is read again at most every few hours and kept in memory. A sale counts when the
 * order completed (never cancelled or refunded) within the last 90 days; the rule itself is in
 * src/util/capeswapValueCore.js (saleOf, capeswapValueFor).
 */
const { saleOf, CAPESWAP_VALUE_RULES } = require('../../../src/util/capeswapValueCore');

const DAY_MS = 24 * 60 * 60 * 1000;
const PER_PAGE = 100;
// A safety stop: 50 pages of 100 orders
const MAX_PAGES = 50;
// Read again after this long
const CACHE_MS = 6 * 60 * 60 * 1000;
// An order completes some time after it was placed (14 days after "shipped", or later after a
// dispute), so orders placed this many days back can still have completed in the last 90 days
const EXTRA_DAYS = 90;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

/**
 * Every completed sale whose order was placed in the window, with what identifies the item.
 *
 * @param {Object} client from createIntegrationClient
 * @param {Object} options
 * @param {Function} options.now () => milliseconds
 * @returns {Promise<Array<Object>>} sales, see saleOf
 */
const loadRecentSales = async (client, { now = Date.now } = {}) => {
  const createdAtStart = new Date(
    now() - (CAPESWAP_VALUE_RULES.windowDays + EXTRA_DAYS) * DAY_MS
  ).toISOString();
  const sales = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('transactions/query', {
      createdAtStart,
      include: 'listing',
      perPage: PER_PAGE,
      page,
    });
    const listings = new Map(
      (res?.included || []).filter(r => r?.type === 'listing').map(l => [idOf(l.id), l])
    );
    (res?.data || []).forEach(tx => {
      const listing = listings.get(idOf(tx?.relationships?.listing?.data?.id));
      const sale = listing ? saleOf(tx, { ...listing, id: idOf(listing.id) }) : null;
      if (sale) {
        sales.push(sale);
      }
    });
    const totalPages = res?.meta?.totalPages || 1;
    if (page >= Math.min(totalPages, res?.meta?.paginationLimit || totalPages)) {
      break;
    }
  }
  return sales;
};

/**
 * The sales list, read at most every 6 hours.
 *
 * @returns {{ get: Function, invalidate: Function }}
 */
const createSalesIndex = (client, { now = Date.now } = {}) => {
  let cached = null; // { at, sales }
  let loading = null;
  return {
    get: async () => {
      if (cached && now() - cached.at < CACHE_MS) {
        return cached.sales;
      }
      if (!loading) {
        loading = loadRecentSales(client, { now })
          .then(sales => {
            cached = { at: now(), sales };
            return sales;
          })
          .finally(() => {
            loading = null;
          });
      }
      return loading;
    },
    // Read again next time; with olderThanMs, only when the list is older than that (so many
    // sellers' orders moving at once read the list once)
    invalidate: ({ olderThanMs = 0 } = {}) => {
      if (cached && now() - cached.at >= olderThanMs) {
        cached = null;
      }
    },
  };
};

module.exports = { loadRecentSales, createSalesIndex, idOf };
