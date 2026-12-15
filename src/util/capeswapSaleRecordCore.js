/**
 * CapeSwap seller reliability, Build 5: better sale records.
 *
 * When an order completes, what was sold is saved on the order (metadata "capeswapSale"): the
 * category, item number, title, condition, box state, sale price and day, as the listing was at
 * that moment. A later edit of the listing does not change it.
 *
 * Two sales are of the same item when the category, the cleaned-up title and the item number all
 * match; never on the item number alone. The cleaned-up title is the title as written, without
 * case, accents, spaces, punctuation or a first "The" ("The Amazing Spider-Man #300" and
 * "amazing spider-man 300" match; "ASM 300" does not).
 *
 * Nothing here is shown to buyers. Read by the server (plain CommonJS, like capeswapValueCore.js).
 */
const { isSuccessfulSale } = require('./capeswapSellerStatsCore');
const {
  ITEM_NUMBER_KEY,
  completedAtOf,
  normaliseLine,
  normaliseNumber,
} = require('./capeswapValueCore');

const SALE_RECORD_KEY = 'capeswapSale';
const CATEGORY_KEY = 'categoryLevel1';
const ITEM_LINE_CODES = ['line-item/item', 'line-item/offer'];
const BUNDLE_ITEM_LINE_PREFIX = 'line-item/bundle-item-';

const clean = (v, max) =>
  typeof v === 'string' || typeof v === 'number'
    ? `${v}`
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

/**
 * The cleaned-up title: "The Amazing Spider-Man #300" -> "amazingspiderman300".
 */
const cleanTitle = title => normaliseLine(clean(title, 200));

/**
 * The price one item sold for, in US cents: the item's (or the accepted offer's) price, with no
 * shipping, fees or discounts. Null for a bundle (one price can't be told apart from the rest).
 */
const soldPriceCentsOf = tx => {
  const lines = (tx?.attributes?.lineItems || []).filter(l => l && !l.reversal);
  if (lines.some(l => `${l.code || ''}`.startsWith(BUNDLE_ITEM_LINE_PREFIX))) {
    return null;
  }
  const items = lines.filter(l => ITEM_LINE_CODES.includes(l.code));
  const line = items.find(l => l.code === 'line-item/offer') || items[0];
  const price = line?.unitPrice;
  return price && price.currency === 'USD' && Number.isInteger(price.amount) && price.amount > 0
    ? price.amount
    : null;
};

/**
 * The record of one completed sale, or null when the order is not a successful sale or has no
 * price in US dollars.
 *
 * @param {Object} tx the order, with its steps and price lines
 * @param {Object} listing the listing it sold, as it is now (with title and publicData)
 * @param {number} now milliseconds
 * @returns {Object|null} { category, itemNumber, title, titleKey, condition, box, priceCents,
 *   currency, soldAt, savedAt }
 */
const saleRecordOf = (tx, listing, now) => {
  if (!isSuccessfulSale(tx)) {
    return null;
  }
  const priceCents = soldPriceCentsOf(tx);
  const soldAt = completedAtOf(tx);
  if (!priceCents || !soldAt) {
    return null;
  }
  const attributes = listing?.attributes || {};
  const pub = attributes.publicData || {};
  return {
    category: clean(pub[CATEGORY_KEY], 60) || null,
    itemNumber: clean(pub[ITEM_NUMBER_KEY], 60) || null,
    title: clean(attributes.title, 200) || null,
    titleKey: cleanTitle(attributes.title) || null,
    condition: clean(pub.condition, 40) || null,
    box: clean(pub.box, 40) || null,
    priceCents,
    currency: 'USD',
    soldAt,
    savedAt: new Date(now).toISOString(),
  };
};

/**
 * The record saved on an order, or null.
 */
const saleRecordIn = metadata => {
  const r = metadata?.[SALE_RECORD_KEY];
  return r && typeof r === 'object' && Number.isInteger(r.priceCents) ? r : null;
};

/**
 * The key two sales of the same item share: category, cleaned-up title and item number. Null
 * when any of the three is missing, so a sale is never matched on its number alone.
 *
 * @param {{ category, title?, titleKey?, itemNumber }} item a record, or the same fields of a
 *   listing
 * @returns {string|null}
 */
const matchKeyOf = item => {
  const category = clean(item?.category, 60);
  const titleKey = item?.titleKey || cleanTitle(item?.title);
  const number = normaliseNumber(clean(item?.itemNumber, 60));
  return category && titleKey && number ? `${category}#${titleKey}#${number}` : null;
};

/**
 * The same fields of a listing, as it is now.
 */
const listingItemOf = listing => {
  const attributes = listing?.attributes || {};
  const pub = attributes.publicData || {};
  return { category: pub[CATEGORY_KEY], title: attributes.title, itemNumber: pub[ITEM_NUMBER_KEY] };
};

module.exports = {
  SALE_RECORD_KEY,
  cleanTitle,
  soldPriceCentsOf,
  saleRecordOf,
  saleRecordIn,
  matchKeyOf,
  listingItemOf,
};
