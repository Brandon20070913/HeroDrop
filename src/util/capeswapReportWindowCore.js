/**
 * CapeSwap report window (fix #19 of the "50 fixes" job): how long the buyer has left to report
 * a problem with an order, under the CapeSwap Guarantee's rule (configCapeSwapGuarantee.js,
 * reportDays: 3 days from delivery). Shared by the site and its server.
 *
 * The site doesn't know when a parcel arrives: in the order steps, "delivered" means the seller
 * marked it shipped. So the buyer taps "It arrived" the day it comes. That moment is saved once
 * in the order's metadata (capeswapArrivedAt) and can't be moved, and the countdown runs from
 * it. Nothing here changes the rule or the order steps: "Dispute order" works as before.
 *
 * (This file ends with "module.exports" on purpose: the server reads it too.)
 */
const guarantee = require('../config/configCapeSwapGuarantee');

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const ARRIVED_KEY = 'capeswapArrivedAt';

// The order is on its way: the seller marked it shipped, and the buyer can still report
const ON_ITS_WAY = ['transition/mark-delivered', 'transition/operator-mark-delivered'];

const timeOf = iso => {
  const time = typeof iso === 'string' ? Date.parse(iso) : NaN;
  return Number.isFinite(time) ? time : null;
};

/**
 * Where the buyer is with the report window.
 *
 * @param {Object} params
 * @param {string?} params.lastTransition the order's last step
 * @param {string?} params.deliveryMethod 'shipping', 'pickup' or 'none'
 * @param {Object?} params.metadata the order's metadata
 * @param {number} params.now the time now in milliseconds
 * @param {number?} params.reportDays the rule (configCapeSwapGuarantee.js)
 * @returns {Object} { status: 'none' } (nothing to show), { status: 'waiting' } (on its way,
 *   not marked arrived), { status: 'open', arrivedAt, endsAt, msLeft } or
 *   { status: 'ended', arrivedAt, endsAt }
 */
const reportWindowOf = params => {
  const { lastTransition, deliveryMethod, metadata, now, reportDays = guarantee.reportDays } =
    params || {};
  if (deliveryMethod !== 'shipping' || !ON_ITS_WAY.includes(lastTransition)) {
    return { status: 'none' };
  }
  const arrivedAt = timeOf(metadata?.[ARRIVED_KEY]);
  if (arrivedAt === null) {
    return { status: 'waiting' };
  }
  const endsAt = arrivedAt + reportDays * DAY_MS;
  const msLeft = endsAt - now;
  return msLeft > 0
    ? { status: 'open', arrivedAt, endsAt, msLeft }
    : { status: 'ended', arrivedAt, endsAt };
};

/**
 * The time left in days and hours, counting a started hour as a whole one (so right after "It
 * arrived" it says 3 days, not 2 days 23 hours).
 *
 * @param {number} msLeft
 * @returns {{ days: number, hours: number }}
 */
const timeLeftOf = msLeft => {
  const totalHours = Math.ceil(Math.max(0, msLeft) / HOUR_MS);
  return { days: Math.floor(totalHours / 24), hours: totalHours % 24 };
};

module.exports = { reportWindowOf, timeLeftOf, ARRIVED_KEY, ON_ITS_WAY };
