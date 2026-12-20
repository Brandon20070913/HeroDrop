/**
 * CapeSwap: the seller numbers on a profile and on the item page, and the rule for the Trusted
 * Seller badge. One file, shared by the server (which counts and saves the numbers) and the
 * website (which shows them), so both always follow the same rule.
 *
 * - A successful sale: an order the seller sold that reached "completed" and was never
 *   cancelled or refunded. The profile shows how many.
 * - A qualifying sale (fix #36 of the "50 fixes" job): a successful sale with an item price of
 *   $20 or more, sent to an address the seller hasn't used for their own orders. Each buyer
 *   counts once. (A claim is the order's "dispute": an order with an open claim isn't completed,
 *   so it never counts while the claim is open.)
 * - The Trusted Seller badge: 10 or more qualifying sales, so 10 different buyers.
 * - The rating: the average of the public 1 to 5 star reviews buyers gave the seller, with one
 *   decimal, and how many there are.
 * - "Ships in about N days": the average time from payment to "marked shipped" over the seller's
 *   last 20 shipped orders. Shown from 3 orders on.
 *
 * It is a plain "module.exports" file with no imports, like capeswapPhotoCore.js, so the server
 * can read it without a build step.
 */

// ================ The rules ================ //

// Qualifying sales (each from a different buyer) a seller needs for the Trusted Seller badge
const SALES_FOR_TRUSTED_BADGE = 10;
// The smallest item price that counts toward the badge, in cents (shipping not included)
const QUALIFYING_SALE_MIN_CENTS = 2000;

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
  qualifyingSales: 'qualifyingSales',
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
  // Klarna at checkout (CHECKOUT_KLARNA): nobody paid at Klarna, or the buyer paid another way
  'transition/expire-klarna-payment',
  'transition/cancel-klarna-payment',
  'transition/decline',
  'transition/expire',
  // Sealed item protection (ext/sealed-protection): refunded after the return check
  'transition/refund-after-return-check',
  'transition/auto-refund-after-return-check',
  'transition/operator-refund-after-return',
  'transition/auto-refund-from-return-review',
];

// The steps into "received": the buyer got the item. The buyer pressed "received", or CapeSwap
// did it for them (after the wait, after the carrier's tracking showed it delivered, or after a
// claim was closed). The site shows the order as "Waiting for review" from here on, and no step
// cancels or refunds an order after this (capeswapSellerStatsCore.test.js reads the processes to
// make sure).
const DELIVERED_TRANSITIONS = [
  'transition/mark-received',
  'transition/auto-mark-received',
  'transition/mark-received-from-purchased',
  'transition/mark-received-after-carrier-delivered',
  'transition/auto-mark-received-after-carrier-delivered',
  'transition/mark-received-from-disputed',
  // Sealed item protection (ext/sealed-protection): the claim closed for the seller (the return
  // was not sent in time, or CapeSwap denied it after the return)
  'transition/expire-return-shipping',
  'transition/operator-deny-after-return',
];

// The buyer paid
// (CapeSwap offers, Build 6: the payment of an accepted offer is a paid step too; Build 6B:
// so is the same payment made with the buyer's saved card)
// (Klarna at checkout, CHECKOUT_KLARNA: a Klarna payment is a paid step too, whether the
// buyer came back from Klarna or CapeSwap's server finished the order)
const PAID_TRANSITIONS = [
  'transition/confirm-payment',
  'transition/confirm-offer-payment',
  'transition/autopay-offer',
  'transition/confirm-klarna-payment',
  'transition/operator-confirm-klarna-payment',
];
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

// Every step that shows the order was delivered: into "received" ("Waiting for review"), into
// "completed", or a later review step
const SALE_TRANSITIONS = [
  ...DELIVERED_TRANSITIONS,
  ...COMPLETED_TRANSITIONS,
  ...AFTER_COMPLETED_TRANSITIONS,
];

/**
 * CapeSwap's one rule for a sale (fix round 2, fix 4). Everything that counts a seller's sales
 * reads it: the sales number, every badge and its progress line, the seller card on listings
 * and the shop page.
 *
 * A sale counts once the order is delivered (the states the site shows as "Waiting for review"
 * and "Completed") and was never cancelled or refunded. Paid orders still waiting for delivery
 * do not count yet. Unpaid, expired, cancelled and refunded orders never count.
 *
 * The search page's Sold filter has its own rule (sold once the payment is taken), on purpose.
 *
 * @param {Object} tx an order (transaction) as Sharetribe sends it, with attributes.transitions
 * @returns {boolean}
 */
