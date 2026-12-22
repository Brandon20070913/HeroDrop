/**
 * CapeSwap protection suite, Phases 2 to 4: the rules for orders. The server and the order page
 * both use this file, so they never disagree. The amounts come from
 * src/config/configProtectionSuite.js (and the server settings that override them).
 *
 *   needsLotCode        must the seller photograph the factory stamp before shipping?
 *   returnStampStateOf  the buyer's photo of the same stamp, asked for before a return label
 *   chargebackOf, isFrozenByChargeback   a bank dispute, and whether it freezes the order
 *   orderStateOf, nextTimerOf            where an order stands, and what its timer does next
 *   needsCapeswapLabel  must this order ship on a CapeSwap label?
 *   deliveryLockOf      the signature at delivery: required, offered or neither
 *   weightAuditOf       the weight going out against the weight coming back
 *   sellerCapOf         how much room a new seller has for another order
 *
 * (Plain CommonJS on purpose: the server requires it too.)
 */
const suite = require('../config/configProtectionSuite');
const sealed = require('../config/configSealedProtection');
const claimsCore = require('./capeswapClaimsCore');
const scamCore = require('./capeswapAntiScamCore');
const { PAID_STEPS } = require('./capeswapOffersCore');

const K = sealed.keys;
const LOT_SLOT = suite.lotCode.slot;
const isText = v => typeof v === 'string' && v.trim().length > 0;

// ---------------------------------------------------------------- 2.2 the factory stamp

/**
 * @param {Object} params
 * @param {boolean} params.on PROTECT_LOT_CODE runs
 * @param {boolean} params.sealed the order is for a factory sealed item
 * @param {boolean} params.pickup
 * @param {number} params.itemCents the order's item price
 * @param {number} params.minCents lotCodeMinCents
 */
const needsLotCode = ({ on, sealed: isSealed, pickup, itemCents, minCents }) =>
  !!on && !!isSealed && !pickup && Number.isFinite(itemCents) && itemCents >= minCents;

const outboundStampOf = metadata => {
  const photo = metadata?.[K.boxPhotos]?.photos?.[LOT_SLOT];
  return isText(photo?.photoKey) ? photo : null;
};

/**
 * The buyer's photo of the factory stamp. It is needed for a return when the seller
 * photographed the stamp before shipping (there is something to compare with), and the claim
 * isn't "it never arrived".
 *
 * @param {Object?} metadata the order's metadata
 * @param {string?} claimState from claimsCore.claimStateAfter
 * @returns {{ needed: boolean, saved: boolean, open: boolean }} open: the buyer can add it now.
 *   How the comparison came out is not on the order, which the buyer can read
 *   (server/api-util/capeswapProtection/stampChecks.js).
 */
const returnStampStateOf = (metadata, claimState) => {
  const saved = metadata?.[suite.lotCode.returnKey];
  const has = isText(saved?.photo?.photoKey);
  const reason = metadata?.[K.claim]?.reason || null;
  const needed = !!outboundStampOf(metadata) && reason !== sealed.noVideoReason;
  return {
    needed,
    saved: has,
    open:
      needed &&
      [claimsCore.STATES.DISPUTED, claimsCore.STATES.RETURN_LABEL_DUE].includes(claimState),
  };
};

// ---------------------------------------------------------------- 2.3 bank disputes

// Stripe's words. "warning_" is a bank's question before a dispute: no money has moved yet, but
// a refund now could still end up beside a dispute later, so it freezes the order too.
// Any other status ("under_review", or one Stripe adds later) means the bank is deciding.
const NEEDS_ANSWER = ['warning_needs_response', 'needs_response', 'appeal_needs_response'];
// Over, and the money stayed with CapeSwap: the claim can go on
const ENDED_FOR_US = ['won', 'warning_closed'];
// Over, and the buyer has the money back from the bank: never refund it again
const ENDED_FOR_BUYER = ['lost', 'prevented'];

const chargebackOf = metadata => {
  const saved = metadata?.[suite.chargeback.key];
  return saved && isText(saved.id) ? saved : null;
};

