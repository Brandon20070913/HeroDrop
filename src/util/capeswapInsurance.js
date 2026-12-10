/**
 * CapeSwap Insurance Report (18): the rows of the owner's printable collection report, and the
 * collection items made for things they bought on CapeSwap.
 *
 * An item bought here joins the collection the first time the owner opens the report (a
 * completed order, not listed again with "Sell this on CapeSwap"). It is a collection item like
 * any other (capeswapCollection.js), with in its private data, which only the owner reads:
 *
 *   paidPrice      what they paid for the item (the item's price, not shipping)
 *   releaseYear    the listing's release year, when it gave one
 *   capeswapOrder  { id, listingId, receiptOnFile }: the order it came from. An item removed
 *                  from the collection keeps it, so it is never added again.
 *
 * Its photos stay the seller's: the report shows the photo of the listing it was bought
 * through until the owner adds their own.
 */
import {
  COLLECTION_LISTING_TYPE,
  VALUE_CURRENCY,
  currentValueOf,
  identityOf,
  isActiveItem,
} from './capeswapCollection';
import { isOrderCompleted } from './capeswapHistoryCore';
import { editionOf } from './capeswapProofCore';
import { isProfessionallyGraded, gradeBandOf } from './capeswapGradesCore';

export const ORDER_KEY = 'capeswapOrder';
export const YEAR_KEY = 'releaseYear';
// At most this many items are added at a time
export const MAX_ADDED_AT_ONCE = 20;
const ITEM_LINE_CODE = 'line-item/item';

const idOf = entity => entity?.id?.uuid || null;
const privateOf = item => item?.attributes?.privateData || {};
const isWholeYear = y => Number.isInteger(y) && y >= 1900 && y <= 2100;
const withoutEmptyKeys = obj =>
  Object.entries(obj).reduce(
    (acc, [k, v]) => (v == null || v === '' ? acc : { ...acc, [k]: v }),
    {}
  );

/**
 * The order an item came from, or null.
 */
export const orderOfItem = item => {
  const order = privateOf(item)[ORDER_KEY];
  return order && typeof order.id === 'string' ? order : null;
};

/**
 * The completed orders whose item isn't in the collection yet (and never was).
 *
 * @param {Array<Object>} orders the owner's orders, with their listing (denormalised)
 * @param {Array<Object>} items all the owner's collection items, removed and sold ones too
 * @returns {Array<Object>}
 */
export const ordersToAdd = (orders, items) => {
  const have = new Set(
    (items || [])
      .map(orderOfItem)
      .filter(Boolean)
      .map(o => o.id)
  );
  return (orders || []).filter(tx => {
    const listing = tx?.listing;
    const attributes = listing?.attributes || {};
    return (
      !!idOf(tx) &&
      isOrderCompleted(tx.attributes?.lastTransition) &&
      !have.has(idOf(tx)) &&
      !tx.attributes?.metadata?.resoldAs &&
      !!listing &&
      !attributes.deleted &&
      !!attributes.title &&
      attributes.publicData?.listingType !== COLLECTION_LISTING_TYPE
    );
  });
};

/**
 * What the buyer paid for the item itself: the item lines, without shipping or add-ons.
 *
 * @param {Object} tx
 * @returns {{ amount: number, currency: string }|null}
 */
export const paidForItemOf = tx => {
  const lines = (tx?.attributes?.lineItems || []).filter(
    l => l?.code === ITEM_LINE_CODE && (l.includeFor || []).includes('customer') && !l.reversal
  );
  const amount = lines.reduce((sum, l) => sum + (l.lineTotal?.amount || 0), 0);
  const currency = lines[0]?.lineTotal?.currency;
  return lines.length > 0 && amount >= 0 && currency ? { amount, currency } : null;
};

/**
 * The collection item for an order: the listing's title, category, condition, brand, line,
 * item number, edition and year, and the price paid, kept private.
 *
 * @param {Object} tx a completed order with its listing
 * @param {string} categoryKey config.categoryConfiguration.key, e.g. 'categoryLevel'
 * @returns {{ title: string, publicData: Object, privateData: Object }}
 */
