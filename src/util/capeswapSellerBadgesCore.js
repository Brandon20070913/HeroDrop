/**
 * CapeSwap trust rebuild (3-3): a seller's four numbers and six badges, worked out from their
 * orders and reviews. Shared by the server (the seller numbers job, which saves the result in
 * the seller's metadata as "sellerTrust") and the website (which only reads what was saved).
 *
 * Every rule and number is in src/config/configCapeSwapTrust.js (sellerBadges, sellerNumbers).
 *
 * The records each rule reads, all from Sharetribe's orders:
 * - Sales: CapeSwap's one rule (isSale in capeswapSellerStatsCore.js): delivered orders
 *   ("Waiting for review" or "Completed") never cancelled or refunded. The sales number, the
 *   "New seller" label, On Patrol, Team-Up and the "needs 5 sales" part of Truth Teller and
 *   Speedster all read it.
 * - % positive: the last 20 public reviews buyers wrote about the seller, 4 stars or more.
 * - Days to ship: business days from "confirm-payment" to "mark-delivered" (which the site
 *   calls "marked shipped"). There is no carrier tracking.
 * - Claims: "dispute" steps (opened by the buyer, or by CapeSwap) in the last 90 days.
 * - Truth Teller: claims whose reason is "Not as described" or (6-3) "Fake or bootleg", or
 *   that have no reason.
 * - ID verified: Stripe's answer, passed in by the server (null when it can't ask Stripe).
 *
 * A plain CommonJS file, so the server can read it without a build step.
 */
const settings = require('../config/configCapeSwapTrust');
const {
  PAID_TRANSITIONS,
  SHIPPED_TRANSITIONS,
  isSale,
  saleCountedAt,
} = require('./capeswapSellerStatsCore');

const DAY_MS = 24 * 60 * 60 * 1000;
const CLAIM_TRANSITIONS = [
  'transition/dispute',
  'transition/operator-dispute',
  // Launch basics Build 5: the same, after the carrier's tracking showed it delivered
  'transition/dispute-after-carrier-delivered',
  'transition/operator-dispute-after-carrier-delivered',
];
// The claims a buyer opened (the others CapeSwap opened)
const BUYER_CLAIM_TRANSITIONS = [
  'transition/dispute',
  'transition/dispute-after-carrier-delivered',
];
// The metadata key the job writes
const SELLER_TRUST_KEY = 'sellerTrust';

// Fix round 2, fix 4: the rule sentences that name orders say which orders they read ("paid
// orders", "shipped orders", "completed sales"). They moved to new keys, so words saved in the
// Console under the old keys can't bring the old sentences back. The badge pages and Ask
// CapeSwap both read the rule through this.
const SALE_RULE_BADGES = ['truth-teller', 'speedster', 'on-patrol'];
const sellerBadgeRuleKey = id =>
  SALE_RULE_BADGES.includes(id)
    ? `HeroDrop.sellerBadges.saleRule.${id}`
    : `HeroDrop.sellerBadges.rule.${id}`;

// The ID badge is called "ID checked" whether or not launch basics Build 3 is on (owner's choice,
// Dec 18 2026): its old name used a word CapeSwap never uses about sellers. The name says what
// it means, so it has no meaning line. The badge pages and Ask CapeSwap both read the name and
// the meaning through these.
const ID_BADGE_NAME_KEY = 'HeroDrop.launch.idChecked.name';
const sellerBadgeNameKey = (id, set = 'original') =>
  id === 'id-verified' ? ID_BADGE_NAME_KEY : `HeroDrop.sellerBadges.names.${set}.${id}`;
const sellerBadgeMeaningKey = id =>
  id === 'id-verified' ? null : `HeroDrop.sellerBadges.meaning.${id}`;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;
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

// ================ Business days ================ //

const dayFormats = {};
const dayFormatOf = timeZone => {
  if (!dayFormats[timeZone]) {
    dayFormats[timeZone] = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  }
  return dayFormats[timeZone];
};