/**
 * Does a bank dispute freeze this order? While it is open, and for good once the bank gave the
 * buyer their money back: no CapeSwap refund, no payout, no next claim step through CapeSwap.
 */
const isFrozenByChargeback = metadata => {
  const dispute = chargebackOf(metadata);
  return !!dispute && !ENDED_FOR_US.includes(dispute.status);
};

/** 'answer', 'waiting', 'won' or 'lost', for the pages. Null without a dispute. */
const chargebackStage = metadata => {
  const status = chargebackOf(metadata)?.status;
  if (!status) {
    return null;
  }
  if (ENDED_FOR_US.includes(status)) {
    return 'won';
  }
  if (ENDED_FOR_BUYER.includes(status)) {
    return 'lost';
  }
  return NEEDS_ANSWER.includes(status) ? 'answer' : 'waiting';
};

const ORDER_STATES = {
  PURCHASED: 'purchased',
  DELIVERED: 'delivered',
  CARRIER_DELIVERED: 'carrier-delivered',
};
const DELIVERED_STEPS = ['transition/mark-delivered', 'transition/operator-mark-delivered'];

/**
 * Where a paid order stands after its last step: 'purchased' (not shipped), 'delivered' (shipped;
 * the process calls it that), 'carrier-delivered', a claim state, or null (finished, or not paid).
 */
const orderStateOf = lastTransition => {
  if (PAID_STEPS.includes(lastTransition)) {
    return ORDER_STATES.PURCHASED;
  }
  if (DELIVERED_STEPS.includes(lastTransition)) {
    return ORDER_STATES.DELIVERED;
  }
  if (lastTransition === 'transition/operator-mark-carrier-delivered') {
    return ORDER_STATES.CARRIER_DELIVERED;
  }
  return claimsCore.claimStateAfter(lastTransition);
};

// What the order process does by itself when nobody does anything. CapeSwap's server can't stop
// these timers; the days are the process file's (a test compares them).
const S = claimsCore.STATES;
const TIMERS = {
  [ORDER_STATES.PURCHASED]: { days: 14, does: 'refund' },
  [ORDER_STATES.DELIVERED]: { days: 14, does: 'payout' },
  [ORDER_STATES.CARRIER_DELIVERED]: { days: 3, does: 'payout' },
  [S.DISPUTED]: { days: 60, does: 'refund' },
  [S.RETURN_LABEL_DUE]: { days: sealed.days.returnLabel, does: 'review' },
  [S.RETURN_REQUESTED]: { days: sealed.days.returnShip, does: 'payout' },
  [S.RETURN_SHIPPED]: { days: sealed.days.returnDelivery, does: 'review' },
  [S.RETURN_DELIVERED]: { days: sealed.days.returnCheck, does: 'refund' },
  [S.RETURN_REVIEW]: { days: sealed.days.returnReview, does: 'refund' },
};

/**
 * What the order's own timer does next, and when.
 *
 * @param {Object?} attributes the order's attributes
 * @param {number} dayMs how long a day is (3 minutes on the staging test process)
 * @returns {{ does: 'refund'|'payout'|'review', at: string }|null}
 */
const nextTimerOf = (attributes, dayMs = 24 * 60 * 60 * 1000) => {
  const timer = TIMERS[orderStateOf(attributes?.lastTransition)];
  const since = new Date(attributes?.lastTransitionedAt || NaN).getTime();
  return timer && Number.isFinite(since)
    ? { does: timer.does, at: new Date(since + timer.days * dayMs).toISOString() }
    : null;
};

// ---------------------------------------------------------------- 3.1 CapeSwap labels only

/**
 * @param {Object} params
 * @param {boolean} params.on PROTECT_LABELS_ONLY runs
 * @param {boolean} params.pickup
 * @param {number} params.itemCents the order's item price
 * @param {number} params.minCents labelsOnlyMinCents
 * @param {number?} params.maxCents the most a CapeSwap label can insure: above it there is none
 * @param {Object?} params.metadata the order's metadata (an admin may have let it go)
 */
