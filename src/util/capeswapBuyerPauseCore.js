/**
 * CapeSwap "the new 12 features", 10: the buyer pause (user friction Q2, report N13; the Terms,
 * 13.4). The rules only, no Sharetribe calls, so they can be tested. Shared by the server (the
 * check when an order starts, and the admin tools on /admin/review) and the website (the
 * checkout's message).
 *
 * A failed deal is an order CapeSwap cancels because the buyer was at fault, for example a
 * false claim. An admin marks such an order "buyer at fault" on /admin/review, and can take a
 * mistaken mark away. With the numbers in src/config/configNew12.js (buyerPause.rules):
 *   - pauseAt (3) or more marks: the buyer can't buy for pauseDays (30) days from their newest
 *     mark; then buying is back on by itself.
 *   - untilContactAt (5) or more marks: the buyer can't buy until an admin presses "Turn buying
 *     back on". That ends the pause for every mark made before it; the marks stay. A mark made
 *     after it pauses the buyer again.
 *
 * Where it is kept: on the order only, in its metadata. Only this site's server can write that
 * (with the Integration API; no step of the purchase process writes metadata), and only the
 * order's buyer and seller can read it, never other members. Nothing is kept on the member's
 * profile, whose metadata every member can read and whose private data the member can change.
 *
 *   order metadata.capeswapBuyerFault = { markedAt: ISO time, liftedAt: ISO time, ban: true }
 *     markedAt  the admin's "buyer at fault" mark (gone after Undo)
 *     liftedAt  "Turn buying back on" was pressed (kept on the buyer's newest marked order)
 *     ban       sealed item protection: the buyer sent back a different or damaged item (a
 *               swapped return). One such mark stops buying until an admin turns it back on,
 *               as the Returns page says ("A buyer who sends back a different or damaged item
 *               is banned"). It counts as a failed deal too.
 */
const configNew12 = require('../config/configNew12');
// Sealed item protection: the new return steps that refund the buyer
const { REFUND_STEPS: CLAIM_REFUND_STEPS } = require('./capeswapClaimsCore');

const FAULT_KEY = 'capeswapBuyerFault';
const DAY_MS = 24 * 60 * 60 * 1000;

const STATE_NONE = 'none';
const STATE_DAYS = 'days';
const STATE_UNTIL_CONTACT = 'until-contact';

// The steps that start a purchase: the buyer asks to pay (purchase, booking and download
// processes), and the negotiation process's "accept and pay" (not used by CapeSwap's listing
// types, listed for safety).
const BUYING_TRANSITIONS = [
  'transition/request-payment',
  // Klarna at checkout (CHECKOUT_KLARNA): the buyer asks to pay with Klarna
  'transition/request-klarna-payment',
  'transition/request-payment-after-inquiry',
  'transition/request-payment-to-accept-offer',
];

// An order can be marked once CapeSwap (or the order process) cancelled it, or the buyer opened
// a claim on it. Unpaid orders (expire-payment) are not failed deals.
const CANCEL_TRANSITIONS = [
  'transition/cancel',
  'transition/auto-cancel',
  'transition/cancel-from-disputed',
  'transition/auto-cancel-from-disputed',
  'transition/operator-cancel',
  ...CLAIM_REFUND_STEPS,
];
// CapeSwap offers (Build 6): the buyer did not pay an accepted offer in its 24 hours. The
// server marks these by itself (server/api-util/capeswapOffers/watch.js); an admin can undo it.
const OFFER_UNPAID_TRANSITIONS = [
  'transition/expire-offer-hold',
  'transition/expire-offer-payment',
];
const CLAIM_TRANSITIONS = [
  'transition/dispute',
  'transition/operator-dispute',
  'transition/dispute-after-carrier-delivered',
  'transition/operator-dispute-after-carrier-delivered',
];

// The checkout reads the refusal from this text (the answer's statusText)
const PAUSED_ERROR_PREFIX = 'capeswapBuyerPause/';

const DEFAULT_RULES = { pauseAt: 3, pauseDays: 30, untilContactAt: 5 };

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;
const timeOf = value => {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
};
const isWhole = n => Number.isInteger(n) && n > 0;

/**
 * The numbers from configNew12.js, with the Terms' numbers when one is missing or broken.
 *
 * @returns {{ pauseAt: number, pauseDays: number, untilContactAt: number }}
 */