// The calendar day a moment falls on in the time zone, as a UTC midnight time
const localDayOf = (ms, timeZone) => {
  const parts = dayFormatOf(timeZone)
    .formatToParts(new Date(ms))
    .reduce((acc, p) => ({ ...acc, [p.type]: p.value }), {});
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
};

/**
 * Business days (Monday to Friday) after the day of the payment, up to and including the day
 * it was marked shipped, in the time zone. Shipped the same day: 0. Paid Friday, shipped
 * Monday: 1. No holidays.
 *
 * @param {number} paidAt milliseconds
 * @param {number} shippedAt milliseconds
 * @param {string} timeZone for example 'America/New_York'
 * @returns {number}
 */
const businessDaysBetween = (paidAt, shippedAt, timeZone) => {
  const start = localDayOf(paidAt, timeZone);
  const end = localDayOf(shippedAt, timeZone);
  let days = 0;
  // A safety stop at about a year
  for (let day = start + DAY_MS, n = 0; day <= end && n < 400; day += DAY_MS, n += 1) {
    const weekday = new Date(day).getUTCDay();
    if (weekday !== 0 && weekday !== 6) {
      days += 1;
    }
  }
  return days;
};

// ================ The numbers ================ //

const round1 = n => Math.round(n * 10) / 10;

/**
 * The paid orders, newest payment first: { tx, paidAt }.
 */
const paidOrdersOf = txs =>
  (Array.isArray(txs) ? txs : [])
    .map(tx => ({ tx, paidAt: timeOf(firstStep(tx, PAID_TRANSITIONS)) }))
    .filter(o => o.paidAt != null)
    .sort((a, b) => b.paidAt - a.paidAt);

/**
 * Is this claim "not as described"? Its reason says so (or, 6-3, "Fake or bootleg"), or it has
 * none (an older claim, or one CapeSwap opened), so a claim never slips through.
 */
const isNotAsDescribedClaim = tx => {
  const step = firstStep(tx, CLAIM_TRANSITIONS);
  if (!step) {
    return false;
  }
  const reason = attributesOf(tx).protectedData?.disputeReasonType;
  const known = (settings.claimReasons || []).includes(reason);
  return (
    !BUYER_CLAIM_TRANSITIONS.includes(step.transition) ||
    !known ||
    reason === settings.notAsDescribedReason ||
    (!!settings.fakeReason && reason === settings.fakeReason)
  );
};

/**
 * The public reviews buyers wrote about the seller, newest first.
 */
const sellerReviewsOf = (reviews, sellerId) =>
  (Array.isArray(reviews) ? reviews : [])
    .filter(r => {
      const a = r?.attributes || {};
      const subject = idOf(r?.relationships?.subject?.data?.id);
      const isPublic = a.state == null || a.state === 'public';
      const isRating = Number.isInteger(a.rating) && a.rating >= 1 && a.rating <= 5;
      return (
        a.type === 'ofProvider' &&
        isPublic &&
        a.deleted !== true &&
        isRating &&
        (!sellerId || !subject || subject === sellerId)
      );
    })
    .sort((a, b) => new Date(b.attributes.createdAt) - new Date(a.attributes.createdAt));

/**
 * The seller's four numbers and the facts the badges need.
 *
 * @param {Array<Object>} txs every order the seller sold (attributes.transitions,
 *   attributes.protectedData, relationships.customer)
 * @param {Array<Object>} reviews the reviews on those orders
 * @param {Object} options
 * @param {string?} options.sellerId
 * @param {number} options.now milliseconds
 * @returns {Object}
 */
