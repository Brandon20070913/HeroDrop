/**
 * CapeSwap trust rebuild (6-3): a member's rank, Rookie, Hero or Legend, from the last 12
 * months. Shared by the server (the seller numbers job, which saves it in the member's metadata
 * as "rank") and the website (which only reads what was saved).
 *
 * Saved: { level, seller, buyer }. "level" is the higher of the two (owner's OK, 2026-12-10);
 * "seller" and "buyer" say which side earned it, so the Hall of Fame lists a buyer only with
 * their own OK. No count, % or amount is saved.
 *
 * Every rule and number is in src/config/configCapeSwapTrust.js (ranks).
 *
 * A plain CommonJS file, so the server can read it without a build step.
 */
const settings = require('../config/configCapeSwapTrust');
const { COMPLETED_TRANSITIONS, isSuccessfulSale } = require('./capeswapSellerStatsCore');
const { sellerReviewsOf } = require('./capeswapSellerBadgesCore');
const { buyerNumbersOf } = require('./capeswapBuyerBadgesCore');

const DAY_MS = 24 * 60 * 60 * 1000;
// The metadata key the job writes
const RANK_KEY = 'rank';
const ROOKIE = 'rookie';
const HERO = 'hero';
const LEGEND = 'legend';

// A buyer's claim (Launch basics Build 5 adds the one after the carrier's tracking showed it
// delivered)
const BUYER_CLAIM_TRANSITIONS = [
  'transition/dispute',
  'transition/dispute-after-carrier-delivered',
];
const REFUNDED_FROM_CLAIM_TRANSITIONS = [
  'transition/cancel-from-disputed',
  'transition/auto-cancel-from-disputed',
  // Sealed item protection (ext/sealed-protection): refunded after the return check
  'transition/refund-after-return-check',
  'transition/auto-refund-after-return-check',
  'transition/operator-refund-after-return',
  'transition/auto-refund-from-return-review',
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

const rankOrder = () => settings.ranks?.order || [ROOKIE, HERO, LEGEND];

/**
 * The higher of two ranks
 */
const higherRank = (a, b) => {
  const order = rankOrder();
  return order.indexOf(b) > order.indexOf(a) ? b : a;
};

/**
 * Is this a "Fake or bootleg" claim that ended in a refund?
 */
const isConfirmedFake = tx =>
  !!firstStep(tx, BUYER_CLAIM_TRANSITIONS) &&
  attributesOf(tx).protectedData?.disputeReasonType === settings.fakeReason &&
  !!firstStep(tx, REFUNDED_FROM_CLAIM_TRANSITIONS);

/**
 * The seller's numbers for a rank, over the last 12 months. Server only: never saved.
 *
 * @param {Array<Object>} txs every order the member sold
 * @param {Array<Object>} reviews the reviews on those orders
 * @param {Object} options { sellerId, now (milliseconds) }
 * @returns {Object} { sales, positiveCount, positiveOf, confirmedFakes }
 */
const sellerRankNumbersOf = (txs, reviews, options) => {
  const { sellerId, now } = options;
  const since = now - (settings.ranks?.days || 365) * DAY_MS;
  const within = time => time != null && time >= since && time <= now;
  const all = Array.isArray(txs) ? txs : [];

  // Sales completed in the last 12 months (an order read without its completion step counts
  // from its last step)
  const sales = all.filter(tx => {
    if (!isSuccessfulSale(tx)) {
      return false;
    }
    const completed = timeOf(firstStep(tx, COMPLETED_TRANSITIONS));
    const last = new Date(attributesOf(tx).lastTransitionedAt).getTime();
    return within(completed ?? (Number.isFinite(last) ? last : null));
  }).length;

  // % positive of the reviews written in the last 12 months
  const minRating = settings.sellerNumbers?.positiveMinRating || 4;
  const recentReviews = sellerReviewsOf(reviews, sellerId).filter(r =>
    within(new Date(r.attributes.createdAt).getTime())
  );
  const positiveCount = recentReviews.filter(r => r.attributes.rating >= minRating).length;

  const confirmedFakes = all.filter(
    tx => isConfirmedFake(tx) && within(timeOf(firstStep(tx, REFUNDED_FROM_CLAIM_TRANSITIONS)))
  ).length;

  return { sales, positiveCount, positiveOf: recentReviews.length, confirmedFakes };
};

const atLeastPercent = (count, of, percent) => of > 0 && count * 100 >= percent * of;

/**
 * Rookie, Hero or Legend as a seller
 *
 * @param {Object} n from sellerRankNumbersOf
 * @returns {string}
 */
const sellerRankOf = n => {
  const { hero, legend } = settings.ranks;
  if (
    n.sales >= legend.sellerSales &&
    atLeastPercent(n.positiveCount, n.positiveOf, legend.sellerMinPositivePercent) &&
    n.confirmedFakes <= legend.sellerMaxConfirmedFakes
  ) {
    return LEGEND;
  }
  if (
    n.sales >= hero.sellerSales &&
    atLeastPercent(n.positiveCount, n.positiveOf, hero.sellerMinPositivePercent)
  ) {
    return HERO;
  }
  return ROOKIE;
};

/**
 * Rookie, Hero or Legend as a buyer: orders in the last 12 months and a clean record
 *
 * @param {Array<Object>} boughtTxs every order the member bought
 * @param {number} now milliseconds
 * @returns {string}
 */
const buyerRankOf = (boughtTxs, now) => {
  const { hero, legend, days = 365 } = settings.ranks;
  const b = buyerNumbersOf(boughtTxs, { now });
  const orders = b.ordersSince(days);
  if (b.cleanRecord && orders >= legend.buyerOrders) {
    return LEGEND;
  }
  if (b.cleanRecord && orders >= hero.buyerOrders) {
    return HERO;
  }
  return ROOKIE;
};

/**
 * What the job saves in the member's metadata as "rank".
 *
 * @param {Object} params
 * @param {Array<Object>} params.soldTxs orders the member sold
 * @param {Array<Object>} params.reviews the reviews on those orders
 * @param {Array<Object>} params.boughtTxs orders the member bought
 * @param {string?} params.sellerId
 * @param {number} params.now milliseconds
 * @returns {Object} { level, seller, buyer }
 */
const rankFromOrders = ({ soldTxs, reviews, boughtTxs, sellerId, now }) => {
  const seller = sellerRankOf(sellerRankNumbersOf(soldTxs, reviews, { sellerId, now }));
  const buyer = buyerRankOf(boughtTxs, now);
  return { level: higherRank(seller, buyer), seller, buyer };
};

module.exports = {
  RANK_KEY,
  ROOKIE,
  HERO,
  LEGEND,
  higherRank,
  isConfirmedFake,
  sellerRankNumbersOf,
  sellerRankOf,
  buyerRankOf,
  rankFromOrders,
};
