/**
 * CapeSwap offers (Build 6, OFFERS): the rules, with nothing that needs a browser or Sharetribe,
 * so the website, the server and the tests share them.
 *
 * Offers are steps of the purchase process on Sharetribe (ext/offers/default-purchase). This
 * file knows the names of those steps and what each one leads to, and holds the amount rules:
 *
 * - An offer is at least 60% of the price (settings: offers.minPercent) and below the price.
 * - A seller's counter is above the buyer's offer and below the price.
 * - A buyer's next offer is above their last one and below the seller's counter.
 * - One buyer: 3 offers on one listing, 10 open offers at once.
 * - 3 rounds: an offer and a counter each. After the third counter the buyer accepts or declines.
 * - An offer or a counter lasts 24 hours. An accepted offer is held 24 hours.
 * - Send offer to Hearts: at least 5% off, valid 48 hours, once in 7 days for one listing.
 * - Build 6B (OFFERS_AUTOPAY): a buyer with a saved card and a saved address can tick "Pay
 *   automatically if the seller accepts" for the amount they name. It counts for that amount
 *   only, and never for more than the total the buyer saw.
 *
 * A plain CommonJS file, like capeswapPriceCheckCore.js, so the server reads it without a build
 * step. Money is always in whole US cents.
 */
const settings = require('../config/configCapeSwapBuying');
// Klarna at checkout (CHECKOUT_KLARNA): its two paid steps count as paid everywhere
const { PAID_KLARNA_STEPS } = require('./capeswapKlarnaCore');

const rules = () => settings.offers || {};
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const ROUNDS = [1, 2, 3];
const CUSTOMER = 'customer';
const PROVIDER = 'provider';

const step = name => `transition/${name}`;

// ================ The steps and what they lead to ================ //

const STATES = {
  ACCEPTED: 'offer-accepted',
  PENDING_PAYMENT: 'offer-pending-payment',
  DECLINED: 'offer-declined',
  WITHDRAWN: 'offer-withdrawn',
  EXPIRED: 'offer-expired',
  CLOSED: 'offer-closed',
  HOLD_EXPIRED: 'offer-hold-expired',
  // The order was paid: the normal flow from here on
  PURCHASED: 'purchased',
};
const offerPending = n => `offer-${n}-pending`;
const counterPending = n => `counter-${n}-pending`;

const REQUEST_PAYMENT_FOR_OFFER = step('request-payment-for-offer');
const CONFIRM_OFFER_PAYMENT = step('confirm-offer-payment');
// Build 6B: CapeSwap's server charges the buyer's saved card right after the accept step
const AUTOPAY_OFFER = step('autopay-offer');
const EXPIRE_OFFER_HOLD = step('expire-offer-hold');
const EXPIRE_OFFER_PAYMENT = step('expire-offer-payment');
const CANCEL_OFFER_HOLD = step('cancel-offer-hold');
const CANCEL_OFFER_PAYMENT = step('cancel-offer-payment');

// Every offer step: { name: { from, to } } (from: null for a step that starts an order). The
// same list as ext/offers/tools/make-offers-process.py makes; a test compares the two.
const STEPS = (() => {
  const all = {};
  const add = (name, from, to) => {
    all[step(name)] = { from, to };
  };
  ROUNDS.forEach(n => {
    const before = n === 1 ? null : counterPending(n - 1);
    add(`make-offer-${n}`, before, offerPending(n));
    add(`make-offer-${n}-auto-accept`, before, STATES.ACCEPTED);
    add(`make-offer-${n}-auto-decline`, before, STATES.DECLINED);
    add(`accept-offer-${n}`, offerPending(n), STATES.ACCEPTED);
    add(`decline-offer-${n}`, offerPending(n), STATES.DECLINED);
    add(`counter-offer-${n}`, offerPending(n), counterPending(n));
    add(`withdraw-offer-${n}`, offerPending(n), STATES.WITHDRAWN);
    add(`expire-offer-${n}`, offerPending(n), STATES.EXPIRED);
    add(`close-offer-${n}`, offerPending(n), STATES.CLOSED);
    add(`accept-counter-${n}`, counterPending(n), STATES.ACCEPTED);
    add(`decline-counter-${n}`, counterPending(n), STATES.DECLINED);
    add(`expire-counter-${n}`, counterPending(n), STATES.EXPIRED);
    add(`close-counter-${n}`, counterPending(n), STATES.CLOSED);
  });
  add('request-payment-for-offer', STATES.ACCEPTED, STATES.PENDING_PAYMENT);
  add('confirm-offer-payment', STATES.PENDING_PAYMENT, STATES.PURCHASED);
  add('autopay-offer', STATES.ACCEPTED, STATES.PURCHASED);
  add('expire-offer-hold', STATES.ACCEPTED, STATES.HOLD_EXPIRED);
  add('expire-offer-payment', STATES.PENDING_PAYMENT, STATES.HOLD_EXPIRED);
  add('cancel-offer-hold', STATES.ACCEPTED, STATES.CLOSED);
  add('cancel-offer-payment', STATES.PENDING_PAYMENT, STATES.CLOSED);
  return all;
})();