const sellerNumbersOf = (txs, reviews, options) => {
  const { sellerId, now } = options;
  const numbers = settings.sellerNumbers;
  const badges = settings.sellerBadges;
  const all = Array.isArray(txs) ? txs : [];

  const successful = all.filter(isSale);
  const paid = paidOrdersOf(all);

  // % positive, of the last 20 public reviews
  const sellerReviews = sellerReviewsOf(reviews, sellerId);
  const lastReviews = sellerReviews.slice(0, numbers.positiveLastReviews);
  const positive = lastReviews.filter(r => r.attributes.rating >= numbers.positiveMinRating);
  const positivePercent =
    lastReviews.length > 0 ? Math.round((positive.length / lastReviews.length) * 100) : null;

  // Days to ship, in business days, over the last 20 shipped sales
  const shipped = paid
    .map(o => ({ ...o, shippedAt: timeOf(firstStep(o.tx, SHIPPED_TRANSITIONS)) }))
    .filter(o => o.shippedAt != null && o.shippedAt >= o.paidAt)
    .sort((a, b) => b.shippedAt - a.shippedAt)
    .slice(0, numbers.shipLastOrders);
  const shipDays =
    shipped.length > 0
      ? round1(
          shipped.reduce(
            (sum, o) =>
              sum + businessDaysBetween(o.paidAt, o.shippedAt, numbers.businessDayTimeZone),
            0
          ) / shipped.length
        )
      : null;

  // Claims opened in the last 90 days
  const claimsSince = now - numbers.claimsDays * DAY_MS;
  const claims90 = all.filter(tx => {
    const opened = timeOf(firstStep(tx, CLAIM_TRANSITIONS));
    return opened != null && opened >= claimsSince && opened <= now;
  }).length;

  // Truth Teller: "not as described" claims on the last 20 paid orders (including the ones a
  // claim later refunded, so a refund never hides a claim)
  const notAsDescribed = paid
    .slice(0, badges.truthTellerLastSales)
    .filter(o => isNotAsDescribedClaim(o.tx)).length;

  // On Patrol: sales (isSale) counted in the last 30 days, from the day each order was delivered.
  // (Before fix round 2 it counted paid orders, so a seller could show "0 sales" and On Patrol.)
  const patrolSince = now - badges.onPatrolDays * DAY_MS;
  const recentSales = successful.filter(tx => {
    const at = saleCountedAt(tx);
    return at != null && at >= patrolSince && at <= now;
  }).length;

  // Team-Up: buyers with 2 or more sales from this seller
  const ordersByBuyer = successful.reduce((acc, tx) => {
    const buyer = idOf(tx?.relationships?.customer?.data?.id);
    return buyer ? { ...acc, [buyer]: (acc[buyer] || 0) + 1 } : acc;
  }, {});
  const repeatBuyers = Object.values(ordersByBuyer).filter(n => n >= 2).length;

  return {
    sales: successful.length,
    positivePercent,
    positiveCount: positive.length,
    positiveOf: lastReviews.length,
    reviewCount: sellerReviews.length,
    shipDays,
    shipOrders: shipped.length,
    claims90,
    notAsDescribed,
    recentSales,
    repeatBuyers,
  };
};

// ================ The badges ================ //

const earned = () => ({ earned: true, have: null, need: null, note: null });
const missing = (have, need, note) => ({ earned: false, have, need, note });

/**
 * Which badges the numbers earn, and how far along the others are.
 *
 * Each badge: { earned, have, need, note }. "have" and "need" are the progress ("19 of 20");
 * "note" says what is missing: sales, claim, unchecked, not-verified, no-shipped, slow,
 * recent-sales, reviews, percent, repeat-buyers.
 *
 * @param {Object} n from sellerNumbersOf
 * @param {boolean|null} idVerified Stripe's answer, or null when it couldn't be asked
 * @returns {Object} { <badge ID>: { earned, have, need, note } }
 */
