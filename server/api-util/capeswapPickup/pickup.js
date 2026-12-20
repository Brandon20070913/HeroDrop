/**
 * CapeSwap Local pickup with a handoff code (22 features, 9): the server's rules.
 *
 *   - The handoff code. Every pickup order has a 6-digit code that only the buyer is shown.
 *     It is worked out from the order's ID with a secret only this server has, so nothing is
 *     stored and nobody can work it out from the order. The seller types it in to finish the
 *     handoff.
 *   - Wrong tries. They are counted on the order (metadata, which only this server can
 *     write). After 5 wrong tries the order is locked for an hour.
 *   - The pickup address. It is saved in the listing's private data, which only the seller
 *     and this server can read. The buyer gets it from this server once the order is paid.
 *   - The delivery method of an order is checked against the listing, so an order can't
 *     skip the shipping fee by calling itself a pickup.
 */
const crypto = require('crypto');
const configFeatures22 = require('../../../src/config/configFeatures22');
const { AREA_KEY, ADDRESS_KEY, cleanPickupText } = require('../../../src/util/capeswapPickupCore');
const { isFeature22On } = require('../capeswapFeatures22/switches');

// On the order: { tries, lockedUntil, doneAt }
const PICKUP_KEY = 'capeswapPickup';

// (CapeSwap offers, Build 6: an accepted offer's payment is a paid step too)
const PAID_TRANSITIONS = require('../../../src/util/capeswapOffersCore').PAID_STEPS;
const HANDOFF_TRANSITION = 'transition/mark-delivered';
// The steps that end an order without a handoff
const UNDONE_TRANSITIONS = [
  'transition/expire-payment',
  // Klarna at checkout (CHECKOUT_KLARNA): nobody paid at Klarna, or the buyer paid another way
  'transition/expire-klarna-payment',
  'transition/cancel-klarna-payment',
  'transition/cancel',
  'transition/auto-cancel',
  'transition/cancel-from-disputed',
  'transition/auto-cancel-from-disputed',
  // Sealed item protection (ext/sealed-protection): refunded after the return check
  'transition/refund-after-return-check',
  'transition/auto-refund-after-return-check',
  'transition/operator-refund-after-return',
  'transition/auto-refund-from-return-review',
];
const ERROR_TEXT = 'capeswap-delivery-method';
const MINUTE_MS = 60 * 1000;

const fallbackSecret = crypto.randomBytes(32).toString('hex');
const secret = (env = process.env) => env.SHARETRIBE_INTEGRATION_CLIENT_SECRET || fallbackSecret;

/**
 * An order's 6-digit handoff code.
 *
 * @param {string} transactionId
 * @param {Object?} env
 * @returns {string} for example '042917'
 */
const codeFor = (transactionId, env = process.env) => {
  const bytes = crypto
    .createHmac('sha256', secret(env))
    .update(`pickup-handoff:${`${transactionId}`.toLowerCase()}`)
    .digest();
  return `${bytes.readUInt32BE(0) % 1000000}`.padStart(6, '0');
};

/**
 * Is this what the buyer was shown? Spaces and dashes a seller typed are ignored.
 */
const isRightCode = (typed, transactionId, env = process.env) => {
  const clean = `${typeof typed === 'string' ? typed : ''}`.replace(/[\s-]/g, '');
  if (!/^\d{6}$/.test(clean)) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(clean), Buffer.from(codeFor(transactionId, env)));
};

/**
 * Where an order's wrong tries stand: { tries, locked, minutesLeft, triesLeft }.
 *
 * @param {Object?} metadata the order's metadata
 * @param {Date?} now
 * @param {Object?} settings
 */
const triesOf = (metadata, now = new Date(), settings = configFeatures22) => {
  const saved = metadata && typeof metadata[PICKUP_KEY] === 'object' ? metadata[PICKUP_KEY] : {};
  const until = Date.parse(saved?.lockedUntil);
  const locked = Number.isFinite(until) && until > now.getTime();
  const tries = Number.isInteger(saved?.tries) && saved.tries > 0 ? saved.tries : 0;
  return {
    tries: locked ? 0 : tries,
    locked,
    minutesLeft: locked ? Math.ceil((until - now.getTime()) / MINUTE_MS) : 0,
    triesLeft: locked ? 0 : Math.max(0, settings.pickupCodeTries - tries),
  };
};

