/**
 * CapeSwap Klarna at checkout (CHECKOUT_KLARNA): the rules, with nothing that needs a browser or
 * Sharetribe, so the website, the server and the tests share them.
 *
 * A Klarna payment is not like a card payment. The buyer leaves CapeSwap, pays on Klarna's own
 * page and comes back. So a Klarna order has its own steps in the purchase process on Sharetribe
 * (ext/klarna/default-purchase):
 *
 *   request-klarna-payment           the buyer picked Klarna: the item is held and the payment
 *                                    is prepared. The order waits in "klarna-pending-payment".
 *   confirm-klarna-payment           the buyer came back from Klarna and the payment went through
 *   operator-confirm-klarna-payment  the same, made by CapeSwap's server when the buyer paid at
 *                                    Klarna and never came back
 *   expire-klarna-payment            nobody paid in time: the item goes back on sale
 *   cancel-klarna-payment            CapeSwap's server ended the wait early (the buyer chose to
 *                                    pay another way)
 *
 * After a confirm step the order is "purchased", the same as a card order, and everything after
 * that (shipping, delivery, payout, reviews) is unchanged.
 *
 * Klarna is offered only when all of this is true (settings: klarna in configCapeSwapBuying.js):
 * the switch is on, the order is in US dollars, it ships to a US address, the total is between
 * the lowest and the highest amount, and it is a plain new order (not an accepted offer).
 *
 * A plain CommonJS file, like capeswapOffersCore.js, so the server reads it without a build
 * step. Money is always in whole US cents.
 */
const settings = require('../config/configCapeSwapBuying');

const rules = () => settings.klarna || {};
const step = name => `transition/${name}`;

// The name Stripe and the checkout use for this way to pay
const PAYMENT_METHOD = 'klarna';

const STATES = {
  // The buyer is at Klarna (or on the way back)
  WAITING: 'klarna-pending-payment',
  // The order was paid: the normal flow from here on
  PURCHASED: 'purchased',
  // Nobody paid: the same end as a card payment that ran out of time
  EXPIRED: 'payment-expired',
};

const REQUEST_KLARNA_PAYMENT = step('request-klarna-payment');
const CONFIRM_KLARNA_PAYMENT = step('confirm-klarna-payment');
const OPERATOR_CONFIRM_KLARNA_PAYMENT = step('operator-confirm-klarna-payment');
const EXPIRE_KLARNA_PAYMENT = step('expire-klarna-payment');
const CANCEL_KLARNA_PAYMENT = step('cancel-klarna-payment');

// Every Klarna step: { name: { from, to } } (from: null for the step that starts an order). The
// same list as ext/klarna/tools/make-klarna-process.py makes; a test compares the two.
const STEPS = {
  [REQUEST_KLARNA_PAYMENT]: { from: null, to: STATES.WAITING },
  [CONFIRM_KLARNA_PAYMENT]: { from: STATES.WAITING, to: STATES.PURCHASED },
  [OPERATOR_CONFIRM_KLARNA_PAYMENT]: { from: STATES.WAITING, to: STATES.PURCHASED },
  [EXPIRE_KLARNA_PAYMENT]: { from: STATES.WAITING, to: STATES.EXPIRED },
  [CANCEL_KLARNA_PAYMENT]: { from: STATES.WAITING, to: STATES.EXPIRED },
};
const STEP_NAMES = Object.keys(STEPS);

// The order was paid with Klarna: the buyer came back, or CapeSwap's server finished it
const PAID_KLARNA_STEPS = [CONFIRM_KLARNA_PAYMENT, OPERATOR_CONFIRM_KLARNA_PAYMENT];
// The order ended without a payment
const UNDONE_KLARNA_STEPS = [EXPIRE_KLARNA_PAYMENT, CANCEL_KLARNA_PAYMENT];
// Only CapeSwap's server may run these two (never a browser)
const OPERATOR_KLARNA_STEPS = [OPERATOR_CONFIRM_KLARNA_PAYMENT, CANCEL_KLARNA_PAYMENT];

const isKlarnaStep = name => Object.prototype.hasOwnProperty.call(STEPS, `${name}`);
const isPaidKlarnaStep = name => PAID_KLARNA_STEPS.includes(name);
const isWaitingKlarnaStep = name => name === REQUEST_KLARNA_PAYMENT;

