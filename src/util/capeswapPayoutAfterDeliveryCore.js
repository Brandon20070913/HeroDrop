/**
 * CapeSwap launch basics, Build 5 (MONEY RULE): the payout and the buyer's time to report a
 * problem, counted from the day the carrier's tracking shows the order delivered.
 *
 * The rules (config/configPayoutAfterDelivery.js):
 * - the seller types the tracking number when they mark the order shipped; it is saved in the
 *   order's metadata (capeswapTracking), which only CapeSwap's server can write;
 * - when the carrier says "delivered", the server moves the order to the "carrier delivered"
 *   step (ext/launch-basics/default-purchase/process.edn);
 * - the buyer then has 3 days to report a problem, and the payout is sent at the end of them
 *   (sooner if the buyer marks the order received);
 * - if tracking never shows "delivered", today's timer stays: the payout is sent 14 days after
 *   the seller marked it shipped.
 *
 * Only orders on the new process version follow these rules (isNewFlowOrder); older orders keep
 * today's rules and texts. Nothing here moves money: the dates are a guide for the people.
 *
 * (This file ends with "module.exports" on purpose: the server reads it too.)
 */
const configAfterDelivery = require('../config/configPayoutAfterDelivery');
const configPayouts = require('../config/configCapeSwapPayouts');
const configShipping = require('../config/configCapeSwapShipping');
const { addBusinessDays, addCalendarDays, wallClock } = require('./capeswapFirstsCore');

const DAY_MS = 24 * 60 * 60 * 1000;
const PURCHASE_PROCESS = 'default-purchase';

// The new steps (the prepared process.edn)
const TRANSITIONS = {
  MARK_CARRIER_DELIVERED: 'transition/operator-mark-carrier-delivered',
  MARK_RECEIVED: 'transition/mark-received-after-carrier-delivered',
  AUTO_MARK_RECEIVED: 'transition/auto-mark-received-after-carrier-delivered',
  DISPUTE: 'transition/dispute-after-carrier-delivered',
  OPERATOR_DISPUTE: 'transition/operator-dispute-after-carrier-delivered',
};
const CARRIER_DELIVERED_STATE = 'carrier-delivered';

// (CapeSwap offers, Build 6: the payment of an accepted offer is a paid step too; Build 6B:
// so is the same payment made with the buyer's saved card)
// (Klarna at checkout, CHECKOUT_KLARNA: a Klarna payment is a paid step too, whether the
// buyer came back from Klarna or CapeSwap's server finished the order)
const PAID = [
  'transition/confirm-payment',
  'transition/confirm-offer-payment',
  'transition/autopay-offer',
  'transition/confirm-klarna-payment',
  'transition/operator-confirm-klarna-payment',
];
// The seller (or CapeSwap) marked it shipped: the order is on its way
const SHIPPED = ['transition/mark-delivered', 'transition/operator-mark-delivered'];

// On the order (metadata): { carrier, number, savedAt }
const TRACKING_KEY = 'capeswapTracking';
// Shippo's pretend carrier and numbers, accepted only while the server has a Shippo test key
const TEST_CARRIER = 'shippo';
const TEST_NUMBERS = [
  'SHIPPO_PRE_TRANSIT',
  'SHIPPO_TRANSIT',
  'SHIPPO_DELIVERED',
  'SHIPPO_RETURNED',
  'SHIPPO_FAILURE',
  'SHIPPO_UNKNOWN',
];
// The carriers on the "Mark as shipped" form ("other" can't be followed)
const OTHER_CARRIER = 'other';
const FORM_CARRIERS = [...Object.keys(configAfterDelivery.carriers), OTHER_CARRIER];

/**
 * The process version setting as a number, or null when it isn't a whole number above 0.
 *
 * @param {*} raw e.g. "3"
 * @returns {number|null}
 */
const fromVersionOf = raw => {
  const text = `${raw == null ? '' : raw}`.trim();
  if (!/^\d+$/.test(text)) {
    return null;
  }
  const version = Number(text);
  return version > 0 ? version : null;
};

/**
 * Does this order follow Build 5's rules? Only orders on the new process version do.
 *
 * @param {Object?} attributes the order's attributes (processName, processVersion)
 * @param {number?} fromVersion the first version with the "carrier delivered" step
 * @returns {boolean}
 */