export const collectionItemFromOrder = (tx, categoryKey = 'categoryLevel') => {
  const listing = tx.listing;
  const { title, publicData = {}, metadata = {} } = listing.attributes;
  // Brand, line, item number and edition from the listing's fields (as CapeSwap value reads
  // them), the edition from Edition Guard's numbers when it gave them
  const edition = editionOf(publicData);
  const found = identityOf(listing);
  const identity = withoutEmptyKeys({
    brand: found.brand.slice(0, 80),
    line: found.line.slice(0, 80),
    itemNumber: found.itemNumber.slice(0, 80),
    edition: edition ? `${edition.number}/${edition.size}` : found.edition.slice(0, 80),
  });
  return {
    title,
    publicData: withoutEmptyKeys({
      listingType: COLLECTION_LISTING_TYPE,
      collectionCategory: publicData[`${categoryKey}1`] || null,
      // A professionally graded item is "graded" in the collection, with its score band
      collectionCondition: isProfessionallyGraded(publicData)
        ? 'graded'
        : publicData.condition || null,
      collectionGrade: isProfessionallyGraded(publicData) ? gradeBandOf(publicData) : null,
    }),
    privateData: withoutEmptyKeys({
      paidPrice: paidForItemOf(tx),
      itemIdentity: Object.keys(identity).length > 0 ? identity : null,
      [YEAR_KEY]: isWholeYear(publicData.releaseYear) ? publicData.releaseYear : null,
      [ORDER_KEY]: {
        id: idOf(tx),
        listingId: idOf(listing),
        // The earlier seller's receipt, once the team approved it (Receipt on File, 7)
        receiptOnFile: metadata.receipt?.status === 'approved',
      },
    }),
  };
};

/**
 * A short order number, as on the report: the first 8 characters of the order ID.
 */
export const orderNumberOf = orderId =>
  typeof orderId === 'string' && orderId.length >= 8 ? orderId.slice(0, 8).toUpperCase() : null;

/**
 * One report row per item in the collection now.
 *
 * @param {Array<Object>} items the owner's collection items
 * @returns {Array<Object>} { id, item, name, line, year, edition, condition, grade, paid,
 *   value: { amount, source }|null, receipt, orderId, orderNumber, orderListingId }
 */
export const reportRowsOf = items =>
  (items || []).filter(isActiveItem).map(item => {
    const priv = privateOf(item);
    const pub = item.attributes?.publicData || {};
    const identity = priv.itemIdentity || {};
    const order = orderOfItem(item);
    const paid = priv.paidPrice;
    const value = currentValueOf(item);
    return {
      id: idOf(item),
      item,
      name: item.attributes?.title || '',
      line: typeof identity.line === 'string' ? identity.line : '',
      year: isWholeYear(priv[YEAR_KEY]) ? priv[YEAR_KEY] : null,
      edition: typeof identity.edition === 'string' ? identity.edition : '',
      condition: pub.collectionCondition || null,
      grade: pub.collectionGrade || null,
      paid:
        paid && Number.isInteger(paid.amount) && paid.currency === VALUE_CURRENCY
          ? paid.amount
          : null,
      value:
        value && value.currency === VALUE_CURRENCY
          ? { amount: value.amount, source: value.source }
          : null,
      receipt: order?.receiptOnFile === true,
      orderId: order?.id || null,
      orderNumber: orderNumberOf(order?.id),
      orderListingId: typeof order?.listingId === 'string' ? order.listingId : null,
    };
  });

/**
 * The totals: how many items, what they paid for the ones with a price, and their value.
 *
 * @param {Array<Object>} rows from reportRowsOf
 * @returns {{ count: number, paid: number, value: number, withoutValue: number }} cents (USD)
 */
export const reportTotalsOf = rows =>
  (rows || []).reduce(
    (t, r) => ({
      count: t.count + 1,
      paid: t.paid + (r.paid || 0),
      value: t.value + (r.value ? r.value.amount : 0),
      withoutValue: t.withoutValue + (r.value ? 0 : 1),
    }),
    { count: 0, paid: 0, value: 0, withoutValue: 0 }
  );
