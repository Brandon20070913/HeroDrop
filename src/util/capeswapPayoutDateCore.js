/**
 * CapeSwap payout date (fix #29 of the "50 fixes" job): when a seller can expect the money from
 * a sale, worked out from the current rules (config/configCapeSwapPayouts.js):
 *
 * - The payout is sent when the order is received: the buyer marks it received, or the order
 *   process does it 14 days after the seller marked it shipped.
 * - Then it takes about 2 business days to reach the bank (weekends and US holidays skipped).
 *
 * Only a guide for the seller: nothing here moves money.
 *
 * (This file ends with "module.exports" on purpose: the server can read it too.)
 */
const payouts = require('../config/configCapeSwapPayouts');
const { addBusinessDays, addCalendarDays, wallClock } = require('./capeswapFirstsCore');

const NOT_SHIPPED = ['transition/confirm-payment'];
const SHIPPED = ['transition/mark-delivered', 'transition/operator-mark-delivered'];
const RECEIVED = [
  'transition/mark-received-from-purchased',
  'transition/mark-received',
  'transition/auto-mark-received',
  'transition/mark-received-from-disputed',
  // Launch basics Build 5 (orders on the prepared process only)
  'transition/mark-received-after-carrier-delivered',
  'transition/auto-mark-received-after-carrier-delivered',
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
 *   'notShipped': { paidAbout } if shipped today,
 *   'shipped': { paidAbout } at the latest, sooner if the buyer marks it received,
 *   'sent': { sentOn, paidAbout, today },
 *   'claim': the buyer reported a problem; paid only if the claim goes the seller's way
 */
const payoutDateOf = params => {
  const { lastTransition, transitions, now, timeZone, settings = payouts } = params || {};
  const { autoReceivedDays, bankBusinessDays } = settings;
  const dayOf = time => wallClock(new Date(time), timeZone).day;
  const today = dayOf(now);

  if (NOT_SHIPPED.includes(lastTransition)) {
    const sentOn = addCalendarDays(today, autoReceivedDays);
    return { status: 'notShipped', paidAbout: addBusinessDays(sentOn, bankBusinessDays) };
  }
  if (SHIPPED.includes(lastTransition)) {
    const shipped = lastOf(transitions, SHIPPED);
    const shippedOn = shipped?.createdAt ? dayOf(shipped.createdAt) : today;
    const sentOn = addCalendarDays(shippedOn, autoReceivedDays);
    return { status: 'shipped', paidAbout: addBusinessDays(sentOn, bankBusinessDays) };
  }
  if (AFTER_RECEIVED.includes(lastTransition)) {
    const received = lastOf(transitions, RECEIVED);
    if (!received?.createdAt) {
      return { status: 'none' };
    }
    const sentOn = dayOf(received.createdAt);
    return {
      status: 'sent',
      sentOn,
      paidAbout: addBusinessDays(sentOn, bankBusinessDays),
      today,
    };
  }
  if (CLAIM.includes(lastTransition)) {
    return { status: 'claim' };
  }
  return { status: 'none' };
};

module.exports = { payoutDateOf, SHIPPED, RECEIVED, CLAIM };