const isNewFlowOrder = (attributes, fromVersion) => {
  const { processName, processVersion } = attributes || {};
  return (
    !!fromVersion &&
    processName === PURCHASE_PROCESS &&
    Number.isInteger(processVersion) &&
    processVersion >= fromVersion
  );
};

const cleanNumber = text => `${text == null ? '' : text}`.replace(/[\s-]/g, '').toUpperCase();

/**
 * Checks the tracking number from the "Mark as shipped" form.
 *
 * @param {Object} params
 * @param {string} params.carrier 'usps', 'ups', 'fedex', 'dhl' or 'other'
 * @param {string} params.number as typed
 * @param {boolean?} params.allowTest Shippo's pretend numbers are allowed (a test key only)
 * @returns {{ ok: true, carrier: string, number: string }|{ ok: false, reason: string }}
 *   reason: 'carrier' (none chosen) or 'number' (empty or not a tracking number)
 */
const checkTracking = ({ carrier, number, allowTest = false } = {}) => {
  const clean = cleanNumber(number);
  if (clean.startsWith('SHIPPO_')) {
    return allowTest && TEST_NUMBERS.includes(clean)
      ? { ok: true, carrier: TEST_CARRIER, number: clean }
      : { ok: false, reason: 'number' };
  }
  if (!FORM_CARRIERS.includes(carrier)) {
    return { ok: false, reason: 'carrier' };
  }
  if (!/^[A-Z0-9]{8,40}$/.test(clean)) {
    return { ok: false, reason: 'number' };
  }
  return { ok: true, carrier, number: clean };
};

/**
 * The tracking saved on an order, or null.
 *
 * @param {Object?} metadata the order's metadata
 * @returns {{ carrier: string, number: string, savedAt: string|null }|null}
 */
const trackingOf = metadata => {
  const saved = metadata?.[TRACKING_KEY];
  if (!saved || typeof saved !== 'object') {
    return null;
  }
  const { carrier, number, savedAt } = saved;
  const knownCarrier = carrier === TEST_CARRIER || FORM_CARRIERS.includes(carrier);
  if (!knownCarrier || typeof number !== 'string' || number === '') {
    return null;
  }
  return { carrier, number, savedAt: typeof savedAt === 'string' ? savedAt : null };
};

/**
 * Shippo's name for the carrier, or null when the carrier can't be followed ("other").
 */
const shippoCarrierOf = carrier =>
  carrier === TEST_CARRIER ? TEST_CARRIER : configAfterDelivery.carriers[carrier] || null;

/**
 * Can the server follow this tracking to "delivered"?
 */
const isFollowable = tracking => !!tracking && !!shippoCarrierOf(tracking.carrier);

const timeOf = value => {
  const time =
    value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : null;
};

const lastOf = (transitions, names) =>
  [...(transitions || [])].reverse().find(t => names.includes(t?.transition)) || null;

/**
 * When the carrier's tracking showed the order delivered (the step's time), or null.
 */
const carrierDeliveredAtOf = transitions =>
  timeOf(lastOf(transitions, [TRANSITIONS.MARK_CARRIER_DELIVERED])?.createdAt);

/**
 * Where a seller's sale on the new rules is with its payout. Only the steps before the payout
 * is sent: the caller uses today's payoutDateOf (capeswapPayoutDateCore.js) for "sent",
 * "claim" and the rest.
 *
 * @param {Object} params
 * @param {string?} params.lastTransition
 * @param {Array<Object>?} params.transitions { transition, createdAt }
 * @param {Object?} params.metadata the order's metadata (the tracking)
 * @param {Date} params.now
 * @param {string?} params.timeZone the seller's time zone, for the days
 * @returns {Object|null} null for the other steps, or { status } with:
 *   'notShipped': { sentAbout } if shipped today and it arrives in the usual time;
 *   'onItsWay': { sentAbout, fallbackSentAbout } (tracking the server can follow);
 *   'noTracking': { sentAbout } on the 14-day timer (no tracking it can follow);
 *   'delivered': { deliveredOn, sentOn }
 *   Days are "YYYY-MM-DD": the day the payout is sent. The site doesn't promise the day it
 *   reaches the bank (user friction Q7).
 */
