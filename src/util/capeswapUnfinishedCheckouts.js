/**
 * CapeSwap pre-launch fix 1: unfinished checkouts.
 *
 * An order is started the moment a buyer presses Pay (or approves the payment in Apple Pay or
 * Google Pay): Sharetribe makes the payment first, and Stripe is asked to confirm it after
 * that. When the card is declined, the wallet payment does not go through, or the buyer leaves
 * the page, the started order waits 15 minutes for another try (30 at Klarna) and then ends as
 * "Payment expired". Nothing was charged, the item is back on sale, and it is not a failed deal
 * (src/util/capeswapBuyerPauseCore.js, src/util/capeswapBuyerBadgesCore.js).
 *
 * Such an order is not a purchase. The buyer's Purchases list leaves it out; it shows under the
 * small "Unfinished checkouts" link for 24 hours after it expired, then nowhere in that list.
 * (The order itself stays in Sharetribe, and its own page still opens.)
 *
 * A plain CommonJS file, so the server can read it without a build step.
 */

// The steps that end an order as "Payment expired", in every order process this site knows
const UNFINISHED_CHECKOUT_STEPS = [
  'transition/expire-payment',
  // Klarna at checkout (CHECKOUT_KLARNA): nobody paid at Klarna in time, or the buyer paid
  // another way
  'transition/expire-klarna-payment',
  'transition/cancel-klarna-payment',
];

// How long an unfinished checkout stays under the "Unfinished checkouts" link
const UNFINISHED_KEEP_HOURS = 24;
const HOUR_MS = 60 * 60 * 1000;

// The Purchases list shows them with ?view=unfinished
const UNFINISHED_VIEW = 'unfinished';
// At most this many are read for the link's number and its list (newest first)
const UNFINISHED_MAX = 50;

const isUnfinishedCheckoutStep = transition => UNFINISHED_CHECKOUT_STEPS.includes(transition);

const timeOf = value => {
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
};

/**
 * Is this order an unfinished checkout?
 *
 * @param {Object} tx an order (attributes.lastTransition)
 * @returns {boolean}
 */
const isUnfinishedCheckout = tx => isUnfinishedCheckoutStep(tx?.attributes?.lastTransition);

/**
 * Is this an unfinished checkout that still shows under the link: it expired in the last 24
 * hours?
 *
 * @param {Object} tx an order (attributes.lastTransition, attributes.lastTransitionedAt)
 * @param {number} now milliseconds
 * @returns {boolean}
 */
const isShownUnfinishedCheckout = (tx, now = Date.now()) => {
  const endedAt = timeOf(tx?.attributes?.lastTransitionedAt);
  return (
    isUnfinishedCheckout(tx) &&
    endedAt != null &&
    endedAt <= now &&
    now - endedAt < UNFINISHED_KEEP_HOURS * HOUR_MS
  );
};

/**
 * Every step an order list asks for when unfinished checkouts are left out.
 *
 * @param {Array<string>} transitions every step the site knows
 * @returns {Array<string>}
 */
const withoutUnfinishedCheckoutSteps = transitions =>
  (Array.isArray(transitions) ? transitions : []).filter(t => !isUnfinishedCheckoutStep(t));

/**
 * Is the Purchases list asked for its unfinished checkouts? (?view=unfinished)
 *
 * @param {Object?} searchParams the parsed query string
 * @returns {boolean}
 */
const isUnfinishedView = searchParams => searchParams?.view === UNFINISHED_VIEW;

module.exports = {
  UNFINISHED_CHECKOUT_STEPS,
  UNFINISHED_KEEP_HOURS,
  UNFINISHED_MAX,
  UNFINISHED_VIEW,
  isShownUnfinishedCheckout,
  isUnfinishedCheckout,
  isUnfinishedCheckoutStep,
  isUnfinishedView,
  withoutUnfinishedCheckoutSteps,
};