/**
 * What to save on the order after one more wrong try.
 *
 * @returns {{ value: Object, locked: boolean, triesLeft: number }}
 */
const afterWrongTry = (metadata, now = new Date(), settings = configFeatures22) => {
  const tries = triesOf(metadata, now, settings).tries + 1;
  if (tries >= settings.pickupCodeTries) {
    const lockedUntil = new Date(now.getTime() + settings.pickupLockMinutes * MINUTE_MS);
    return {
      value: { tries: 0, lockedUntil: lockedUntil.toISOString() },
      locked: true,
      triesLeft: 0,
    };
  }
  return { value: { tries }, locked: false, triesLeft: settings.pickupCodeTries - tries };
};

/**
 * Where a pickup order stands: 'unpaid', 'waiting' (paid, not handed over), 'done' (handed
 * over) or 'closed' (expired or cancelled).
 *
 * @param {Object} transaction as the SDK or the Integration API returns it
 * @returns {string}
 */
const handoffState = transaction => {
  const { lastTransition, transitions = [] } = transaction?.attributes || {};
  const names = transitions.map(t => t.transition);
  if (names.some(name => UNDONE_TRANSITIONS.includes(name))) {
    return 'closed';
  }
  if (!names.some(name => PAID_TRANSITIONS.includes(name))) {
    return 'unpaid';
  }
  return PAID_TRANSITIONS.includes(lastTransition) ? 'waiting' : 'done';
};

const isPickupOrder = transaction =>
  transaction?.attributes?.protectedData?.deliveryMethod === 'pickup';

const deliveryError = reason => {
  const error = new Error(ERROR_TEXT);
  error.status = 400;
  error.statusText = ERROR_TEXT;
  error.data = { capeswapDeliveryError: reason };
  return error;
};

/**
 * An order's delivery method must be one its listing offers, and the method the price was
 * worked out for must be the one saved on the order. It changes no price, fee or line item.
 *
 * Only orders for items are checked, and only while the feature is on.
 *
 * @param {Object?} listing the listing as Sharetribe returned it
 * @param {Object?} orderData what the browser sent for the price (deliveryMethod)
 * @param {Object?} protectedData what will be saved on the order (deliveryMethod)
 * @param {Object?} options { env }
 * @throws {Error} status 400
 */
const assertDeliveryMethod = (listing, orderData, protectedData, { env = process.env } = {}) => {
  const publicData = listing?.attributes?.publicData || {};
  if (!isFeature22On('localPickup', env) || publicData.unitType !== 'item') {
    return;
  }
  const priced = orderData?.deliveryMethod;
  const saved = protectedData?.deliveryMethod;
  const offersPickup = publicData.pickupEnabled === true;
  const offersShipping = publicData.shippingEnabled === true;
  if ((priced === 'pickup' || saved === 'pickup') && !offersPickup) {
    throw deliveryError('pickupNotOffered');
  }
  // A listing that only ships is always shipped
  if (offersShipping && !offersPickup && priced !== 'shipping') {
    throw deliveryError('shippingRequired');
  }
  if (saved != null && priced != null && saved !== priced) {
    throw deliveryError('mismatch');
  }
};

/**
 * A listing's pickup area (public), cleaned.
 */
const areaOf = (listing, settings = configFeatures22) =>
  cleanPickupText(listing?.attributes?.publicData?.[AREA_KEY], settings.pickupAreaMax);

/**
 * A listing's pickup address (private), cleaned. Needs the listing as the Integration API or
 * the seller's own SDK returns it.
 */
const addressOf = (listing, settings = configFeatures22) =>
  cleanPickupText(listing?.attributes?.privateData?.[ADDRESS_KEY], settings.pickupAddressMax);

module.exports = {
  PICKUP_KEY,
  AREA_KEY,
  ADDRESS_KEY,
  HANDOFF_TRANSITION,
  ERROR_TEXT,
  codeFor,
  isRightCode,
  triesOf,
  afterWrongTry,
  handoffState,
  isPickupOrder,
  assertDeliveryMethod,
  areaOf,
  addressOf,
};
