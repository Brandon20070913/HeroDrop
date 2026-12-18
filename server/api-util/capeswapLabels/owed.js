/**
 * CapeSwap labels, seller pays (December 16, 2026): reads what a seller owes for CapeSwap
 * labels, from their own sales (src/util/capeswapLabelsOwedCore.js does the sums).
 *
 * Its own switch, CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED, starts off. Reading never changes
 * anything, and nothing about a person or an amount is logged.
 */
const configLabels = require('../../../src/config/configCapeSwapLabels');
const owedCore = require('../../../src/util/capeswapLabelsOwedCore');

const PER_PAGE = 100;
// A safety stop: 20 pages of 100 sales. A seller with more can't be read in one go, so what
// they owe counts as unknown.
const MAX_PAGES = 20;

/**
 * Is the payout deduction switched on? (Only the word "true" turns it on, and never on the live
 * site without CAPESWAP_LABELS_ALLOW_LIVE=true: see settings.js.)
 */
const isDeductionOn = (env = process.env) => {
  // Read here, not at the top, to keep this file's own requires as they were
  const { isProductionLocked } = require('./settings');
  const raw = env[configLabels.payoutDeduction.switchSetting];
  return `${raw == null ? '' : raw}`.trim().toLowerCase() === 'true' && !isProductionLocked(env);
};

const owedUnknown = () => Object.assign(new Error('owed-unknown'), { code: 'owed-unknown' });

/**
 * Every order the seller sold, with its price lines and metadata.
 *
 * @param {Object} client the Integration API client
 * @param {string} sellerId
 * @param {Object?} options { maxPages }
 * @returns {Promise<Array<Object>>}
 * @throws owed-unknown when the seller has more sales than can be read in one go
 */
const fetchSellerSales = async (client, sellerId, { maxPages = MAX_PAGES } = {}) => {
  const txs = [];
  for (let page = 1; ; page += 1) {
    const res = await client.get('transactions/query', {
      providerId: sellerId,
      perPage: PER_PAGE,
      page,
    });
    (res?.data || []).forEach(tx => txs.push(tx));
    const totalPages = res?.meta?.totalPages || 1;
    const lastPage = res?.meta?.paginationLimit
      ? Math.min(totalPages, res.meta.paginationLimit)
      : totalPages;
    if (page >= lastPage) {
      // Sharetribe stops paging before the last order: not everything was read
      if (totalPages > lastPage) {
        throw owedUnknown();
      }
      return txs;
    }
    if (page >= maxPages) {
      throw owedUnknown();
    }
  }
};

/**
 * What the seller owes for CapeSwap labels.
 *
 * @param {Object} client the Integration API client
 * @param {string} sellerId
 * @param {Object?} options
 * @param {Function?} options.refresh async sales => {}: brings cancelled labels' refunds up to
 *   date first (refunds.js refreshOpenRefunds)
 * @returns {Promise<Object>} owedCore.owedOf's answer, with sales: the orders it read
 * @throws owed-unknown, or Sharetribe's error
 */
const readOwed = async (client, sellerId, { refresh = null } = {}) => {
  const sales = await fetchSellerSales(client, sellerId);
  if (refresh) {
    await refresh(sales);
  }
  return { ...owedCore.owedOf(sales), sales };
};

module.exports = { isDeductionOn, fetchSellerSales, readOwed, MAX_PAGES };