const isSale = tx => {
  const names = transitionNames(tx);
  if (names.length === 0 || names.some(looksLikeCancelOrRefund)) {
    return false;
  }
  return names.some(n => SALE_TRANSITIONS.includes(n));
};

/**
 * When an order became a sale: the time of its first delivered, completed or review step.
 *
 * @param {Object} tx an order with attributes.transitions
 * @returns {number|null} milliseconds, or null when it is not a sale or has no step with a time
 */
const saleCountedAt = tx => {
  if (!isSale(tx)) {
    return null;
  }
  const steps = Array.isArray(tx?.attributes?.transitions) ? tx.attributes.transitions : [];
  const times = steps
    .filter(s => SALE_TRANSITIONS.includes(s?.transition))
    .map(s => new Date(s?.createdAt).getTime())
    .filter(Number.isFinite);
  return times.length > 0 ? Math.min(...times) : null;
};

// The older name of the same rule, kept so every place that counts sales follows it
const isSuccessfulSale = isSale;

/**
 * Did this order reach "completed" (or a review step), and was it never cancelled or refunded?
 * Only for the money rules that were written for "completed" (rewards earned after completion,
 * the seller-invite lower fee), so their timing stays exactly as it was. In the purchase process
 * "completed" follows "received" right away, so the two rules differ only for a moment.
 *
 * @param {Object} tx an order with attributes.transitions
 * @returns {boolean}
 */
const isCompletedOrder = tx => {
  const names = transitionNames(tx);
  if (names.length === 0 || names.some(looksLikeCancelOrRefund)) {
    return false;
  }
  return names.some(
    n => COMPLETED_TRANSITIONS.includes(n) || AFTER_COMPLETED_TRANSITIONS.includes(n)
  );
};

/**
 * Has the buyer paid for this order, and was it never cancelled or refunded? In the purchase
 * process the paid step is the one that takes (captures) the payment. True from that moment on,
 * also once the order completed.
 *
 * @param {Object} tx an order as Sharetribe sends it, with attributes.transitions
 * @returns {boolean}
 */
const isPaidOrder = tx => {
  const names = transitionNames(tx);
  return names.some(n => PAID_TRANSITIONS.includes(n)) && !names.some(looksLikeCancelOrRefund);
};

/**
 * When the buyer paid: the time of the order's paid step.
 *
 * @param {Object} tx an order with attributes.transitions
 * @returns {string|null} an ISO time, or null when the order has no paid step with a time
 */
const paidAtOf = tx => {
  const steps = Array.isArray(tx?.attributes?.transitions) ? tx.attributes.transitions : [];
  const step = steps.find(s => PAID_TRANSITIONS.includes(s?.transition));
  const at = step?.createdAt ? new Date(step.createdAt).getTime() : NaN;
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
};

/**
 * How many of these orders are sales (isSale).
 *
 * @param {Array<Object>} txs orders where the user is the seller
 * @returns {number}
 */
const countSuccessfulSales = txs => (Array.isArray(txs) ? txs.filter(isSuccessfulSale).length : 0);

// ================ Qualifying sales (fix #36) ================ //

const ITEM_LINE_CODES = ['line-item/item', 'line-item/offer'];

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

/**
 * The item price of an order in cents: the item (or accepted offer) lines, without shipping,
 * a protector or fees.
 */