const badgesOf = (n, idVerified) => {
  const b = settings.sellerBadges;
  const enoughSales = n.sales >= b.minCompletedSales;
  const result = {
    'truth-teller': !enoughSales
      ? missing(n.sales, b.minCompletedSales, 'sales')
      : n.notAsDescribed > 0
      ? missing(n.notAsDescribed, 0, 'claim')
      : earned(),
    'id-verified':
      idVerified === true
        ? earned()
        : missing(null, null, idVerified === false ? 'not-verified' : 'unchecked'),
    speedster: !enoughSales
      ? missing(n.sales, b.minCompletedSales, 'sales')
      : n.shipDays == null
      ? missing(null, null, 'no-shipped')
      : n.shipDays > b.speedsterMaxBusinessDays
      ? missing(n.shipDays, b.speedsterMaxBusinessDays, 'slow')
      : earned(),
    'on-patrol':
      n.recentSales >= b.onPatrolSales
        ? earned()
        : missing(n.recentSales, b.onPatrolSales, 'recent-sales'),
    'fan-favorite':
      n.reviewCount < b.fanFavoriteMinReviews
        ? missing(n.reviewCount, b.fanFavoriteMinReviews, 'reviews')
        : n.positiveOf === 0 ||
          n.positiveCount * 100 < b.fanFavoriteMinPositivePercent * n.positiveOf
        ? missing(n.positivePercent, b.fanFavoriteMinPositivePercent, 'percent')
        : earned(),
    'team-up':
      n.repeatBuyers >= b.teamUpRepeatBuyers
        ? earned()
        : missing(n.repeatBuyers, b.teamUpRepeatBuyers, 'repeat-buyers'),
  };
  return b.order.reduce((acc, id) => ({ ...acc, [id]: result[id] }), {});
};

/**
 * What the job saves in the seller's metadata as "sellerTrust".
 *
 * @param {Array<Object>} txs
 * @param {Array<Object>} reviews
 * @param {Object} options { sellerId, now (milliseconds), idVerified (true, false or null) }
 * @returns {Object} { sales, positivePercent, positiveOf, reviewCount, shipDays, shipOrders,
 *   claims90, newSeller, badges }
 */
const sellerTrustOf = (txs, reviews, options) => {
  const n = sellerNumbersOf(txs, reviews, options);
  return {
    sales: n.sales,
    positivePercent: n.positivePercent,
    positiveOf: n.positiveOf,
    reviewCount: n.reviewCount,
    shipDays: n.shipDays,
    shipOrders: n.shipOrders,
    claims90: n.claims90,
    newSeller: n.sales < settings.sellerBadges.newSellerUntilSales,
    badges: badgesOf(n, options.idVerified ?? null),
  };
};

/**
 * Stripe's connected account: has Stripe verified the person's identity? For a person, Stripe
 * says so itself; for a company, when payouts are on and Stripe asks for no identity document.
 *
 * @param {Object?} account the account as Stripe's API sends it
 * @returns {boolean}
 */
const isStripeIdentityVerified = account => {
  if (!account || typeof account !== 'object') {
    return false;
  }
  if (account.individual) {
    return account.individual?.verification?.status === 'verified';
  }
  const req = account.requirements || {};
  const due = [
    ...(req.currently_due || []),
    ...(req.past_due || []),
    ...(req.pending_verification || []),
  ];
  return account.payouts_enabled === true && !due.some(field => /verification/.test(field));
};

/**
 * CapeSwap launch basics, Build 3 ("ID checked"): has the seller finished their Stripe payout
 * setup? Stripe has everything it asked for (details_submitted), payouts are on, and nothing is
 * due, overdue or still being checked.
 *
 * @param {Object?} account the account as Stripe's API sends it
 * @returns {boolean}
 */
const isPayoutSetupFinished = account => {
  if (!account || typeof account !== 'object') {
    return false;
  }
  const req = account.requirements || {};
  const open = [
    ...(req.currently_due || []),
    ...(req.past_due || []),
    ...(req.pending_verification || []),
  ];
  return (
    account.details_submitted === true &&
    account.payouts_enabled === true &&
    open.length === 0 &&
    !req.disabled_reason
  );
};

module.exports = {
  SELLER_TRUST_KEY,
  sellerBadgeRuleKey,
  sellerBadgeNameKey,
  sellerBadgeMeaningKey,
  CLAIM_TRANSITIONS,
  businessDaysBetween,
  isNotAsDescribedClaim,
  sellerReviewsOf,
  sellerNumbersOf,
  badgesOf,
  sellerTrustOf,
  isStripeIdentityVerified,
  isPayoutSetupFinished,
};
