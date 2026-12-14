/**
 * CapeSwap Shelf Card (19): a 3.5 × 2 in card (business card size) for the shelf, for things a
 * buyer got through CapeSwap. The item's name, line, year and edition, "From the collection of
 * @handle" and a small CapeSwap wordmark. One card, or a sheet of up to 10 from several orders.
 */
import { identityOf } from './capeswapCollection';
import { editionOf } from './capeswapProofCore';
import { COMPLETED_TRANSITIONS } from './capeswapHistoryCore';

export const MAX_CARDS = 10;
export const ORDERS_PARAM = 'orders';

// The order was delivered (or later): the card can be printed
export const DELIVERED_TRANSITIONS = [
  'transition/mark-delivered',
  'transition/operator-mark-delivered',
  'transition/mark-received-from-purchased',
  'transition/mark-received',
  'transition/auto-mark-received',
  'transition/mark-received-from-disputed',
  // Launch basics Build 5: the carrier's tracking showed it delivered, and what can follow
  'transition/operator-mark-carrier-delivered',
  'transition/mark-received-after-carrier-delivered',
  'transition/auto-mark-received-after-carrier-delivered',
  ...COMPLETED_TRANSITIONS,
];

// The order page's states from delivery on (src/transactions/transactionProcessPurchase.js)
export const DELIVERED_STATES = [
  'delivered',
  'carrier-delivered',
  'received',
  'completed',
  'reviewed',
  'reviewed-by-customer',
  'reviewed-by-provider',
];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isWholeYear = y => Number.isInteger(y) && y >= 1900 && y <= 2100;

/**
 * The order IDs asked for in the address (?orders=id,id), checked, at most 10.
 *
 * @param {string} search location.search
 * @returns {Array<string>}
 */
export const orderIdsFromSearch = search => {
  const value = new URLSearchParams(search || '').get(ORDERS_PARAM) || '';
  const ids = value
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(id => UUID_PATTERN.test(id));
  return [...new Set(ids)].slice(0, MAX_CARDS);
};

/**
 * '?orders=id,id' for the page address.
 */
export const searchForOrders = ids =>
  ids.length > 0 ? `?${ORDERS_PARAM}=${ids.slice(0, MAX_CARDS).join(',')}` : '';

/**
 * The card for an order, or null when the order can't have one (not delivered yet, or its
 * listing was deleted).
 *
 * @param {Object} tx an order with its listing (denormalised)
 * @returns {{ id, name, line, year, edition: { number, size }|null, editionText }|null}
 */
export const shelfCardOf = tx => {
  const listing = tx?.listing;
  const attributes = listing?.attributes || {};
  if (
    !tx?.id?.uuid ||
    !DELIVERED_TRANSITIONS.includes(tx.attributes?.lastTransition) ||
    !listing ||
    attributes.deleted ||
    !attributes.title
  ) {
    return null;
  }
  const publicData = attributes.publicData || {};
  const identity = identityOf(listing);
  return {
    id: tx.id.uuid,
    name: attributes.title,
    line: identity.line || '',
    year: isWholeYear(publicData.releaseYear) ? publicData.releaseYear : null,
    edition: editionOf(publicData),
    editionText: identity.edition || '',
  };
};