// ================ May this order be paid with Klarna? ================ //

const lowestInCents = () => Number(rules().minTotalInCents) || 0;
const highestInCents = () => Number(rules().maxTotalInCents) || 0;
const currencyOf = () => rules().currency || 'USD';
const countryOf = () => rules().country || 'US';
const waitMinutes = () => Number(rules().waitMinutes) || 30;

const upper = value => `${value == null ? '' : value}`.trim().toUpperCase();

/**
 * May this order be paid with Klarna?
 *
 * The checkout asks before the address is typed, so there a missing country passes
 * (strictCountry: false). The server asks with the order's real address and total, and there a
 * missing country is a no (strictCountry: true).
 *
 * @param {Object} order
 * @param {boolean} order.on the switch CHECKOUT_KLARNA
 * @param {string?} order.currency e.g. 'USD'
 * @param {number?} order.totalInCents what the buyer pays, everything in
 * @param {string?} order.country the shipping address's country, e.g. 'US'
 * @param {string?} order.deliveryMethod 'shipping' or 'pickup'
 * @param {boolean?} order.isOffer the order is the payment of an accepted offer
 * @param {boolean?} order.familyMode the buyer has Family Mode on
 * @param {boolean?} order.strictCountry a missing country is a no
 * @returns {{ ok: boolean, reason: string|null }} reason: 'off', 'offer', 'family', 'pickup',
 *   'currency', 'country', 'low' or 'high'
 */
const klarnaFits = ({
  on,
  currency,
  totalInCents,
  country,
  deliveryMethod,
  isOffer = false,
  familyMode = false,
  strictCountry = false,
} = {}) => {
  const no = reason => ({ ok: false, reason });
  if (on !== true) {
    return no('off');
  }
  if (isOffer) {
    return no('offer');
  }
  if (familyMode) {
    return no('family');
  }
  if (deliveryMethod && deliveryMethod !== 'shipping') {
    return no('pickup');
  }
  if (upper(currency) !== currencyOf()) {
    return no('currency');
  }
  const place = upper(country);
  if (place ? place !== countryOf() : strictCountry) {
    return no('country');
  }
  const total = Number(totalInCents);
  if (!Number.isInteger(total) || total < lowestInCents()) {
    return no('low');
  }
  if (highestInCents() > 0 && total > highestInCents()) {
    return no('high');
  }
  return { ok: true, reason: null };
};

/**
 * Where a Klarna order stands, from its last step.
 *
 * @param {string} lastTransition
 * @returns {'waiting'|'paid'|'undone'|null} null: not a Klarna step (a card order, or a Klarna
 *   order that has moved on to shipping)
 */
const standingOf = lastTransition => {
  if (lastTransition === REQUEST_KLARNA_PAYMENT) {
    return 'waiting';
  }
  if (PAID_KLARNA_STEPS.includes(lastTransition)) {
    return 'paid';
  }
  if (UNDONE_KLARNA_STEPS.includes(lastTransition)) {
    return 'undone';
  }
  return null;
};

/**
 * Was this order paid with Klarna? Told from the order's steps, so it also answers for an order
 * that has moved on to shipping.
 *
 * @param {Array<{ transition: string }>?} transitions the order's steps so far
 * @returns {boolean}
 */
const wasPaidWithKlarna = transitions =>
  Array.isArray(transitions) && transitions.some(t => PAID_KLARNA_STEPS.includes(t?.transition));

module.exports = {
  PAYMENT_METHOD,
  STATES,
  STEPS,
  STEP_NAMES,
  REQUEST_KLARNA_PAYMENT,
  CONFIRM_KLARNA_PAYMENT,
  OPERATOR_CONFIRM_KLARNA_PAYMENT,
  EXPIRE_KLARNA_PAYMENT,
  CANCEL_KLARNA_PAYMENT,
  PAID_KLARNA_STEPS,
  UNDONE_KLARNA_STEPS,
  OPERATOR_KLARNA_STEPS,
  isKlarnaStep,
  isPaidKlarnaStep,
  isWaitingKlarnaStep,
  lowestInCents,
  highestInCents,
  currencyOf,
  countryOf,
  waitMinutes,
  klarnaFits,
  standingOf,
  wasPaidWithKlarna,
};
