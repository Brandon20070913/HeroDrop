/**
 * CapeSwap price help (fix #37 of the "50 fixes" job): what CapeSwap sales of the same item
 * (same category, maker, line, item number and edition) went for. The rules, with no Sharetribe calls, so they can be tested.
 */
const { isSuccessfulSale } = require('../../../src/util/capeswapSellerStatsCore');

// Sales of one item needed before they are shown (fewer could point at one person's sale)
const MIN_SALES = 3;

const ITEM_LINE_CODES = ['line-item/item', 'line-item/offer'];

/**
 * What one item sold for in an order, in US cents: the item's (or accepted offer's) price for
 * one, without shipping, a protector or fees. Null when the order isn't a completed sale.
 *
 * @param {Object} tx a transaction, as the Integration API sends it
 * @returns {number|null}
 */
const salePriceCentsOf = tx => {
  if (!isSuccessfulSale(tx)) {
    return null;
  }
  const lines = (tx?.attributes?.lineItems || []).filter(
    line => ITEM_LINE_CODES.includes(line?.code) && !line?.reversal
  );
  // An accepted offer replaces the listed price
  const line = lines.find(l => l.code === 'line-item/offer') || lines[0];
  const price = line?.unitPrice;
  return price && price.currency === 'USD' && Number.isInteger(price.amount) && price.amount > 0
    ? price.amount
    : null;
};

/**
 * Sold prices in short: how many, the lowest, the highest and the middle one. Prices only
 * when there are at least MIN_SALES.
 *
 * @param {Array<number>} cents
 * @returns {{count: number, lowCents?: number, highCents?: number, middleCents?: number}}
 */
const summarizeSales = cents => {
  const sorted = (cents || []).filter(c => Number.isInteger(c) && c > 0).sort((a, b) => a - b);
  const count = sorted.length;
  if (count < MIN_SALES) {
    return { count };
  }
  const mid = Math.floor(count / 2);
  const middleCents =
    count % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  return { count, lowCents: sorted[0], highCents: sorted[count - 1], middleCents };
};

module.exports = { MIN_SALES, salePriceCentsOf, summarizeSales };