const STEP_NAMES = Object.keys(STEPS);
const stepsTo = state => STEP_NAMES.filter(name => STEPS[name].to === state);
const stepsToAny = states => STEP_NAMES.filter(name => states.includes(STEPS[name].to));

// The two steps that pay an accepted offer: the buyer at checkout, or the saved card
const PAID_OFFER_STEPS = [CONFIRM_OFFER_PAYMENT, AUTOPAY_OFFER];
// An order whose last step is one of these is an offer that was not paid (yet)
const UNPAID_OFFER_STEPS = STEP_NAMES.filter(name => !PAID_OFFER_STEPS.includes(name));
// The seller's turn, the buyer's turn, on hold for the buyer
const SELLER_TURN_STEPS = stepsToAny(ROUNDS.map(offerPending));
const BUYER_TURN_STEPS = stepsToAny(ROUNDS.map(counterPending));
const ACCEPT_STEPS = stepsTo(STATES.ACCEPTED);
const HOLD_STEPS = [...ACCEPT_STEPS, REQUEST_PAYMENT_FOR_OFFER];
const OPEN_STEPS = [...SELLER_TURN_STEPS, ...BUYER_TURN_STEPS, ...HOLD_STEPS];
// The hold ran out unpaid: one failed deal for the buyer
const HOLD_EXPIRED_STEPS = [EXPIRE_OFFER_HOLD, EXPIRE_OFFER_PAYMENT];
// The hold is over, one way or another
const HOLD_OVER_STEPS = [
  ...PAID_OFFER_STEPS,
  ...HOLD_EXPIRED_STEPS,
  CANCEL_OFFER_HOLD,
  CANCEL_OFFER_PAYMENT,
];
// The buyer named an amount
const BUYER_AMOUNT_STEPS = STEP_NAMES.filter(name => name.startsWith(step('make-offer-')));
// An order was paid: the normal payment, the payment of an accepted offer, or a Klarna
// payment (CHECKOUT_KLARNA)
const PAID_STEPS = [step('confirm-payment'), ...PAID_OFFER_STEPS, ...PAID_KLARNA_STEPS];
// Only this site's server may run these (they set a price, hold stock or start a payment)
const SERVER_ONLY_STEPS = STEP_NAMES.filter(name =>
  /\/(make-offer-|accept-offer-|accept-counter-|counter-offer-|request-payment-for-offer$|autopay-offer$)/.test(
    name
  )
);

const isOfferStep = name => Object.prototype.hasOwnProperty.call(STEPS, `${name}`);
const isUnpaidOfferStep = name => UNPAID_OFFER_STEPS.includes(name);

/**
 * Where an offer stands, from an order's last step.
 *
 * @param {string} lastTransition
 * @returns {{ state: string, round: number|null, turn: 'provider'|'customer'|null,
 *   open: boolean, onHold: boolean }|null} null: not an unpaid offer
 */
const standingOf = lastTransition => {
  if (!isUnpaidOfferStep(lastTransition)) {
    return null;
  }
  const state = STEPS[lastTransition].to;
  const round = Number((state.match(/^(?:offer|counter)-(\d)-pending$/) || [])[1]) || null;
  const turn = SELLER_TURN_STEPS.includes(lastTransition)
    ? PROVIDER
    : BUYER_TURN_STEPS.includes(lastTransition)
    ? CUSTOMER
    : null;
  const onHold = HOLD_STEPS.includes(lastTransition);
  return { state, round, turn, open: !!turn || onHold, onHold };
};

/**
 * What one side can do now.
 *
 * @param {string} lastTransition
 * @param {'customer'|'provider'} role
 * @returns {Array<'accept'|'counter'|'decline'|'withdraw'|'pay'>}
 */