const needsCapeswapLabel = ({ on, pickup, itemCents, minCents, maxCents = Infinity, metadata }) =>
  !!on &&
  !pickup &&
  Number.isFinite(itemCents) &&
  itemCents >= minCents &&
  itemCents <= maxCents &&
  !metadata?.[suite.labelsOnly.allowedKey]?.at;

// ---------------------------------------------------------------- 3.2 the delivery lock

/**
 * The signature at delivery: 'required' from one amount on, 'offered' (the buyer or the seller
 * can ask for it) from a lower one.
 *
 * @returns {{ level: 'required'|'offered'|null, wantedBy: string|null, signature: boolean,
 *   applied: Object|null }} signature: the label must have one
 */
const deliveryLockOf = ({ on, pickup, itemCents, minCents, requiredCents, metadata }) => {
  const saved = metadata?.[suite.delivery.key] || {};
  const applied = saved.applied || null;
  const counts = !!on && !pickup && Number.isFinite(itemCents) && itemCents >= minCents;
  const level = !counts ? null : itemCents >= requiredCents ? 'required' : 'offered';
  const wantedBy = saved.wanted === true ? saved.wantedBy || null : null;
  return {
    level,
    wantedBy,
    signature: level === 'required' || (level === 'offered' && saved.wanted === true),
    applied,
  };
};

// ---------------------------------------------------------------- 3.3 the weights

const round1 = n => Math.round(n * 10) / 10;

/**
 * The return's weight against the outbound weight. Off by more than the percent OR more than the
 * ounces: a mismatch. Null until there is a weight for both ways.
 *
 * @param {Object?} savedWeights the order's metadata[capeswapWeights]
 * @param {{ percent: number, oz: number }} rule
 */
const weightAuditOf = (savedWeights, { percent, oz }) => {
  const state = scamCore.weightsStateOf(savedWeights);
  const { outboundWeightOz: outboundOz, returnWeightOz: returnOz } = state;
  if (outboundOz == null || returnOz == null) {
    return null;
  }
  const diff = Math.abs(returnOz - outboundOz);
  return {
    outboundOz,
    outboundSource: state.outboundSource,
    returnOz,
    returnSource: state.returnSource,
    diffOz: round1(returnOz - outboundOz),
    diffPercent: round1((diff / outboundOz) * 100),
    mismatch: round1(diff) > oz || (diff / outboundOz) * 100 > percent,
  };
};

// ---------------------------------------------------------------- 4.2 new sellers

/**
 * A new seller's room for another order.
 *
 * @param {Object} params
 * @param {boolean} params.on PROTECT_SELLER_CAPS runs
 * @param {number} params.sales completed sales
 * @param {boolean} params.founding a founding seller has no cap
 * @param {number[]} params.openCents the item price of each open order
 * @param {number} params.addCents the order to add
 * @param {{ endsAtSales: number, maxOrders: number, maxCents: number }} params.rule
 * @returns {{ capped: boolean, hasRoom: boolean, why: 'orders'|'money'|'item'|null,
 *   orders: number, cents: number, salesToGo: number }} why 'item': this item alone is over
 */
const sellerCapOf = ({ on, sales, founding, openCents = [], addCents = 0, rule }) => {
  const orders = openCents.length;
  const cents = openCents.reduce((sum, c) => sum + (Number.isFinite(c) ? c : 0), 0);
  const capped = !!on && !founding && sales < rule.endsAtSales;
  const why = !capped
    ? null
    : addCents > rule.maxCents
    ? 'item'
    : orders + 1 > rule.maxOrders
    ? 'orders'
    : cents + addCents > rule.maxCents
    ? 'money'
    : null;
  return {
    capped,
    hasRoom: !why,
    why,
    orders,
    cents,
    salesToGo: capped ? rule.endsAtSales - sales : 0,
  };
};

module.exports = {
  LOT_SLOT,
  needsLotCode,
  outboundStampOf,
  returnStampStateOf,
  NEEDS_ANSWER,
  chargebackOf,
  isFrozenByChargeback,
  chargebackStage,
  ORDER_STATES,
  orderStateOf,
  TIMERS,
  nextTimerOf,
  needsCapeswapLabel,
  deliveryLockOf,
  weightAuditOf,
  sellerCapOf,
};
