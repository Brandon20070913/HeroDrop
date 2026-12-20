/**
 * CapeSwap payout date (fix #29 of the "50 fixes" job): when the payout of a sale is sent,
 * worked out from the current rules (config/configCapeSwapPayouts.js):
 *
 * - The payout is sent when the order is received: the buyer marks it received, or the order
 *   process does it 14 days after the seller marked it shipped.
 * - The site doesn't promise the day it reaches the bank (user friction Q7): it says "usually a
 *   few business days, and up to 10".
 *
 * Only a guide for the seller: nothing here moves money.
 *
 * (This file ends with "module.exports" on purpose: the server can read it too.)
 */
const payouts = require('../config/configCapeSwapPayouts');
const { addCalendarDays, wallClock } = require('./capeswapFirstsCore');

// (CapeSwap offers, Build 6: the payment of an accepted offer is a paid step too; Build 6B:
// so is the same payment made with the buyer's saved card)
// (Klarna at checkout, CHECKOUT_KLARNA: a Klarna payment is a paid step too, whether the
// buyer came back from Klarna or CapeSwap's server finished the order)
const NOT_SHIPPED = [
  'transition/confirm-payment',
  'transition/confirm-offer-payment',
  'transition/autopay-offer',
  'transition/confirm-klarna-payment',
  'transition/operator-confirm-klarna-payment',
];
const SHIPPED = ['transition/mark-delivered', 'transition/operator-mark-delivered'];
const RECEIVED = [
  'transition/mark-received-from-purchased',
  'transition/mark-received',
  'transition/auto-mark-received',
  'transition/mark-received-from-disputed',
  // Launch basics Build 5 (orders on the prepared process only)
  'transition/mark-received-after-carrier-delivered',
  'transition/auto-mark-received-after-carrier-delivered',
  // Sealed item protection (ext/sealed-protection): the claim closed for the seller (the return
  // was not sent in time, or CapeSwap denied it after the return)
  'transition/expire-return-shipping',
  'transition/operator-deny-after-return',
];
const AFTER_RECEIVED = [
  ...RECEIVED,
  'transition/auto-complete',
  'transition/review-1-by-provider',
  'transition/review-2-by-provider',
  'transition/review-1-by-customer',
  'transition/review-2-by-customer',
  'transition/expire-review-period',
  'transition/expire-provider-review-period',
  'transition/expire-customer-review-period',
];
const CLAIM = [
  'transition/dispute',
  'transition/operator-dispute',
  // Launch basics Build 5 (orders on the prepared process only)
  'transition/dispute-after-carrier-delivered',
  'transition/operator-dispute-after-carrier-delivered',
];

// Sealed item protection (ext/sealed-protection): the return steps of a claim. The payout waits
// until the return check ends.
const RETURN_STEPS = [
  'transition/operator-approve-return',
  'transition/add-return-label',
  'transition/operator-add-return-label',
  'transition/expire-return-label',
  'transition/mark-return-shipped',
  'transition/operator-mark-return-delivered',
  'transition/mark-return-received',
  'transition/expire-return-delivery',
  'transition/decline-return',
];

const lastOf = (transitions, names) =>
  [...(transitions || [])].reverse().find(t => names.includes(t?.transition)) || null;

/**
 * Where a sale is with its payout.
 *
 * @param {Object} params
 * @param {string?} params.lastTransition the order's last step
 * @param {Array<Object>?} params.transitions the order's steps, { transition, createdAt }
 * @param {Date} params.now
 * @param {string?} params.timeZone the seller's time zone, for the days
 * @param {Object?} params.settings configCapeSwapPayouts.js
 * @returns {Object} { status } with:
 *   'none': nothing to show (not paid yet, canceled, or a step this doesn't know),
 *   'notShipped': { sentAbout } if shipped today,
 *   'shipped': { sentAbout } at the latest, sooner if the buyer marks it received,
 *   'sent': { sentOn },
 *   'claim': the buyer reported a problem; paid only if the claim goes the seller's way
 */
const payoutDateOf = params => {
  const { lastTransition, transitions, now, timeZone, settings = payouts } = params || {};
  const { autoReceivedDays } = settings;
  const dayOf = time => wallClock(new Date(time), timeZone).day;
  const today = dayOf(now);

  if (NOT_SHIPPED.includes(lastTransition)) {
    return { status: 'notShipped', sentAbout: addCalendarDays(today, autoReceivedDays) };
  }
  if (SHIPPED.includes(lastTransition)) {
    const shipped = lastOf(transitions, SHIPPED);
    const shippedOn = shipped?.createdAt ? dayOf(shipped.createdAt) : today;
    return { status: 'shipped', sentAbout: addCalendarDays(shippedOn, autoReceivedDays) };
  }
  if (AFTER_RECEIVED.includes(lastTransition)) {
    const received = lastOf(transitions, RECEIVED);
    if (!received?.createdAt) {
      return { status: 'none' };
    }
    return { status: 'sent', sentOn: dayOf(received.createdAt) };
  }
  if (CLAIM.includes(lastTransition) || RETURN_STEPS.includes(lastTransition)) {
    return { status: 'claim' };
  }
  return { status: 'none' };
};

module.exports = { payoutDateOf, SHIPPED, RECEIVED, CLAIM };