const actionsFor = (lastTransition, role) => {
  const standing = standingOf(lastTransition);
  if (!standing || !standing.open) {
    return [];
  }
  if (standing.onHold) {
    return role === CUSTOMER ? ['pay'] : [];
  }
  if (standing.turn === PROVIDER) {
    return role === PROVIDER ? ['accept', 'counter', 'decline'] : ['withdraw'];
  }
  // The buyer's turn. After the last round's counter there is no next offer.
  return role === CUSTOMER
    ? [
        'accept',
        ...(standing.round < Math.min(rules().rounds || 3, 3) ? ['counter'] : []),
        'decline',
      ]
    : [];
};

/**
 * The step for an action (an amount from the buyer is a "make-offer" step, see buyerOfferStep).
 *
 * @returns {string|null}
 */
const stepFor = (lastTransition, role, action) => {
  const standing = standingOf(lastTransition);
  if (!standing || !actionsFor(lastTransition, role).includes(action)) {
    return null;
  }
  const n = standing.round;
  if (action === 'pay') {
    return REQUEST_PAYMENT_FOR_OFFER;
  }
  if (role === PROVIDER) {
    return step(`${action}-offer-${n}`);
  }
  if (action === 'withdraw') {
    return step(`withdraw-offer-${n}`);
  }
  return action === 'counter' ? null : step(`${action}-counter-${n}`);
};

/**
 * The step for an amount the buyer names: the first offer (no order yet) or the next one
 * after the seller's counter.
 *
 * @param {string|null} lastTransition null for a first offer
 * @param {'accept'|'decline'|null} auto the seller's hidden amounts decided it
 * @returns {string|null}
 */
const buyerOfferStep = (lastTransition, auto = null) => {
  const standing = lastTransition ? standingOf(lastTransition) : null;
  if (lastTransition && !actionsFor(lastTransition, CUSTOMER).includes('counter')) {
    return null;
  }
  const n = standing ? standing.round + 1 : 1;
  return step(`make-offer-${n}${auto ? `-auto-${auto}` : ''}`);
};

// ================ The amounts ================ //

const isCents = n => Number.isInteger(n) && n > 0;

/**
 * The lowest offer's percent of the price: the server setting when it is a whole number from
 * 1 to 99, else the number in the settings file.
 */
const minPercentOf = (env = {}) => {
  const raw = env?.[rules().minPercentSetting || 'OFFERS_MIN_PERCENT'];
  const fromEnv = /^\s*\d{1,2}\s*$/.test(`${raw == null ? '' : raw}`) ? Number(raw) : null;
  const fallback =
    isCents(rules().minPercent) && rules().minPercent < 100 ? rules().minPercent : 60;
  return fromEnv && fromEnv >= 1 && fromEnv <= 99 ? fromEnv : fallback;
};

const minOfferInCents = (priceInCents, minPercent) =>
  isCents(priceInCents) ? Math.ceil((priceInCents * minPercent) / 100) : null;

/**
 * Why a buyer's first offer can't be sent, or null.
 *
 * @returns {'amount'|'too-low'|'not-below-price'|null}
 */
const offerProblem = ({ amountInCents, priceInCents, minPercent }) => {
  if (!isCents(amountInCents) || !isCents(priceInCents)) {
    return 'amount';
  }
  if (amountInCents >= priceInCents) {
    return 'not-below-price';
  }
  return amountInCents < minOfferInCents(priceInCents, minPercent) ? 'too-low' : null;
};

/**
 * Why a seller's counter can't be sent, or null: it is above the buyer's offer and below the
 * price.
 *
 * @returns {'amount'|'not-above-offer'|'not-below-price'|null}
 */
const counterProblem = ({ amountInCents, priceInCents, offerInCents }) => {
  if (!isCents(amountInCents) || !isCents(priceInCents) || !isCents(offerInCents)) {
    return 'amount';
  }
  if (amountInCents >= priceInCents) {
    return 'not-below-price';
  }
  return amountInCents <= offerInCents ? 'not-above-offer' : null;
};

/**
 * Why a buyer's next offer (after a counter) can't be sent, or null: it is above their last
 * offer, below the seller's counter, and still at least the lowest offer.
 *
 * @returns {'amount'|'too-low'|'not-above-own'|'not-below-counter'|'not-below-price'|null}
 */