const itemCentsOf = tx =>
  (tx?.attributes?.lineItems || [])
    .filter(line => ITEM_LINE_CODES.includes(line?.code) && !line?.reversal)
    .reduce((sum, line) => {
      const amount = line?.lineTotal?.amount;
      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);

/**
 * An address as one comparable text: the street line and the ZIP code, small letters and digits
 * only. Null when either is missing.
 *
 * @param {Object?} address { line1, postalCode, ... }
 * @returns {string|null}
 */
const addressKeyOf = address => {
  const clean = v => (typeof v === 'string' ? v.toLowerCase().replace(/[^a-z0-9]/g, '') : '');
  const line1 = clean(address?.line1);
  const postalCode = clean(address?.postalCode);
  return line1 && postalCode ? `${line1}|${postalCode}` : null;
};

// The address an order was sent to (saved on the order at checkout)
const shippingAddressKeyOf = tx =>
  addressKeyOf(tx?.attributes?.protectedData?.shippingDetails?.address);

const customerIdOf = tx => idOf(tx?.relationships?.customer?.data?.id);

/**
 * How many qualifying sales: different buyers with at least one completed order of $20 or more
 * that wasn't sent to one of the seller's own addresses.
 *
 * @param {Array<Object>} txs orders where the user is the seller, with the customer included
 * @param {Object?} options
 * @param {Array<string>?} options.sellerAddressKeys addressKeyOf the addresses the seller had
 *   their own orders sent to
 * @returns {number}
 */
const countQualifyingSales = (txs, options = {}) => {
  const own = new Set((options.sellerAddressKeys || []).filter(Boolean));
  const buyers = new Set();
  (Array.isArray(txs) ? txs : []).forEach(tx => {
    const buyer = customerIdOf(tx);
    const addressKey = shippingAddressKeyOf(tx);
    if (
      buyer &&
      isSuccessfulSale(tx) &&
      itemCentsOf(tx) >= QUALIFYING_SALE_MIN_CENTS &&
      !(addressKey && own.has(addressKey))
    ) {
      buyers.add(buyer);
    }
  });
  return buyers.size;
};

/**
 * Has a seller with this many qualifying sales earned the Trusted Seller badge?
 *
 * @param {number} successfulSales
 * @returns {boolean}
 */
const earnsTrustedBadge = qualifyingSales =>
  Number.isFinite(qualifyingSales) && qualifyingSales >= SALES_FOR_TRUSTED_BADGE;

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
 * @param {Array<Object>} txs orders where the user is the seller (with the customer included)
 * @param {Array<Object>} reviews reviews on those orders
 * @param {string?} sellerId the seller's user ID
 * @param {Object?} options { sellerAddressKeys }, see countQualifyingSales
 * @returns {Object} the metadata to save (without the time stamp)
 */
const sellerStatsFromOrders = (txs, reviews, sellerId, options = {}) => {
  const successfulSales = countSuccessfulSales(txs);
  const qualifyingSales = countQualifyingSales(txs, options);
  return {
    [METADATA_KEYS.sellerStatus]: earnsTrustedBadge(qualifyingSales)
      ? TRUSTED_SELLER_STATUS
      : NEW_SELLER_STATUS,
    [METADATA_KEYS.successfulSales]: successfulSales,
    [METADATA_KEYS.qualifyingSales]: qualifyingSales,
    [METADATA_KEYS.sellerRating]: sellerRatingFromReviews(reviews, { sellerId }),
    [METADATA_KEYS.shipDays]: shipDaysFromOrders(txs),
  };
};

// The same value, whatever order an object's keys come back in from Sharetribe
const stableText = value =>
  JSON.stringify(value ?? null, (key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.keys(v)
          .sort()
          .reduce((acc, k) => ({ ...acc, [k]: v[k] }), {})
      : v
  );
const sameValue = (a, b) => stableText(a) === stableText(b);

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
  QUALIFYING_SALE_MIN_CENTS,
  countQualifyingSales,
  addressKeyOf,
  itemCentsOf,
  SHIP_TIME_ORDERS,
  SHIP_TIME_MIN_ORDERS,
  TRUSTED_SELLER_STATUS,
  NEW_SELLER_STATUS,
  METADATA_KEYS,
  COMPLETED_TRANSITIONS,
  AFTER_COMPLETED_TRANSITIONS,
  DELIVERED_TRANSITIONS,
  SALE_TRANSITIONS,
  CANCEL_OR_REFUND_TRANSITIONS,
  PAID_TRANSITIONS,
  SHIPPED_TRANSITIONS,
  isSale,
  saleCountedAt,
  isSuccessfulSale,
  isCompletedOrder,
  isPaidOrder,
  paidAtOf,
  countSuccessfulSales,
  earnsTrustedBadge,
  averageRating,
  sellerRatingFromReviews,
  shipDaysFromOrders,
  shipDaysToShow,
  sellerStatsFromOrders,
  metadataUpdate,
};
