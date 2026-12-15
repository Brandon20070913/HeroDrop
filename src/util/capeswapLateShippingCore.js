/**
 * CapeSwap seller reliability, Build 1: late orders and the seller pause. The rules only, no
 * Sharetribe calls, so they can be tested. Shared by the server (the seller numbers job) and the
 * website (which only reads the saved count).
 *
 * An order is LATE when:
 * - it was paid on or after the day the count started (RELIABILITY_LATE_COUNT_FROM), it is a
 *   shipped order (not local pickup), and
 * - it was not marked shipped by the end of its ship-by day (capeswapShipByCore.js), or
 * - it was marked shipped in time, but without a tracking number, on an order where the "Mark
 *   as shipped" window asks for one (launch basics Build 5): an order with no tracking number
 *   counts as not shipped, or
 * - it was cancelled because the seller didn't ship it: still not shipped when the ship-by day
 *   ended (the order process cancels it 14 days after payment), or
 * - the owner marked on /admin that it was cancelled because the seller asked to cancel it.
 *
 * An order cancelled before its ship-by day ended is not late, unless the owner marked it. The
 * owner can also remove one late mark by hand (a mistake or a real emergency): it then never
 * counts.
 *
 * What is saved on each late order (its metadata, which only the server can write):
 *   capeswapLate: { countedAt, removed: { at }, sellerCancel: { at } }
 * What is saved on the seller (their metadata):
 *   sellerTrust.late90          the count shown as "late in 90 days"
 *   sellingPause: { level: 'paused' | 'ended', since, until }
 */
const configSellerReliability = require('../config/configSellerReliability');
const configFirsts = require('../config/configFirsts');
const shipBy = require('./capeswapShipByCore');
const { isNewFlowOrder, trackingOf } = require('./capeswapPayoutAfterDeliveryCore');

const DAY_MS = 24 * 60 * 60 * 1000;
const LATE_KEY = 'capeswapLate';
const PAUSE_KEY = 'sellingPause';
const LISTING_PAUSE_KEY = 'sellingPause';
const CANCEL_TRANSITIONS = ['transition/cancel', 'transition/auto-cancel'];
const LEVEL_PAUSED = 'paused';
const LEVEL_ENDED = 'ended';

const rules = () => configSellerReliability.lateShipping || {};

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;
const attributesOf = tx => tx?.attributes || tx || {};
const timeOf = value => {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
};

/**
 * What the owner and the job saved on an order, always in the same shape.
 *
 * @param {Object?} metadata the order's metadata
 * @returns {{ countedAt: string|null, removedAt: string|null, sellerCancelAt: string|null }}
 */
const lateNoteOf = metadata => {
  const raw = metadata?.[LATE_KEY];
  const note = raw && typeof raw === 'object' ? raw : {};
  const textOrNull = v => (typeof v === 'string' && timeOf(v) != null ? v : null);
  return {
    countedAt: textOrNull(note.countedAt),
    removedAt: textOrNull(note.removed?.at),
    sellerCancelAt: textOrNull(note.sellerCancel?.at),
  };
};

/**
 * Is this order late, and why?
 *
 * @param {Object} tx the order (attributes: transitions, protectedData, metadata, processName,
 *   processVersion)
 * @param {Object} options
 * @param {number} options.now milliseconds
 * @param {string?} options.countFrom "YYYY-MM-DD": orders paid before it never count
 * @param {number?} options.trackingFromVersion the first order process version whose "Mark as
 *   shipped" window asks for a tracking number (null: none does)
 * @returns {Object|null} null when it isn't late (yet); else { id, shipByDay, deadline, lateAt,
 *   reason, removed, countedAt } where reason is 'not-shipped' | 'shipped-late' | 'no-tracking'
 *   | 'cancelled' | 'seller-cancel'
 */
const lateOrderOf = (tx, options) => {
  const { now, countFrom, trackingFromVersion = null } = options || {};
  const a = attributesOf(tx);
  const deliveryMethod = a.protectedData?.deliveryMethod;
  if (!countFrom || (deliveryMethod && deliveryMethod !== 'shipping')) {
    return null;
  }
  const timeZone = rules().timeZone;
  const paidAt = shipBy.paidAtOf(tx);
  if (paidAt == null || shipBy.dayIn(paidAt, timeZone) < countFrom) {
    return null;
  }
  const shipByDay = shipBy.shipByDayOf(tx, {
    timeZone,
    businessDays: configFirsts.shipBusinessDays,
  });
  const deadline = shipBy.deadlineMsOf(shipByDay, timeZone);
  const note = lateNoteOf(a.metadata);
  const base = {
    id: idOf(tx?.id),
    shipByDay,
    deadline,
    removed: !!note.removedAt,
    countedAt: note.countedAt,
  };

  const cancelAt = shipBy.firstStepAt(tx, CANCEL_TRANSITIONS);
  if (cancelAt != null && note.sellerCancelAt) {
    return { ...base, lateAt: Math.min(cancelAt, deadline), reason: 'seller-cancel' };
  }

  const shippedAt = shipBy.shippedAtOf(tx);
  const needsTracking = isNewFlowOrder(a, trackingFromVersion);
  const hasTracking = !!trackingOf(a.metadata);
  if (shippedAt != null && shippedAt < deadline && (!needsTracking || hasTracking)) {
    return null;
  }
  if (cancelAt != null && cancelAt < deadline) {
    // Cancelled before the ship-by day ended, and the owner didn't mark it the seller's
    return null;
  }
  if (now < deadline) {
    return null;
  }
  const reason =
    shippedAt == null
      ? cancelAt != null
        ? 'cancelled'
        : 'not-shipped'
      : shippedAt >= deadline
      ? 'shipped-late'
      : 'no-tracking';
  return { ...base, lateAt: deadline, reason };
};