const nextOfferProblem = ({
  amountInCents,
  priceInCents,
  minPercent,
  ownInCents,
  counterInCents,
}) => {
  const first = offerProblem({ amountInCents, priceInCents, minPercent });
  if (first) {
    return first;
  }
  if (isCents(ownInCents) && amountInCents <= ownInCents) {
    return 'not-above-own';
  }
  return isCents(counterInCents) && amountInCents >= counterInCents ? 'not-below-counter' : null;
};

/**
 * The seller's hidden amounts, tidied: only whole cents that make sense for this price.
 * accept: offers at or above it are accepted at once. decline: offers below it are declined
 * at once. A decline amount above the accept amount is dropped.
 *
 * @param {Object?} privateData the listing's private data
 * @param {number?} priceInCents
 * @returns {{ acceptInCents: number|null, declineInCents: number|null }}
 */
const autoAmountsOf = (privateData, priceInCents) => {
  const raw = privateData?.[rules().autoKey || 'capeswapOfferAuto'];
  const saved = raw && typeof raw === 'object' ? raw : {};
  const inRange = n => isCents(n) && (!isCents(priceInCents) || n < priceInCents);
  const acceptInCents = inRange(saved.acceptInCents) ? saved.acceptInCents : null;
  const declineInCents =
    inRange(saved.declineInCents) &&
    (acceptInCents == null || saved.declineInCents <= acceptInCents)
      ? saved.declineInCents
      : null;
  return { acceptInCents, declineInCents };
};

/**
 * What the seller's hidden amounts say about an offer.
 *
 * @returns {'accept'|'decline'|null}
 */
const autoAnswerOf = (amountInCents, auto) => {
  if (!isCents(amountInCents) || !auto) {
    return null;
  }
  if (isCents(auto.acceptInCents) && amountInCents >= auto.acceptInCents) {
    return 'accept';
  }
  return isCents(auto.declineInCents) && amountInCents < auto.declineInCents ? 'decline' : null;
};

/**
 * The offer sheet's quick picks: percent off the price, only the ones the lowest offer allows.
 *
 * @returns {Array<{ percent: number, amountInCents: number }>}
 */
const quickPicksOf = (priceInCents, minPercent) => {
  const min = minOfferInCents(priceInCents, minPercent);
  if (min == null) {
    return [];
  }
  return (rules().quickPicks || [5, 10, 15])
    .map(percent => ({
      percent,
      amountInCents: Math.round((priceInCents * (100 - percent)) / 100),
    }))
    .filter(pick => pick.amountInCents >= min && pick.amountInCents < priceInCents);
};

// ================ What an order keeps ================ //

const timeOf = value => {
  const ms =
    value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
};

/**
 * The offer note of an order, always in the same shape. Only this site's server writes it.
 *
 * @param {Object?} metadata the order's metadata
 * Build 6B adds three parts, all optional:
 *   autopayOk      true when the order runs on the process version that has autopay-offer
 *   autopay        the buyer's "pay automatically" choice for one amount:
 *                  { forInCents, maxTotalInCents, addressId, at }. Never a card and never an
 *                  address: addressId only names an entry of the buyer's own address book.
 *   autopayFailed  { at, reason } when the automatic payment did not go through
 *                  (reason: 'card', 'address', 'total' or 'error')
 *
 * @returns {{ amounts: Array<{ by: string, inCents: number, at: string }>,
 *   acceptedInCents: number|null, acceptedAt: string|null, autopayOk: boolean,
 *   autopay: Object|null, autopayFailed: Object|null }}
 */
const offerNoteOf = metadata => {
  const raw = metadata?.[rules().orderKey || 'capeswapOffer'];
  const note = raw && typeof raw === 'object' ? raw : {};
  const amounts = (Array.isArray(note.amounts) ? note.amounts : []).filter(
    a => a && [CUSTOMER, PROVIDER].includes(a.by) && isCents(a.inCents)
  );
  const choice = note.autopay && typeof note.autopay === 'object' ? note.autopay : null;
  const failed =
    note.autopayFailed && typeof note.autopayFailed === 'object' ? note.autopayFailed : null;
  return {
    amounts: amounts.map(a => ({ by: a.by, inCents: a.inCents, at: `${a.at || ''}` })),
    acceptedInCents: isCents(note.acceptedInCents) ? note.acceptedInCents : null,
    acceptedAt: timeOf(note.acceptedAt) != null ? note.acceptedAt : null,
    autopayOk: note.autopayOk === true,
    autopay:
      choice &&
      isCents(choice.forInCents) &&
      isCents(choice.maxTotalInCents) &&
      typeof choice.addressId === 'string' &&
      choice.addressId
        ? {
            forInCents: choice.forInCents,
            maxTotalInCents: choice.maxTotalInCents,
            addressId: choice.addressId,
            at: `${choice.at || ''}`,
          }
        : null,
    autopayFailed: failed
      ? {
          at: `${failed.at || ''}`,
          reason: AUTOPAY_REASONS.includes(failed.reason) ? failed.reason : 'error',
        }
      : null,
  };
};

