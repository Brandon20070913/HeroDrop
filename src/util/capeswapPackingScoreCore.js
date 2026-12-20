/**
 * CapeSwap Packing Score (15): the rules, shared by the order page and the server.
 *
 * - The buyer of a shipped order is asked "How was the packing?" once the order is marked
 *   received, or 2 days after it was marked delivered. 1 to 5 boxes, and optional chips.
 * - The answer can be changed for 7 days after it was first given.
 * - The order keeps it in metadata.packing { score, chips, ratedAt, changedAt }; the seller
 *   keeps the average in their profile metadata.packingScore { avg, count }.
 * - The seller's line shows from 3 ratings: "Packs like a pro · 4.9" at 4.5 or more, otherwise
 *   "Packing 4.1 (12 ratings)".
 *
 * A plain "module.exports" file with no imports, so the server can use it too.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const PACKING_CHIPS = ['double-boxed', 'plenty-of-padding', 'box-crushed'];
const OPENS_DAYS_AFTER_DELIVERY = 2;
const CHANGE_DAYS = 7;
const MIN_RATINGS_SHOWN = 3;
const PRO_AVERAGE = 4.5;

// The order is in the buyer's hands
const RECEIVED_TRANSITIONS = [
  'transition/mark-received-from-purchased',
  'transition/mark-received',
  'transition/auto-mark-received',
  'transition/mark-received-from-disputed',
  // Launch basics Build 5: the carrier's tracking showed it delivered, and what can follow
  'transition/operator-mark-carrier-delivered',
  'transition/mark-received-after-carrier-delivered',
  'transition/auto-mark-received-after-carrier-delivered',
  // Sealed item protection (ext/sealed-protection): the claim closed for the seller (the return
  // was not sent in time, or CapeSwap denied it after the return)
  'transition/expire-return-shipping',
  'transition/operator-deny-after-return',
  'transition/auto-complete',
  'transition/review-1-by-provider',
  'transition/review-2-by-provider',
  'transition/review-1-by-customer',
  'transition/review-2-by-customer',
  'transition/expire-review-period',
  'transition/expire-provider-review-period',
  'transition/expire-customer-review-period',
];
// The seller (or the team) marked it delivered; the buyer hasn't said yet
const DELIVERED_TRANSITIONS = ['transition/mark-delivered', 'transition/operator-mark-delivered'];

const timeOf = value => {
  const t =
    value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(t) ? t : null;
};

/**
 * A rating as saved on an order, or null.
 *
 * @param {*} value the order's metadata.packing
 * @returns {{ score: number, chips: Array<string>, ratedAt: string, changedAt: string }|null}
 */
const savedPackingOf = value => {
  const { score, chips, ratedAt, changedAt } = value || {};
  if (!Number.isInteger(score) || score < 1 || score > 5 || timeOf(ratedAt) == null) {
    return null;
  }
  return {
    score,
    chips: Array.isArray(chips) ? chips.filter(c => PACKING_CHIPS.includes(c)) : [],
    ratedAt,
    changedAt: timeOf(changedAt) != null ? changedAt : ratedAt,
  };
};

/**
 * The chips the buyer sent, cleaned (known ones, each once, in the usual order), or null when
 * something unknown was sent.
 *
 * @param {*} chips
 * @returns {Array<string>|null}
 */
const cleanChips = chips => {
  if (chips == null) {
    return [];
  }
  if (!Array.isArray(chips) || !chips.every(c => PACKING_CHIPS.includes(c))) {
    return null;
  }
  return PACKING_CHIPS.filter(c => chips.includes(c));
};

/**
 * When the question opens, in milliseconds, or null while the order isn't delivered.
 *
 * @param {Array<Object>} transitions the order's transitions [{ transition, createdAt }]
 * @returns {number|null}
 */
const packingOpensAt = transitions => {
  const list = Array.isArray(transitions) ? transitions : [];
  const received = list.find(t => RECEIVED_TRANSITIONS.includes(t?.transition));
  if (received && timeOf(received.createdAt) != null) {
    return timeOf(received.createdAt);
  }
  const delivered = list.find(t => DELIVERED_TRANSITIONS.includes(t?.transition));
  if (delivered && timeOf(delivered.createdAt) != null) {
    return timeOf(delivered.createdAt) + OPENS_DAYS_AFTER_DELIVERY * DAY_MS;
  }
  return null;
};

/**
 * Where the question stands for the buyer.
 *
 * - 'none': not asked (not shipped, not delivered yet, cancelled, or a claim is open)
 * - 'open': the buyer can answer, or change their answer (until changeUntil)
 * - 'locked': answered more than 7 days ago; shown, not changeable
 *
 * @param {Object} params
 * @param {string} params.lastTransition
 * @param {Array<Object>} params.transitions
 * @param {string} params.deliveryMethod
 * @param {*} params.saved the order's metadata.packing
 * @param {number|Date} params.now
 * @returns {{ status: string, saved: Object|null, changeUntil: string|null }}
 */
const packingStateOf = ({ lastTransition, transitions, deliveryMethod, saved, now }) => {
  const rating = savedPackingOf(saved);
  const none = { status: 'none', saved: null, changeUntil: null };
  const inHands =
    RECEIVED_TRANSITIONS.includes(lastTransition) || DELIVERED_TRANSITIONS.includes(lastTransition);
  if (deliveryMethod !== 'shipping' || !inHands) {
    return none;
  }
  const nowMs = timeOf(now);
  const opensAt = packingOpensAt(transitions);
  if (opensAt == null || nowMs == null || nowMs < opensAt) {
    return none;
  }
  if (!rating) {
    return { status: 'open', saved: null, changeUntil: null };
  }
  const until = timeOf(rating.ratedAt) + CHANGE_DAYS * DAY_MS;
  return {
    status: nowMs <= until ? 'open' : 'locked',
    saved: rating,
    changeUntil: new Date(until).toISOString(),
  };
};

/**
 * A seller's average from their orders' ratings.
 *
 * @param {Array<*>} ratings each order's metadata.packing
 * @returns {{ avg: number, count: number }|null} avg to 2 decimals; null without ratings
 */
const packingAverageOf = ratings => {
  const scores = (ratings || [])
    .map(savedPackingOf)
    .filter(Boolean)
    .map(r => r.score);
  if (scores.length === 0) {
    return null;
  }
  const total = scores.reduce((sum, s) => sum + s, 0);
  return { avg: Math.round((total / scores.length) * 100) / 100, count: scores.length };
};

/**
 * The seller's line, or null before 3 ratings.
 *
 * @param {*} value the seller's profile metadata.packingScore
 * @returns {{ pro: boolean, average: string, count: number }|null} average: "4.9", rounded down
 */
const packingBadgeOf = value => {
  const { avg, count } = value || {};
  if (!Number.isFinite(avg) || avg < 1 || avg > 5 || !Number.isInteger(count)) {
    return null;
  }
  if (count < MIN_RATINGS_SHOWN) {
    return null;
  }
  // Rounded down, so the number shown and the 4.5 rule always agree (4.49 shows as 4.4)
  const shown = Math.floor(avg * 10 + 1e-9) / 10;
  return { pro: avg >= PRO_AVERAGE, average: shown.toFixed(1), count };
};

module.exports = {
  PACKING_CHIPS,
  CHANGE_DAYS,
  MIN_RATINGS_SHOWN,
  PRO_AVERAGE,
  savedPackingOf,
  cleanChips,
  packingOpensAt,
  packingStateOf,
  packingAverageOf,
  packingBadgeOf,
};
