/**
 * CapeSwap: the seller numbers on a profile and on the item page, and the rule for the Trusted
 * Seller badge. One file, shared by the server (which counts and saves the numbers) and the
 * website (which shows them), so both always follow the same rule.
 *
 * - A successful sale: an order the seller sold that reached "completed" and was never
 *   cancelled or refunded.
 * - The Trusted Seller badge: 10 or more successful sales.
 * - The rating: the average of the public 1 to 5 star reviews buyers gave the seller, with one
 *   decimal, and how many there are.
 * - "Ships in about N days": the average time from payment to "marked shipped" over the seller's
 *   last 20 shipped orders. Shown from 3 orders on.
 *
 * It is a plain "module.exports" file with no imports, like capeswapPhotoCore.js, so the server
 * can read it without a build step.
 */

// ================ The rules ================ //

// Successful sales a seller needs for the Trusted Seller badge
const SALES_FOR_TRUSTED_BADGE = 10;

// "Ships in about N days" looks at this many of the seller's most recent shipped orders ...
const SHIP_TIME_ORDERS = 20;
// ... and shows only when there are at least this many
const SHIP_TIME_MIN_ORDERS = 3;

// The values of the "Seller status" user field (Console: Build > Users > User fields). The
// website shows the badge for TRUSTED_SELLER_STATUS. The server writes one of the two.
const TRUSTED_SELLER_STATUS = 'trusted-seller';
const NEW_SELLER_STATUS = 'new-seller';

// The keys in a user's metadata (only the marketplace and its server can write metadata; a
// user can read it but never change it)
const METADATA_KEYS = {
  sellerStatus: 'sellerStatus',
  successfulSales: 'successfulSales',
  sellerRating: 'sellerRating',
  shipDays: 'shipDays',
  statsUpdatedAt: 'statsUpdatedAt',
};

// ================ Order steps ================ //

// The steps that bring an order to "completed". In the purchase process this is the automatic
// step right after the buyer received the item (or 14 days after "marked shipped").
const COMPLETED_TRANSITIONS = [
  'transition/auto-complete',
  'transition/complete',
  'transition/operator-complete',
];

// Steps that can only happen after an order completed (the reviews), in case an order is read
// without its full list of steps
const AFTER_COMPLETED_TRANSITIONS = [
  'transition/review-1-by-provider',
  'transition/review-2-by-provider',
  'transition/review-1-by-customer',
  'transition/review-2-by-customer',
  'transition/expire-review-period',
  'transition/expire-provider-review-period',
  'transition/expire-customer-review-period',
];

// Steps that cancel or refund an order. An order with any of them is never a successful sale.
const CANCEL_OR_REFUND_TRANSITIONS = [
  'transition/cancel',
  'transition/auto-cancel',
  'transition/cancel-from-disputed',
  'transition/auto-cancel-from-disputed',
  'transition/expire-payment',
  'transition/decline',
  'transition/expire',
];

// The buyer paid
const PAID_TRANSITIONS = ['transition/confirm-payment'];
// The seller marked the order shipped (the process calls it "delivered"), or the operator did
const SHIPPED_TRANSITIONS = ['transition/mark-delivered', 'transition/operator-mark-delivered'];

// A step whose name says it cancels or refunds, even in a process written later
const looksLikeCancelOrRefund = name =>
  typeof name === 'string' &&
  (CANCEL_OR_REFUND_TRANSITIONS.includes(name) || /cancel|refund/.test(name));

const transitionNames = tx => {
  const attributes = tx?.attributes || tx || {};
  const steps = Array.isArray(attributes.transitions) ? attributes.transitions : [];
  const names = steps.map(s => s?.transition).filter(n => typeof n === 'string');
  if (typeof attributes.lastTransition === 'string' && !names.includes(attributes.lastTransition)) {
    names.push(attributes.lastTransition);
  }
  return names;
};

/**
 * Is this order a successful sale? It completed and was never cancelled or refunded.
 *
 * @param {Object} tx an order (transaction) as Sharetribe sends it, with attributes.transitions
 * @returns {boolean}
 */
const isSuccessfulSale = tx => {
  const names = transitionNames(tx);
  if (names.length === 0 || names.some(looksLikeCancelOrRefund)) {
    return false;
  }
  return names.some(
    n => COMPLETED_TRANSITIONS.includes(n) || AFTER_COMPLETED_TRANSITIONS.includes(n)
  );
};

/**
 * How many of these orders are successful sales.
 *
 * @param {Array<Object>} txs orders where the user is the seller
 * @returns {number}
 */
const countSuccessfulSales = txs => (Array.isArray(txs) ? txs.filter(isSuccessfulSale).length : 0);

/**
 * Has a seller with this many successful sales earned the Trusted Seller badge?
 *
 * @param {number} successfulSales
 * @returns {boolean}
 */
const earnsTrustedBadge = successfulSales =>
  Number.isFinite(successfulSales) && successfulSales >= SALES_FOR_TRUSTED_BADGE;

// ================ Ratings ================ //

const isWholeStar = rating => Number.isInteger(rating) && rating >= 1 && rating <= 5;

/**
 * The average of 1 to 5 star ratings, with one decimal, and how many there are.
 * Anything that is not a whole number from 1 to 5 is left out.
 *
 * @param {Array<number>} ratings
 * @returns {{average: number, count: number}|null} null when there are none
 */
const averageRating = ratings => {
  const valid = (Array.isArray(ratings) ? ratings : []).filter(isWholeStar);
  if (valid.length === 0) {
    return null;
  }
  const sum = valid.reduce((total, r) => total + r, 0);
  // Whole numbers first, so 4.95 is never written as 4.9499999
  const average = Math.round((sum * 10) / valid.length) / 10;
  return { average, count: valid.length };
};