const rulesOf = () => {
  const feature = configNew12.features.find(f => f.id === 'buyerPause') || {};
  const saved = feature.rules || {};
  return {
    pauseAt: isWhole(saved.pauseAt) ? saved.pauseAt : DEFAULT_RULES.pauseAt,
    pauseDays: isWhole(saved.pauseDays) ? saved.pauseDays : DEFAULT_RULES.pauseDays,
    untilContactAt: isWhole(saved.untilContactAt)
      ? saved.untilContactAt
      : DEFAULT_RULES.untilContactAt,
  };
};

/**
 * What is saved on one order, always in the same shape.
 *
 * @param {Object?} metadata the order's metadata
 * @returns {{ markedAt: string|null, liftedAt: string|null }}
 */
const faultNoteOf = metadata => {
  const raw = metadata?.[FAULT_KEY];
  const note = raw && typeof raw === 'object' ? raw : {};
  const markedAt = timeOf(note.markedAt) != null ? note.markedAt : null;
  return {
    markedAt,
    liftedAt: timeOf(note.liftedAt) != null ? note.liftedAt : null,
    // A ban only counts with its mark
    ...(markedAt && note.ban === true ? { ban: true } : {}),
  };
};

/**
 * The notes of a buyer's orders: only orders that have one.
 *
 * @param {Array<Object>} txs the buyer's orders (Marketplace API or Integration API shape)
 * @returns {Array<{ id: string, markedAt: string|null, liftedAt: string|null }>}
 */
const notesOfOrders = txs =>
  (Array.isArray(txs) ? txs : [])
    .map(tx => ({ id: idOf(tx?.id), ...faultNoteOf(tx?.attributes?.metadata) }))
    .filter(n => n.id && (n.markedAt || n.liftedAt));

/**
 * Is this buyer paused now?
 *
 * @param {Array<Object>} notes from notesOfOrders
 * @param {Object} options
 * @param {number} options.now milliseconds
 * @param {Object?} options.rules tests: other numbers (default: rulesOf())
 * @returns {{ count: number, state: 'none'|'days'|'until-contact', paused: boolean,
 *   until: string|null, liftedAt: string|null, newestMarkAt: string|null }}
 *   until: when a 'days' pause ends. liftedAt: the newest "Turn buying back on".
 */
const pauseStateOf = (notes, { now = Date.now(), rules = rulesOf() } = {}) => {
  const list = Array.isArray(notes) ? notes : [];
  const marks = list
    .filter(n => timeOf(n?.markedAt) != null)
    .map(n => timeOf(n.markedAt))
    .sort((a, b) => a - b);
  const lifts = list.map(n => timeOf(n?.liftedAt)).filter(t => t != null);
  const count = marks.length;
  const newest = count > 0 ? marks[count - 1] : null;
  const lifted = lifts.length > 0 ? Math.max(...lifts) : null;
  const base = {
    count,
    liftedAt: lifted != null ? new Date(lifted).toISOString() : null,
    newestMarkAt: newest != null ? new Date(newest).toISOString() : null,
  };
  const none = { ...base, state: STATE_NONE, paused: false, until: null };

  // "Turn buying back on" ends the pause of every mark made before it
  if (count === 0 || (lifted != null && lifted >= newest)) {
    return none;
  }
  // Sealed item protection: a swapped return stops buying at once, until an admin lifts it
  const bans = list.filter(n => n?.ban === true).map(n => timeOf(n.markedAt)).filter(t => t != null);
  const newestBan = bans.length > 0 ? Math.max(...bans) : null;
  if (newestBan != null && (lifted == null || lifted < newestBan)) {
    return { ...base, state: STATE_UNTIL_CONTACT, paused: true, until: null, banned: true };
  }
  if (count >= rules.untilContactAt) {
    return { ...base, state: STATE_UNTIL_CONTACT, paused: true, until: null };
  }
  if (count >= rules.pauseAt) {
    const until = newest + rules.pauseDays * DAY_MS;
    return now < until
      ? { ...base, state: STATE_DAYS, paused: true, until: new Date(until).toISOString() }
      : none;
  }
  return none;
};

const stepsOf = tx => {
  const attributes = tx?.attributes || {};
  const steps = Array.isArray(attributes.transitions) ? attributes.transitions : [];
  return steps.length > 0
    ? steps
    : attributes.lastTransition
    ? [{ transition: attributes.lastTransition, createdAt: attributes.lastTransitionedAt }]
    : [];
};