const payoutAfterDeliveryOf = params => {
  const { lastTransition, transitions, metadata, now, timeZone } = params || {};
  const { afterDeliveryDays } = configAfterDelivery;
  const { autoReceivedDays } = configPayouts;
  const transitDays = configShipping.domesticTransitDays.max;
  const dayOf = time => wallClock(new Date(time), timeZone).day;
  const today = dayOf(now);
  const sentAfterDelivery = deliveredOn => addCalendarDays(deliveredOn, afterDeliveryDays);

  if (PAID.includes(lastTransition)) {
    return {
      status: 'notShipped',
      sentAbout: sentAfterDelivery(addBusinessDays(today, transitDays)),
    };
  }
  if (SHIPPED.includes(lastTransition)) {
    const shippedAt = timeOf(lastOf(transitions, SHIPPED)?.createdAt);
    const shippedOn = shippedAt === null ? today : dayOf(shippedAt);
    const fallbackSentAbout = addCalendarDays(shippedOn, autoReceivedDays);
    if (!isFollowable(trackingOf(metadata))) {
      return { status: 'noTracking', sentAbout: fallbackSentAbout };
    }
    // Delivered in the usual time, or today at the earliest
    const expected = addBusinessDays(shippedOn, transitDays);
    const deliveredOn = expected > today ? expected : today;
    return {
      status: 'onItsWay',
      sentAbout: sentAfterDelivery(deliveredOn),
      fallbackSentAbout,
    };
  }
  if (lastTransition === TRANSITIONS.MARK_CARRIER_DELIVERED) {
    const deliveredAt = carrierDeliveredAtOf(transitions) ?? now.getTime();
    // The process sends the payout exactly 3 days after this step
    const sentOn = dayOf(deliveredAt + afterDeliveryDays * DAY_MS);
    return {
      status: 'delivered',
      deliveredOn: dayOf(deliveredAt),
      sentOn,
    };
  }
  return null;
};

/**
 * Where the buyer of a shipped order on the new rules is with reporting a problem.
 *
 * @param {Object} params
 * @param {string?} params.lastTransition
 * @param {Array<Object>?} params.transitions
 * @param {Object?} params.metadata the order's metadata (the tracking)
 * @param {string?} params.deliveryMethod 'shipping', 'pickup' or 'none'
 * @param {number} params.now milliseconds
 * @returns {Object} { status } with:
 *   'none': nothing to show;
 *   'onItsWay': on its way, with tracking the server can follow;
 *   'noTracking': on its way without it (the caller shows today's "It arrived" card);
 *   'open': { deliveredAt, endsAt, msLeft };
 *   'ended': { deliveredAt, endsAt } (the order moves on within minutes)
 */
const reportByOf = params => {
  const { lastTransition, transitions, metadata, deliveryMethod, now } = params || {};
  if (deliveryMethod !== 'shipping') {
    return { status: 'none' };
  }
  if (SHIPPED.includes(lastTransition)) {
    return { status: isFollowable(trackingOf(metadata)) ? 'onItsWay' : 'noTracking' };
  }
  if (lastTransition !== TRANSITIONS.MARK_CARRIER_DELIVERED) {
    return { status: 'none' };
  }
  const deliveredAt = carrierDeliveredAtOf(transitions);
  if (deliveredAt === null) {
    return { status: 'none' };
  }
  const endsAt = deliveredAt + configAfterDelivery.afterDeliveryDays * DAY_MS;
  const msLeft = endsAt - now;
  return msLeft > 0
    ? { status: 'open', deliveredAt, endsAt, msLeft }
    : { status: 'ended', deliveredAt, endsAt };
};

module.exports = {
  TRANSITIONS,
  CARRIER_DELIVERED_STATE,
  SHIPPED,
  TRACKING_KEY,
  TEST_CARRIER,
  OTHER_CARRIER,
  FORM_CARRIERS,
  fromVersionOf,
  isNewFlowOrder,
  checkTracking,
  trackingOf,
  shippoCarrierOf,
  isFollowable,
  carrierDeliveredAtOf,
  payoutAfterDeliveryOf,
  reportByOf,
};
