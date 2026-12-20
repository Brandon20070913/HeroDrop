/**
 * CapeSwap trust rebuild (6-2): a buyer's five badges, worked out from their orders. Shared by
 * the server (the seller numbers job, which also counts buyers) and the website (which only
 * reads what was saved).
 *
 * Only whether each badge is held is saved, in the user's metadata as "buyerBadges":
 * { 'good-citizen': true, 'lightning-hands': false, ... }. The counts and the amount below are
 * worked out on the server and thrown away. Nothing here is ever sent to a browser.
 *
 * Every rule and number is in src/config/configCapeSwapTrust.js (buyerBadges).
 *
 * The records each rule reads, all from Sharetribe's orders where the member is the buyer:
 * - Orders: completed orders never cancelled or refunded (the same rule as a seller's sale).
 * - Failed deal: an accepted offer the buyer did not pay in its 24 hours ("expire-offer-hold",
 *   "expire-offer-payment"), which the Buyer rules count as one failed deal.
 *   A checkout that was started and never paid ("expire-payment": a declined card, a closed
 *   page, a wallet payment that did not go through) is NOT one (pre-launch fix 1): it is an
 *   unfinished checkout, and it costs the buyer nothing. The same for a Klarna payment nobody
 *   finished ("expire-klarna-payment").
 * - Denied claim: a claim the buyer opened ("dispute") that ended with
 *   "mark-received-from-disputed" (CapeSwap paid the seller).
 * - Quick to confirm: the buyer's own "mark-received" (or "mark-received-from-purchased"),
 *   counted from "mark-delivered" (the seller's "shipped" click). There is no delivery time.
 * - Reviewed: the order has the buyer's review step ("review-1-by-customer" or "-2-").
 * - Paid: "confirm-payment", with the order's payinTotal (what the buyer paid).
 *
 * A plain CommonJS file, so the server can read it without a build step.
 */
const settings = require('../config/configCapeSwapTrust');
const {
  PAID_TRANSITIONS,
  SHIPPED_TRANSITIONS,
  CANCEL_OR_REFUND_TRANSITIONS,
  COMPLETED_TRANSITIONS,
  isSuccessfulSale,
} = require('./capeswapSellerStatsCore');

const DAY_MS = 24 * 60 * 60 * 1000;
// The metadata key the job writes
const BUYER_BADGES_KEY = 'buyerBadges';

// CapeSwap offers (Build 6): an accepted offer that was not paid in its 24 hours.
// (Pre-launch fix 1: an unfinished checkout, "expire-payment" or "expire-klarna-payment", is
// not here any more. See src/util/capeswapUnfinishedCheckouts.js.)
const FAILED_DEAL_TRANSITIONS = ['transition/expire-offer-hold', 'transition/expire-offer-payment'];
const BUYER_CLAIM_TRANSITION = 'transition/dispute';
// Launch basics Build 5: a buyer's claim after the carrier's tracking showed it delivered
const BUYER_CLAIM_TRANSITIONS = [
  BUYER_CLAIM_TRANSITION,
  'transition/dispute-after-carrier-delivered',
];
const CLAIM_DENIED_TRANSITIONS = [
  'transition/mark-received-from-disputed',
  // Sealed item protection (ext/sealed-protection): the claim closed for the seller (the return
  // was not sent in time, or CapeSwap denied it after the return)
  'transition/expire-return-shipping',
  'transition/operator-deny-after-return',
];
const BUYER_RECEIVED_TRANSITIONS = [
  'transition/mark-received',
  'transition/mark-received-from-purchased',
  'transition/mark-received-after-carrier-delivered',
];
const RECEIVED_TRANSITIONS = [
  ...BUYER_RECEIVED_TRANSITIONS,
  'transition/auto-mark-received',
  'transition/auto-mark-received-after-carrier-delivered',
  'transition/mark-received-from-disputed',
  // Sealed item protection (ext/sealed-protection): the claim closed for the seller (the return
  // was not sent in time, or CapeSwap denied it after the return)
  'transition/expire-return-shipping',
  'transition/operator-deny-after-return',
];
const BUYER_REVIEW_TRANSITIONS = [
  'transition/review-1-by-customer',
  'transition/review-2-by-customer',
];

const attributesOf = tx => tx?.attributes || tx || {};
const stepsOf = tx => {
  const steps = attributesOf(tx).transitions;
  return Array.isArray(steps) ? steps : [];
};
const timeOf = step => {
  const time = step ? new Date(step.createdAt).getTime() : NaN;
  return Number.isFinite(time) ? time : null;
};
const firstStep = (tx, names) => stepsOf(tx).find(s => names.includes(s?.transition)) || null;
const hasStep = (tx, names) => !!firstStep(tx, names);

const isCancelledOrRefunded = tx =>
  stepsOf(tx).some(
    s =>
      typeof s?.transition === 'string' &&
      !COMPLETED_TRANSITIONS.includes(s.transition) &&
      (CANCEL_OR_REFUND_TRANSITIONS.includes(s.transition) || /cancel|refund/.test(s.transition))
  );

// What the buyer paid, in cents, when it is in US dollars
const paidUsdCentsOf = tx => {
  const { amount, currency } = attributesOf(tx).payinTotal || {};
  return currency === 'USD' && Number.isInteger(amount) && amount > 0 ? amount : 0;
};

/**
 * The completed orders, newest first: { tx, doneAt } (when the order was received or, without
 * that step, completed).
 */