// Build 6B: why an automatic payment did not go through
const AUTOPAY_REASONS = ['card', 'address', 'total', 'error'];

const lastAmountOf = note => {
  const amounts = note?.amounts || [];
  return amounts.length > 0 ? amounts[amounts.length - 1] : null;
};
const lastAmountBy = (note, by) =>
  [...(note?.amounts || [])].reverse().find(a => a.by === by) || null;

/**
 * Build 6B: the buyer's "pay automatically" choice, while it counts: the order can run the
 * step, and the amount on the table is the buyer's own amount the choice was made for.
 *
 * @param {Object} note from offerNoteOf
 * @returns {{ forInCents, maxTotalInCents, addressId, at }|null}
 */
const autopayOf = note => {
  const last = lastAmountOf(note);
  const choice = note?.autopay || null;
  return note?.autopayOk === true &&
    choice &&
    last?.by === CUSTOMER &&
    last.inCents === choice.forInCents
    ? choice
    : null;
};

// Build 6B: the parts of a note that stay with the order whatever happens next
const keptOf = note => (note?.autopayOk === true ? { autopayOk: true } : {});

/**
 * The note after one more amount (what the server saves with the step). A "pay
 * automatically" choice counts for one amount only: it is kept when it comes with this
 * amount (autopay), and dropped otherwise.
 */
const noteWithAmount = (note, { by, inCents, at }, { autopay = null } = {}) => ({
  amounts: [...(note?.amounts || []), { by, inCents, at }],
  ...keptOf(note),
  ...(autopay && by === CUSTOMER && autopay.forInCents === inCents ? { autopay } : {}),
});
/** The note after the offer was accepted: the last amount is the accepted price. */
const noteAccepted = (note, at) => ({
  amounts: note?.amounts || [],
  acceptedInCents: lastAmountOf(note)?.inCents || null,
  acceptedAt: at,
  ...keptOf(note),
  ...(autopayOf(note) ? { autopay: note.autopay } : {}),
});
/** The note after the automatic payment did not go through: the offer stays on its hold. */
const noteAutopayFailed = (note, { at, reason }) => ({
  amounts: note?.amounts || [],
  acceptedInCents: note?.acceptedInCents || null,
  acceptedAt: note?.acceptedAt || null,
  ...keptOf(note),
  autopayFailed: { at, reason: AUTOPAY_REASONS.includes(reason) ? reason : 'error' },
});

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

/**
 * How many offers a buyer made on one listing, and how many of their offers are open.
 *
 * @param {Array<Object>} txs the buyer's own orders, each with relationships.listing (or
 *   listingId on it), attributes.lastTransition and attributes.transitions
 * @param {string} listingId
 * @param {Object?} options
 * @param {number?} options.now for "new offers in the last 24 hours"
 * @returns {{ onListing: number, open: number, openOnListing: number, startedToday: number }}
 */
const buyerCountsOf = (txs, listingId, { now = Date.now() } = {}) => {
  const counts = { onListing: 0, open: 0, openOnListing: 0, startedToday: 0 };
  (Array.isArray(txs) ? txs : []).forEach(tx => {
    const attributes = tx?.attributes || {};
    const sameListing =
      !!listingId && idOf(tx?.relationships?.listing?.data?.id || tx?.listingId) === listingId;
    const steps = Array.isArray(attributes.transitions) ? attributes.transitions : [];
    const named = steps.filter(s => BUYER_AMOUNT_STEPS.includes(s?.transition)).length;
    const isOpen = OPEN_STEPS.includes(attributes.lastTransition);
    counts.open += isOpen ? 1 : 0;
    // An offer order starts with the buyer's first amount: the order's own start time
    const isOffer = named > 0 || offerNoteOf(attributes.metadata).amounts.length > 0;
    const startedAt = timeOf(attributes.createdAt);
    if (isOffer && startedAt != null && now - startedAt < DAY_MS) {
      counts.startedToday += 1;
    }
    if (sameListing) {
      // Without the step list (a short answer), the note's own count is used
      counts.onListing +=
        named || offerNoteOf(attributes.metadata).amounts.filter(a => a.by === CUSTOMER).length;
      counts.openOnListing += isOpen ? 1 : 0;
    }
  });
  return counts;
};