/**
 * What went wrong with an order: it was cancelled, or the buyer opened a claim (a cancel wins),
 * or the buyer did not pay an accepted offer.
 *
 * @param {Object} tx an order with attributes.transitions (or lastTransition)
 * @returns {{ what: 'cancelled'|'claim'|'offerUnpaid', at: string|null }|null}
 */
const whatHappenedOf = tx => {
  const steps = stepsOf(tx);
  const last = names => [...steps].reverse().find(s => names.includes(s?.transition)) || null;
  const cancel = last(CANCEL_TRANSITIONS);
  if (cancel) {
    return { what: 'cancelled', at: cancel.createdAt ? `${cancel.createdAt}` : null };
  }
  const claim = last(CLAIM_TRANSITIONS);
  if (claim) {
    return { what: 'claim', at: claim.createdAt ? `${claim.createdAt}` : null };
  }
  const unpaid = last(OFFER_UNPAID_TRANSITIONS);
  return unpaid
    ? { what: 'offerUnpaid', at: unpaid.createdAt ? `${unpaid.createdAt}` : null }
    : null;
};

/**
 * Can an admin mark this order "buyer at fault"? Only an order that was cancelled or got a claim.
 *
 * @param {Object} tx
 * @returns {boolean}
 */
const canMarkOrder = tx => !!whatHappenedOf(tx);

/**
 * The note to save after an admin's action (null: take the key away).
 *
 * @param {Object} note from faultNoteOf
 * @param {'mark'|'undo'|'lift'} action
 * @param {string} at ISO time
 * @returns {Object|null}
 */
const nextNote = (note, action, at) => {
  const current = note || {};
  const marks = action === 'mark' || action === 'ban';
  const next = {
    markedAt: marks ? current.markedAt || at : action === 'undo' ? null : current.markedAt,
    liftedAt: action === 'lift' ? at : current.liftedAt,
    // Sealed item protection: 'ban' marks the order and bans; Undo takes both away
    ban: action === 'ban' ? true : action === 'undo' ? null : current.ban === true || null,
  };
  const kept = Object.entries(next).reduce((acc, [k, v]) => (v ? { ...acc, [k]: v } : acc), {});
  return Object.keys(kept).length > 0 ? kept : null;
};

/**
 * Is this a step that starts a purchase?
 *
 * @param {string} transition
 * @returns {boolean}
 */
const isBuyingTransition = transition => BUYING_TRANSITIONS.includes(transition);

/**
 * The text the server answers with when it refuses an order because the buyer is paused.
 *
 * @param {Object} state from pauseStateOf
 * @returns {string} 'capeswapBuyerPause/until-contact' or 'capeswapBuyerPause/days/<ISO time>'
 */
const pausedErrorTextOf = state =>
  state?.state === STATE_DAYS && state.until
    ? `${PAUSED_ERROR_PREFIX}${STATE_DAYS}/${state.until}`
    : `${PAUSED_ERROR_PREFIX}${STATE_UNTIL_CONTACT}`;

const pauseOfText = text => {
  const value = `${text || ''}`;
  if (value.indexOf(PAUSED_ERROR_PREFIX) !== 0) {
    return null;
  }
  const rest = value.slice(PAUSED_ERROR_PREFIX.length);
  if (rest === STATE_UNTIL_CONTACT) {
    return { state: STATE_UNTIL_CONTACT, until: null };
  }
  const daysPrefix = `${STATE_DAYS}/`;
  const until = rest.indexOf(daysPrefix) === 0 ? rest.slice(daysPrefix.length) : null;
  return until && timeOf(until) != null ? { state: STATE_DAYS, until } : null;
};

/**
 * Did the server refuse an order because the buyer is paused? Read from a stored API error.
 *
 * @param {Object?} error
 * @returns {{ state: 'days'|'until-contact', until: string|null }|null}
 */
const pauseOfError = error =>
  error ? pauseOfText(error.statusText) || pauseOfText(error.message) || null : null;

module.exports = {
  BUYING_TRANSITIONS,
  CANCEL_TRANSITIONS,
  CLAIM_TRANSITIONS,
  DEFAULT_RULES,
  FAULT_KEY,
  OFFER_UNPAID_TRANSITIONS,
  PAUSED_ERROR_PREFIX,
  STATE_DAYS,
  STATE_NONE,
  STATE_UNTIL_CONTACT,
  canMarkOrder,
  faultNoteOf,
  isBuyingTransition,
  nextNote,
  notesOfOrders,
  pauseOfError,
  pausedErrorTextOf,
  pauseStateOf,
  rulesOf,
  whatHappenedOf,
};