/**
 * A seller's late orders.
 *
 * @param {Array<Object>} txs every order the seller sold
 * @param {Object} options as lateOrderOf
 * @returns {{ orders: Array<Object>, counted: Array<Object>, late90: number }} orders: every
 *   late order, newest first, also the removed ones; counted: the ones in the count (not
 *   removed, late within the last windowDays)
 */
const lateShippingOf = (txs, options) => {
  const { now } = options;
  const since = now - (rules().windowDays || 90) * DAY_MS;
  const orders = (Array.isArray(txs) ? txs : [])
    .map(tx => lateOrderOf(tx, options))
    .filter(Boolean)
    .sort((a, b) => b.lateAt - a.lateAt);
  const counted = orders.filter(o => !o.removed && o.lateAt >= since && o.lateAt <= now);
  return { orders, counted, late90: counted.length };
};

/**
 * The seller's pause as saved, always in the same shape, or null when there is none.
 *
 * @param {Object?} metadata the seller's metadata
 * @returns {{ level: 'paused'|'ended', since: string, until: string|null }|null}
 */
const pauseOf = metadata => {
  const raw = metadata?.[PAUSE_KEY];
  if (!raw || typeof raw !== 'object' || ![LEVEL_PAUSED, LEVEL_ENDED].includes(raw.level)) {
    return null;
  }
  const since = typeof raw.since === 'string' ? raw.since : null;
  const until = raw.level === LEVEL_PAUSED && timeOf(raw.until) != null ? raw.until : null;
  return { level: raw.level, since, until };
};

/**
 * Is the seller paused right now (their listings must stay closed)?
 *
 * @param {Object?} metadata the seller's metadata
 * @param {number} now
 * @returns {boolean}
 */
const isPausedNow = (metadata, now) => {
  const pause = pauseOf(metadata);
  if (!pause) {
    return false;
  }
  return pause.level === LEVEL_ENDED || (pause.until != null && timeOf(pause.until) > now);
};

/**
 * What the job does about the seller's pause after counting.
 *
 * A pause starts only when an order was counted late just now, so a pause that ended doesn't
 * start again from the same late orders. A new late order while paused doesn't make the pause
 * longer; at endAt the listings stay closed until the owner lifts the pause.
 *
 * @param {Object} params
 * @param {Object?} params.pause from pauseOf
 * @param {number} params.late90
 * @param {number} params.newlyCounted orders counted late in this run
 * @param {number} params.now
 * @returns {{ action: 'none'|'pause'|'end'|'reopen', until?: string }}
 */
const nextPauseStep = ({ pause, late90, newlyCounted, now }) => {
  const { pauseAt = 3, pauseDays = 30, endAt = 5 } = rules();
  if (pause?.level === LEVEL_ENDED) {
    return { action: 'none' };
  }
  if (newlyCounted > 0 && late90 >= endAt) {
    return { action: 'end' };
  }
  const pausedNow = pause?.level === LEVEL_PAUSED && timeOf(pause.until) > now;
  if (pausedNow) {
    return { action: 'none' };
  }
  if (newlyCounted > 0 && late90 >= pauseAt) {
    return { action: 'pause', until: new Date(now + pauseDays * DAY_MS).toISOString() };
  }
  if (pause?.level === LEVEL_PAUSED) {
    return { action: 'reopen' };
  }
  return { action: 'none' };
};

/**
 * Where the seller stands, for "1 of 3": the count, and the number of the next step. 'over'
 * once the count reached the last step.
 *
 * @param {number} late90
 * @returns {{ count: number, of: number, next: 'pause'|'end'|'over' }}
 */
const standingOf = late90 => {
  const { pauseAt = 3, endAt = 5 } = rules();
  if (late90 > endAt) {
    return { count: late90, of: endAt, next: 'over' };
  }
  return late90 >= pauseAt
    ? { count: late90, of: endAt, next: 'end' }
    : { count: late90, of: pauseAt, next: 'pause' };
};

/**
 * Is this listing closed by a pause (its metadata)?
 */
const closedByPause = listingMetadata => listingMetadata?.[LISTING_PAUSE_KEY]?.closed === true;

module.exports = {
  LATE_KEY,
  PAUSE_KEY,
  LISTING_PAUSE_KEY,
  LEVEL_PAUSED,
  LEVEL_ENDED,
  lateNoteOf,
  lateOrderOf,
  lateShippingOf,
  pauseOf,
  isPausedNow,
  nextPauseStep,
  standingOf,
  closedByPause,
};