/**
 * Why a buyer can't make one more offer on this listing, or null.
 *
 * @returns {'already-open'|'limit-listing'|'limit-open'|'limit-new-day'|null}
 */
const buyerLimitProblem = (counts, { isNextRound = false } = {}) => {
  // The next offer of a thread that is already open: only the count on the listing matters
  if (!isNextRound && counts.openOnListing > 0) {
    return 'already-open';
  }
  if (counts.onListing >= (rules().maxPerListing || 3)) {
    return 'limit-listing';
  }
  if (!isNextRound && counts.open >= (rules().maxOpen || 10)) {
    return 'limit-open';
  }
  return !isNextRound && (counts.startedToday || 0) >= (rules().maxNewPerDay || 20)
    ? 'limit-new-day'
    : null;
};

/**
 * When the offer's clock runs out: 24 hours after the amount was named, or 24 hours after
 * the offer was accepted. null when no clock is running.
 *
 * @param {Object} tx with attributes.lastTransition, lastTransitionedAt and transitions
 * @returns {string|null} ISO time
 */
const deadlineOf = tx => {
  const attributes = tx?.attributes || {};
  const standing = standingOf(attributes.lastTransition);
  if (!standing || !standing.open) {
    return null;
  }
  if (!standing.onHold) {
    const since = timeOf(attributes.lastTransitionedAt);
    return since != null
      ? new Date(since + (rules().offerHours || 24) * HOUR_MS).toISOString()
      : null;
  }
  const steps = Array.isArray(attributes.transitions) ? attributes.transitions : [];
  const accepted = [...steps].reverse().find(s => ACCEPT_STEPS.includes(s?.transition));
  const since =
    timeOf(accepted?.createdAt) ??
    timeOf(offerNoteOf(attributes.metadata).acceptedAt) ??
    (ACCEPT_STEPS.includes(attributes.lastTransition)
      ? timeOf(attributes.lastTransitionedAt)
      : null);
  return since != null ? new Date(since + (rules().holdHours || 24) * HOUR_MS).toISOString() : null;
};

/**
 * How long the clock that is running lasts in all, in milliseconds: an accepted offer's hold
 * or an amount waiting for an answer. For the countdowns.
 *
 * @param {Object?} standing from standingOf
 * @returns {number}
 */
const clockLengthOf = standing =>
  (standing?.onHold ? rules().holdHours || 24 : rules().offerHours || 24) * HOUR_MS;

const holdUntilOf = acceptedAt => {
  const since = timeOf(acceptedAt);
  return since != null ? new Date(since + (rules().holdHours || 24) * HOUR_MS).toISOString() : null;
};

/**
 * Is the listing on hold right now? (its metadata, written by the server when an offer is
 * accepted: { until })
 *
 * @returns {string|null} the hold's end (ISO time) while it runs
 */
const holdOf = (metadata, now = Date.now()) => {
  const until = timeOf(metadata?.[rules().holdKey || 'capeswapOfferHold']?.until);
  return until != null && until > now ? new Date(until).toISOString() : null;
};

/** Did the seller turn "Allow offers" off? (the listing's public data; on unless it says so) */
const offersAllowed = publicData => publicData?.[rules().offKey || 'capeswapOffersOff'] !== true;

// ================ Send offer to Hearts ================ //

const heartsRules = () => rules().hearts || {};

const maxHeartsPriceInCents = priceInCents =>
  isCents(priceInCents)
    ? Math.floor((priceInCents * (100 - (heartsRules().minPercentOff || 5))) / 100)
    : null;

/**
 * Why a private price can't be sent, or null: it is at least 5% below the price.
 *
 * @returns {'amount'|'too-high'|null}
 */
const heartsPriceProblem = ({ priceInCents, listPriceInCents }) => {
  if (!isCents(priceInCents) || !isCents(listPriceInCents)) {
    return 'amount';
  }
  return priceInCents > maxHeartsPriceInCents(listPriceInCents) ? 'too-high' : null;
};