const completedOrdersOf = txs =>
  (Array.isArray(txs) ? txs : [])
    .filter(isSuccessfulSale)
    .map(tx => ({
      tx,
      doneAt:
        timeOf(firstStep(tx, RECEIVED_TRANSITIONS)) ?? timeOf(firstStep(tx, COMPLETED_TRANSITIONS)),
    }))
    .sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));

/**
 * Did the buyer mark this order received themselves, within the days after "shipped"?
 */
const isQuickConfirm = (tx, maxDays) => {
  const received = firstStep(tx, BUYER_RECEIVED_TRANSITIONS);
  if (!received) {
    return false;
  }
  const shippedAt = timeOf(firstStep(tx, SHIPPED_TRANSITIONS));
  const receivedAt = timeOf(received);
  // Marked received before the seller marked it shipped: as quick as it gets
  if (shippedAt == null || receivedAt == null) {
    return received.transition === 'transition/mark-received-from-purchased';
  }
  return receivedAt - shippedAt <= maxDays * DAY_MS;
};

/**
 * The buyer's counts the badges need. Server only: these are never saved or shown.
 *
 * @param {Array<Object>} txs every order the member bought (attributes.transitions,
 *   attributes.payinTotal)
 * @param {Object} options
 * @param {number} options.now milliseconds
 * @returns {Object} { orders, failedDeals, deniedClaims, cleanRecord, quickConfirms,
 *   quickOf, recentOrders, spentCents, reviewedOfLast, lastOf, ordersSince(days) }
 */
const buyerNumbersOf = (txs, options) => {
  const { now } = options;
  const b = settings.buyerBadges;
  const all = Array.isArray(txs) ? txs : [];
  const completed = completedOrdersOf(all);
  const within = (time, days) => time != null && time >= now - days * DAY_MS && time <= now;

  // A clean record: no failed deal and no denied claim in the last 365 days
  const failedDeals = all.filter(tx =>
    within(timeOf(firstStep(tx, FAILED_DEAL_TRANSITIONS)), b.cleanRecordDays)
  ).length;
  const deniedClaims = all.filter(
    tx =>
      hasStep(tx, BUYER_CLAIM_TRANSITIONS) &&
      within(timeOf(firstStep(tx, CLAIM_DENIED_TRANSITIONS)), b.cleanRecordDays)
  ).length;

  // Quick to confirm, on the last 10 orders
  const lastQuick = completed.slice(0, b.lightningHandsLastOrders);
  const quickConfirms = lastQuick.filter(o => isQuickConfirm(o.tx, b.lightningHandsMaxDays)).length;

  // Paid recently and not cancelled or refunded
  const paidWithin = days =>
    all.filter(
      tx => within(timeOf(firstStep(tx, PAID_TRANSITIONS)), days) && !isCancelledOrRefunded(tx)
    );
  const recentOrders = paidWithin(b.completionistDays).length;
  const spentCents = paidWithin(b.bigSpenderDays).reduce((sum, tx) => sum + paidUsdCentsOf(tx), 0);

  // Reviewed, of the last 10 orders
  const lastReview = completed.slice(0, b.eyewitnessLastOrders);
  const reviewedOfLast = lastReview.filter(o => hasStep(o.tx, BUYER_REVIEW_TRANSITIONS)).length;

  return {
    orders: completed.length,
    failedDeals,
    deniedClaims,
    cleanRecord: failedDeals === 0 && deniedClaims === 0,
    quickConfirms,
    quickOf: lastQuick.length,
    recentOrders,
    spentCents,
    reviewedOfLast,
    lastOf: lastReview.length,
    // Completed orders received in the last N days (ranks)
    ordersSince: days => completed.filter(o => within(o.doneAt, days)).length,
  };
};

/**
 * Which badges the buyer holds: true or false for each, in the config's order.
 *
 * @param {Object} n from buyerNumbersOf
 * @returns {Object} { <badge ID>: boolean }
 */
const buyerBadgesOf = n => {
  const b = settings.buyerBadges;
  const result = {
    'good-citizen': n.orders >= b.goodCitizenMinOrders && n.cleanRecord,
    'lightning-hands':
      n.quickOf >= b.lightningHandsLastOrders && n.quickConfirms >= b.lightningHandsLastOrders,
    completionist: n.recentOrders >= b.completionistOrders,
    'billionaire-by-day': n.spentCents >= b.bigSpenderMinUsd * 100,
    eyewitness: n.reviewedOfLast >= b.eyewitnessMinReviewed,
  };
  return b.order.reduce((acc, id) => ({ ...acc, [id]: result[id] === true }), {});
};

/**
 * What the job saves in the user's metadata as "buyerBadges": only true or false per badge.
 *
 * @param {Array<Object>} txs
 * @param {Object} options { now (milliseconds) }
 * @returns {Object} { <badge ID>: boolean }
 */
const buyerBadgesFromOrders = (txs, options) => buyerBadgesOf(buyerNumbersOf(txs, options));

module.exports = {
  BUYER_BADGES_KEY,
  FAILED_DEAL_TRANSITIONS,
  RECEIVED_TRANSITIONS,
  BUYER_REVIEW_TRANSITIONS,
  CLAIM_DENIED_TRANSITIONS,
  buyerNumbersOf,
  buyerBadgesOf,
  buyerBadgesFromOrders,
};