/**
 * The seller's rating from reviews: only public reviews that buyers wrote about this seller.
 *
 * @param {Array<Object>} reviews reviews with attributes { type, state, rating } (the state is
 *   left out by the Marketplace API, which only sends public reviews)
 * @param {Object?} options
 * @param {string?} options.sellerId only reviews whose subject is this user, when the subject
 *   is known
 * @returns {{average: number, count: number}|null}
 */
const sellerRatingFromReviews = (reviews, options = {}) => {
  const { sellerId } = options;
  const ratings = (Array.isArray(reviews) ? reviews : [])
    .filter(r => {
      const a = r?.attributes || {};
      const subjectId = r?.subjectId || r?.relationships?.subject?.data?.id;
      const subjectUuid = subjectId?.uuid || subjectId;
      const isAboutSeller = !sellerId || !subjectUuid || subjectUuid === sellerId;
      const isPublic = a.state == null || a.state === 'public';
      const isDeleted = a.deleted === true;
      return a.type === 'ofProvider' && isPublic && !isDeleted && isAboutSeller;
    })
    .map(r => r.attributes.rating);
  return averageRating(ratings);
};

// ================ Shipping time ================ //

const DAY_MS = 24 * 60 * 60 * 1000;

const firstTimeOf = (tx, names) => {
  const steps = tx?.attributes?.transitions || tx?.transitions || [];
  const found = steps.find(s => names.includes(s?.transition));
  const time = found ? new Date(found.createdAt).getTime() : NaN;
  return Number.isFinite(time) ? time : null;
};

/**
 * The average days from payment to "marked shipped" over the most recent shipped orders.
 *
 * @param {Array<Object>} txs orders where the user is the seller, with attributes.transitions
 * @returns {{average: number, orders: number}|null} average with one decimal; null with none
 */
const shipDaysFromOrders = txs => {
  const shipped = (Array.isArray(txs) ? txs : [])
    .map(tx => ({
      paidAt: firstTimeOf(tx, PAID_TRANSITIONS),
      shippedAt: firstTimeOf(tx, SHIPPED_TRANSITIONS),
    }))
    .filter(o => o.paidAt != null && o.shippedAt != null && o.shippedAt >= o.paidAt)
    .sort((a, b) => b.shippedAt - a.shippedAt)
    .slice(0, SHIP_TIME_ORDERS);
  if (shipped.length === 0) {
    return null;
  }
  const totalDays = shipped.reduce((sum, o) => sum + (o.shippedAt - o.paidAt) / DAY_MS, 0);
  return { average: Math.round((totalDays / shipped.length) * 10) / 10, orders: shipped.length };
};

/**
 * The "N" in "Ships in about N days", or null while there are fewer than 3 shipped orders.
 *
 * @param {{average: number, orders: number}|null} shipDays
 * @returns {number|null} whole days, at least 1
 */
const shipDaysToShow = shipDays => {
  const { average, orders } = shipDays || {};
  if (!Number.isFinite(average) || !Number.isFinite(orders) || orders < SHIP_TIME_MIN_ORDERS) {
    return null;
  }
  return Math.max(1, Math.round(average));
};

// ================ All of it together ================ //

/**
 * The numbers for one seller, from all the orders they sold.
 *
 * @param {Array<Object>} txs orders where the user is the seller
 * @param {Array<Object>} reviews reviews on those orders
 * @param {string?} sellerId the seller's user ID
 * @returns {Object} the metadata to save (without the time stamp)
 */
const sellerStatsFromOrders = (txs, reviews, sellerId) => {
  const successfulSales = countSuccessfulSales(txs);
  return {
    [METADATA_KEYS.sellerStatus]: earnsTrustedBadge(successfulSales)
      ? TRUSTED_SELLER_STATUS
      : NEW_SELLER_STATUS,
    [METADATA_KEYS.successfulSales]: successfulSales,
    [METADATA_KEYS.sellerRating]: sellerRatingFromReviews(reviews, { sellerId }),
    [METADATA_KEYS.shipDays]: shipDaysFromOrders(txs),
  };
};

const sameValue = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Which metadata keys must change to match the new numbers. Empty when nothing changed, so the
 * server writes only when it has to.
 *
 * @param {Object?} currentMetadata the user's metadata now
 * @param {Object} stats from sellerStatsFromOrders
 * @param {string} now the time, as an ISO text
 * @returns {Object} the keys to write (null removes a key), or {} for no change
 */
const metadataUpdate = (currentMetadata, stats, now) => {
  const current = currentMetadata || {};
  const changed = Object.keys(stats).filter(key => !sameValue(current[key], stats[key]));
  if (changed.length === 0) {
    return {};
  }
  const update = changed.reduce((acc, key) => ({ ...acc, [key]: stats[key] ?? null }), {});
  return { ...update, [METADATA_KEYS.statsUpdatedAt]: now };
};

module.exports = {
  SALES_FOR_TRUSTED_BADGE,
  SHIP_TIME_ORDERS,
  SHIP_TIME_MIN_ORDERS,
  TRUSTED_SELLER_STATUS,
  NEW_SELLER_STATUS,
  METADATA_KEYS,
  COMPLETED_TRANSITIONS,
  CANCEL_OR_REFUND_TRANSITIONS,
  PAID_TRANSITIONS,
  SHIPPED_TRANSITIONS,
  isSuccessfulSale,
  countSuccessfulSales,
  earnsTrustedBadge,
  averageRating,
  sellerRatingFromReviews,
  shipDaysFromOrders,
  shipDaysToShow,
  sellerStatsFromOrders,
  metadataUpdate,
};