/**
 * The private price that runs now, or null.
 *
 * @param {Object?} data the listing's private data (with the price) or metadata (without)
 * @param {number?} listPriceInCents the price now: a private price that is no longer below it
 *   does not count
 * @returns {{ priceInCents: number|null, sentAt: string, until: string }|null}
 */
const heartsOfferOf = (data, { now = Date.now(), listPriceInCents = null } = {}) => {
  const raw = data?.[heartsRules().key || 'capeswapHeartsOffer'];
  const saved = raw && typeof raw === 'object' ? raw : {};
  const until = timeOf(saved.until);
  if (until == null || until <= now || timeOf(saved.sentAt) == null) {
    return null;
  }
  const priceInCents = isCents(saved.priceInCents) ? saved.priceInCents : null;
  if (priceInCents != null && isCents(listPriceInCents) && priceInCents >= listPriceInCents) {
    return null;
  }
  return { priceInCents, sentAt: saved.sentAt, until: saved.until };
};

/**
 * May the seller send one now? At most once in 7 days for one listing.
 *
 * @param {Object?} metadata the listing's metadata (only the server writes it)
 * @returns {{ ok: boolean, nextAt: string|null }}
 */
const canSendHeartsOffer = (metadata, now = Date.now()) => {
  const sentAt = timeOf(metadata?.[heartsRules().key || 'capeswapHeartsOffer']?.sentAt);
  const nextAt = sentAt != null ? sentAt + (heartsRules().everyDays || 7) * DAY_MS : null;
  return nextAt != null && nextAt > now
    ? { ok: false, nextAt: new Date(nextAt).toISOString() }
    : { ok: true, nextAt: null };
};

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The listings a member hearted (the "favorites" list in their own private data, see
 * src/util/heroDropFavorites.js), tidied: real listing IDs only, in lower case.
 *
 * @param {Object?} privateData the member's own private data
 * @returns {Array<string>}
 */
const heartedIdsOf = privateData =>
  (Array.isArray(privateData?.favorites) ? privateData.favorites : [])
    .filter(id => typeof id === 'string' && UUID_SHAPE.test(id))
    .map(id => id.toLowerCase());

/** What the server saves when a private price is sent. */
const heartsRecordOf = (priceInCents, now = Date.now()) => ({
  priceInCents,
  sentAt: new Date(now).toISOString(),
  until: new Date(now + (heartsRules().validHours || 48) * HOUR_MS).toISOString(),
});

module.exports = {
  ROUNDS,
  CUSTOMER,
  PROVIDER,
  STATES,
  STEPS,
  STEP_NAMES,
  offerPending,
  counterPending,
  REQUEST_PAYMENT_FOR_OFFER,
  CONFIRM_OFFER_PAYMENT,
  AUTOPAY_OFFER,
  EXPIRE_OFFER_HOLD,
  EXPIRE_OFFER_PAYMENT,
  CANCEL_OFFER_HOLD,
  CANCEL_OFFER_PAYMENT,
  PAID_OFFER_STEPS,
  UNPAID_OFFER_STEPS,
  SELLER_TURN_STEPS,
  BUYER_TURN_STEPS,
  ACCEPT_STEPS,
  HOLD_STEPS,
  OPEN_STEPS,
  HOLD_EXPIRED_STEPS,
  HOLD_OVER_STEPS,
  BUYER_AMOUNT_STEPS,
  PAID_STEPS,
  SERVER_ONLY_STEPS,
  isOfferStep,
  isUnpaidOfferStep,
  standingOf,
  actionsFor,
  stepFor,
  buyerOfferStep,
  minPercentOf,
  minOfferInCents,
  offerProblem,
  counterProblem,
  nextOfferProblem,
  autoAmountsOf,
  autoAnswerOf,
  quickPicksOf,
  offerNoteOf,
  lastAmountOf,
  lastAmountBy,
  noteWithAmount,
  noteAccepted,
  noteAutopayFailed,
  autopayOf,
  AUTOPAY_REASONS,
  buyerCountsOf,
  buyerLimitProblem,
  deadlineOf,
  clockLengthOf,
  holdUntilOf,
  holdOf,
  offersAllowed,
  maxHeartsPriceInCents,
  heartsPriceProblem,
  heartsOfferOf,
  canSendHeartsOffer,
  heartedIdsOf,
  heartsRecordOf,
};
