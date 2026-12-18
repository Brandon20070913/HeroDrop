/**
 * CapeSwap seller reliability: an order's ship-by date.
 *
 * - The seller ships within 3 business days of the order being paid (configFirsts.js,
 *   shipBusinessDays). Business days skip weekends and US federal holidays, the same as the
 *   ship-by dates buyers see at checkout (capeswapFirstsCore.js addBusinessDays).
 * - The day of the payment is the day in New York (configSellerReliability.js, timeZone).
 * - When the buyer asked the seller to ship after a day (Pick Your Arrival), the 3 business
 *   days start from that day instead, as the order page already says.
 * - The ship-by day ends at midnight in New York.
 * - Seller reliability, Build 2: the seller can add 1 business day once ("Need one more day?").
 *
 * Shared by the server and the website, so it is a plain CommonJS file.
 */
const configFirsts = require('../config/configFirsts');
const configSellerReliability = require('../config/configSellerReliability');
const { addBusinessDays, addCalendarDays, isCalendarDay } = require('./capeswapFirstsCore');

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
const SHIPPED_TRANSITIONS = ['transition/mark-delivered', 'transition/operator-mark-delivered'];

const defaultTimeZone = () => configSellerReliability.lateShipping?.timeZone || 'America/New_York';

const attributesOf = tx => tx?.attributes || tx || {};

const timeOf = value => {
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
};

/**
 * When the order first took one of these steps, in milliseconds, or null.
 *
 * @param {Object} tx an order with attributes.transitions
 * @param {Array<string>} names
 * @returns {number|null}
 */
const firstStepAt = (tx, names) => {
  const steps = attributesOf(tx).transitions;
  const times = (Array.isArray(steps) ? steps : [])
    .filter(s => names.includes(s?.transition))
    .map(s => timeOf(s.createdAt))
    .filter(t => t != null);
  return times.length > 0 ? Math.min(...times) : null;
};

const paidAtOf = tx => firstStepAt(tx, PAID_TRANSITIONS);
const shippedAtOf = tx => firstStepAt(tx, SHIPPED_TRANSITIONS);

const partsFormats = {};
const partsOf = (ms, timeZone) => {
  if (!partsFormats[timeZone]) {
    partsFormats[timeZone] = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }
  return partsFormats[timeZone]
    .formatToParts(new Date(ms))
    .reduce((acc, p) => ({ ...acc, [p.type]: Number(p.value) }), {});
};

/**
 * The calendar day a moment falls on in a time zone.
 *
 * @param {number} ms
 * @param {string?} timeZone
 * @returns {string} "YYYY-MM-DD"
 */
const dayIn = (ms, timeZone = defaultTimeZone()) => {
  const p = partsOf(ms, timeZone);
  const pad = n => `${n}`.padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
};

// How far the wall clock of the time zone is from UTC at that moment, in milliseconds
const offsetAt = (ms, timeZone) => {
  const p = partsOf(ms, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - (ms - (ms % 1000));
};

/**
 * The moment a calendar day starts (midnight) in a time zone.
 *
 * @param {string} day "YYYY-MM-DD"
 * @param {string?} timeZone
 * @returns {number} milliseconds
 */
const dayStartMs = (day, timeZone = defaultTimeZone()) => {
  const [y, m, d] = day.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const first = guess - offsetAt(guess, timeZone);
  // Once more, in case the clocks changed between the guess and the answer
  return guess - offsetAt(first, timeZone);
};

/**
 * The day the order must be marked shipped by, or null for an order that was never paid.
 *
 * @param {Object} tx an order with attributes.transitions and attributes.protectedData
 * @param {Object?} options
 * @param {string?} options.timeZone
 * @param {number?} options.businessDays
 * @returns {string|null} "YYYY-MM-DD"
 */
const baseShipByDayOf = (tx, options = {}) => {
  const { timeZone = defaultTimeZone(), businessDays = configFirsts.shipBusinessDays } = options;
  const paidAt = paidAtOf(tx);
  if (paidAt == null) {
    return null;
  }
  const paidDay = dayIn(paidAt, timeZone);
  const shipAfter = attributesOf(tx).protectedData?.shipAfter;
  const start = isCalendarDay(shipAfter) && shipAfter > paidDay ? shipAfter : paidDay;
  return addBusinessDays(start, businessDays);
};

// Seller reliability, Build 2 ("Need one more day?"): what the order's metadata says
const EXTRA_KEY = 'capeswapShipBy';
const MAX_EXTRA_DAYS = 1;

/**
 * The business days the seller added with "Need one more day?" (0 or 1).
 *
 * @param {Object?} metadata the order's metadata
 * @returns {number}
 */
const extraDaysOf = metadata => {
  const n = Number(metadata?.[EXTRA_KEY]?.extraDays);
  return Number.isInteger(n) && n > 0 ? Math.min(n, MAX_EXTRA_DAYS) : 0;
};

/**
 * The ship-by day of an order, with the business day the seller added, if any.
 *
 * @param {Object} tx
 * @param {Object?} options as baseShipByDayOf
 * @returns {string|null} "YYYY-MM-DD"
 */
const shipByDayOf = (tx, options = {}) => {
  const base = baseShipByDayOf(tx, options);
  const extra = extraDaysOf(attributesOf(tx).metadata);
  return base && extra > 0 ? addBusinessDays(base, extra) : base;
};

/**
 * The moment the ship-by day is over: midnight at its end, in the time zone.
 *
 * @param {string} shipByDay "YYYY-MM-DD"
 * @param {string?} timeZone
 * @returns {number} milliseconds
 */
const deadlineMsOf = (shipByDay, timeZone = defaultTimeZone()) =>
  dayStartMs(addCalendarDays(shipByDay, 1), timeZone);

module.exports = {
  PAID_TRANSITIONS,
  SHIPPED_TRANSITIONS,
  firstStepAt,
  paidAtOf,
  shippedAtOf,
  dayIn,
  dayStartMs,
  EXTRA_KEY,
  MAX_EXTRA_DAYS,
  extraDaysOf,
  baseShipByDayOf,
  shipByDayOf,
  deadlineMsOf,
};
