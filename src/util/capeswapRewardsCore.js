/**
 * CapeSwap "the new 12 features", 12: CapeSwap Rewards. The rules and the math only, shared by
 * the server (which records and spends rewards) and the website (which shows them).
 *
 * MONEY RULE: Rewards stays off until the developer review is done (configNew12.js, "rewards").
 *
 * - Earning: a Premium member earns the rewards percent of an order's item price
 *   (config/configMoney.js, premiumRewardsPercent; a free account earns
 *   freeAccountRewardsPercent, which is 0) once the order completes, that is once the buyer
 *   can no longer report a problem. A Gold member earns nothing. An order that was cancelled or
 *   refunded earns nothing. One member earns at most the monthly cap
 *   (config/configHeroDropPremium.js, rewardsMonthlyCapUsd) in one month; a month is counted
 *   on the US Pacific clock, the same clock as the grand opening's days.
 * - Where it is kept: each earning is written on the order that earned it (the order's
 *   metadata, which only CapeSwap's server can write: the member can read it, never change it),
 *   and each use is a price line on the order that used it (only the server makes price lines).
 *   A member's balance is worked out from their own orders: earned minus used. An order still
 *   on its way counts as using its rewards, so the same rewards can't be spent twice; an order
 *   that is cancelled, refunded or whose payment ran out gives them back.
 * - Spending: money off an order at checkout, as one buyer-only line, paid by CapeSwap out of
 *   its own fee. Never more than the balance, never more than CapeSwap's fee on the order after
 *   any other discount (so the seller's payout never changes), and never so much that the
 *   order's total would fall under Stripe's smallest card charge.
 *
 * Every amount is in whole US cents. It is a plain "module.exports" file, so the server can read
 * it without a build step. Keep it free of React.
 */
const moneyCore = require('./capeswapMoneyCore');
const goldCore = require('./heroDropGoldCore');
const {
  COMPLETED_TRANSITIONS,
  CANCEL_OR_REFUND_TRANSITIONS,
  isCompletedOrder,
} = require('./capeswapSellerStatsCore');

// The buyer's "CapeSwap Rewards -$3.10" line. It lowers what the buyer pays only.
const LINE_ITEM_REWARDS = 'line-item/capeswap-rewards';
// On the order (its metadata): what the server noted when the order was paid for and, once it
// completed, what it earned
const METADATA_KEY = 'capeswapRewards';
// Rewards are kept and spent in US dollars only
const REWARDS_CURRENCY = 'USD';

// The price lines that hold the item price: the item itself, and a bundle's other items
const ITEM_LINE_CODES = ['line-item/item', 'line-item/offer'];
const BUNDLE_ITEM_PREFIX = 'line-item/bundle-item-';
// A seller's own offers (sale, code, bundle discount) lower the item price itself: the seller
// sells for less. CapeSwap's own offers (grand opening, creator code, Gold, Rewards) don't.
const SELLER_OFFER_LINES = [
  'line-item/shop-sale',
  'line-item/shop-code',
  'line-item/bundle-discount',
];

// The steps after which an order gives back the rewards it used: it was cancelled or refunded,
// or its payment ran out (nothing was charged)
const UNDONE_TRANSITIONS = [
  ...new Set([...CANCEL_OR_REFUND_TRANSITIONS, 'transition/operator-decline']),
];

const isWholeCents = value => Number.isInteger(value) && value >= 0;

/**
 * A price line's total in cents: its lineTotal when it has one (Sharetribe adds it), otherwise
 * its unit price times its quantity (a line the server is still making).
 *
 * @param {Object} line
 * @returns {number} whole cents, negative for a discount
 */
const lineAmountOf = line => {
  const total = Number(line?.lineTotal?.amount);
  if (line?.lineTotal && Number.isFinite(total)) {
    return Math.round(total);
  }
  const unit = Number(line?.unitPrice?.amount);
  const quantity = line?.quantity == null ? 1 : Number(line.quantity);
  return Number.isFinite(unit) && Number.isFinite(quantity) ? Math.round(unit * quantity) : 0;
};

const currencyOfLine = line => line?.lineTotal?.currency || line?.unitPrice?.currency || null;

const isBuyerLine = line =>
  !line?.reversal &&
  (!Array.isArray(line?.includeFor) || line.includeFor.includes('customer')) &&
  currencyOfLine(line) === REWARDS_CURRENCY;

const isItemLine = line =>
  ITEM_LINE_CODES.includes(line?.code) || `${line?.code || ''}`.startsWith(BUNDLE_ITEM_PREFIX);

/**
 * The item price the rewards are counted on, in cents: the items of the order (a bundle's too),
 * less a seller's own offer. Shipping, a protector and CapeSwap's own discounts are not part of
 * it. Only US dollar orders count.
 *
 * @param {Array<Object>} lineItems the order's price lines
 * @returns {number} whole cents
 */
const itemPriceInCents = lineItems => {
  const lines = (Array.isArray(lineItems) ? lineItems : []).filter(isBuyerLine);
  const items = lines.filter(isItemLine).reduce((sum, line) => sum + lineAmountOf(line), 0);
  const offers = lines
    .filter(line => SELLER_OFFER_LINES.includes(line.code))
    .reduce((sum, line) => sum + lineAmountOf(line), 0);
  return Math.max(0, items + offers);
};

/**
 * The rewards an order used, in cents (0 when it has no rewards line).
 *
 * @param {Array<Object>} lineItems
 * @returns {number} whole cents
 */
const rewardsUsedInCents = lineItems =>
  (Array.isArray(lineItems) ? lineItems : [])
    .filter(line => line?.code === LINE_ITEM_REWARDS && isBuyerLine(line))
    .reduce((sum, line) => sum + Math.abs(lineAmountOf(line)), 0);

const hasRewardsLine = lineItems => rewardsUsedInCents(lineItems) > 0;

const attributesOf = tx => tx?.attributes || {};

/**
 * Did this order end without the sale: cancelled, refunded, or its payment ran out?
 *
 * @param {Object} tx an order as Sharetribe sends it
 * @returns {boolean}
 */
const isUndone = tx => {
  const { lastTransition, transitions } = attributesOf(tx);
  const names = (Array.isArray(transitions) ? transitions : []).map(t => t?.transition);
  return [lastTransition, ...names].some(name => UNDONE_TRANSITIONS.includes(name));
};

/**
 * Has this order completed (the buyer can no longer report a problem), and was it never
 * cancelled or refunded?
 *
 * @param {Object} tx
 * @returns {boolean}
 */
// Money rule: rewards are earned once the order completed (fix round 2 keeps this as it was)
const isCompletedSale = tx => isCompletedOrder(tx) && !isUndone(tx);

const recordOf = metadata => {
  const record = metadata && typeof metadata === 'object' ? metadata[METADATA_KEY] : null;
  return record && typeof record === 'object' && !Array.isArray(record) ? record : null;
};

/**
 * What the server noted about the buyer when the order was paid for: { premium, gold }, or
 * null when nothing was noted.
 *
 * @param {Object?} metadata the order's metadata
 * @returns {{ premium: boolean, gold: boolean }|null}
 */
const paymentNoteOf = metadata => {
  const record = recordOf(metadata);
  return record && typeof record.premium === 'boolean' && typeof record.gold === 'boolean'
    ? { premium: record.premium, gold: record.gold }
    : null;
};

/**
 * What a completed order earned: { earnedCents, month }, or null while nothing is recorded.
 *
 * @param {Object?} metadata the order's metadata
 * @returns {{ earnedCents: number, month: string|null }|null}
 */
const earningOf = metadata => {
  const record = recordOf(metadata);
  return record && isWholeCents(record.earnedCents)
    ? {
        earnedCents: record.earnedCents,
        month: typeof record.month === 'string' ? record.month : null,
      }
    : null;
};

/**
 * The month a moment falls in, on a clock: '2027-01'.
 *
 * @param {number|string|Date} at the moment
 * @param {string} timeZone for example 'America/Los_Angeles'
 * @returns {string|null}
 */
const monthOf = (at, timeZone) => {
  const time = at instanceof Date ? at.getTime() : typeof at === 'string' ? Date.parse(at) : at;
  if (!Number.isFinite(time)) {
    return null;
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(new Date(time));
    const year = parts.find(p => p.type === 'year')?.value;
    const month = parts.find(p => p.type === 'month')?.value;
    return year && month ? `${year}-${month}` : null;
  } catch (e) {
    return null;
  }
};

/**
 * When the order completed (its "completed" step), as ISO text, or null.
 *
 * @param {Object} tx
 * @returns {string|null}
 */
const completedAtOf = tx => {
  const steps = Array.isArray(attributesOf(tx).transitions) ? attributesOf(tx).transitions : [];
  const step = steps.find(s => COMPLETED_TRANSITIONS.includes(s?.transition));
  const time = step?.createdAt ? new Date(step.createdAt).getTime() : NaN;
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};

/**
 * Is this user a Premium member? The same rule as the website's isPremiumMember
 * (util/heroDropPremium.js): the "metadata" value only the marketplace owner can set, while
 * Premium is switched on.
 *
 * @param {Object?} user as Sharetribe sends it
 * @param {Object} premiumSettings config/configHeroDropPremium.js
 * @returns {boolean}
 */
const isPremiumUser = (user, premiumSettings) => {
  const key = premiumSettings?.memberMetadataKey;
  if (premiumSettings?.premiumOn !== true || typeof key !== 'string' || !key) {
    return false;
  }
  const value = user?.attributes?.profile?.metadata?.[key];
  return value === true || (typeof value === 'string' && value.trim().toLowerCase() === 'true');
};

/**
 * What counts for rewards about a member: { premium, gold }.
 *
 * @param {Object?} user as Sharetribe sends it
 * @param {Object} settings { premium, gold } settings files
 * @returns {{ premium: boolean, gold: boolean }}
 */
const memberStatusOf = (user, settings) => ({
  premium: isPremiumUser(user, settings.premium),
  gold: goldCore.isGoldMember(user, settings.gold),
});

/**
 * The most one member can earn in a month, in cents. A cap that can't be read means nothing
 * can be earned, so a typing mistake never pays out more.
 *
 * @param {Object} premiumSettings config/configHeroDropPremium.js
 * @returns {number} whole cents
 */
const monthlyCapInCents = premiumSettings => {
  const usd = premiumSettings?.rewardsMonthlyCapUsd;
  return typeof usd === 'number' && Number.isFinite(usd) && usd > 0 ? Math.round(usd * 100) : 0;
};

/**
 * What a completed order earns.
 *
 * @param {Object} params
 * @param {Array<Object>} params.lineItems the order's price lines
 * @param {{ premium: boolean, gold: boolean }} params.status the buyer, when they paid (or, if
 *   that wasn't noted, when the order completed)
 * @param {number} params.earnedThisMonthInCents what the member already earned that month
 * @param {Object} params.settings { money, premium } settings files
 * @returns {{ earnedCents: number, reason: string|null }} reason: 'gold', 'notPremium',
 *   'nothing' (no item price) or 'cap' (cut to the monthly cap); null when earned in full
 */
const earningFor = ({ lineItems, status, earnedThisMonthInCents, settings }) => {
  if (status?.gold === true) {
    return { earnedCents: 0, reason: 'gold' };
  }
  const isPremium = status?.premium === true;
  const full = moneyCore.rewardsInCents(settings.money, itemPriceInCents(lineItems), isPremium);
  if (full <= 0) {
    return { earnedCents: 0, reason: isPremium ? 'nothing' : 'notPremium' };
  }
  const already = isWholeCents(earnedThisMonthInCents) ? earnedThisMonthInCents : 0;
  const room = Math.max(0, monthlyCapInCents(settings.premium) - already);
  return full > room ? { earnedCents: room, reason: 'cap' } : { earnedCents: full, reason: null };
};

/**
 * A member's rewards, worked out from their own orders (as the buyer).
 *
 * @param {Array<Object>} transactions the member's orders, with lastTransition, transitions,
 *   lineItems and metadata
 * @param {Object?} options
 * @param {string?} options.month the month to count "earned this month" in, '2027-01'
 * @returns {{ earnedCents, usedCents, balanceCents, earnedThisMonthCents }}
 */
const balanceOf = (transactions, options = {}) => {
  const totals = (Array.isArray(transactions) ? transactions : []).reduce(
    (sum, tx) => {
      if (isUndone(tx)) {
        return sum;
      }
      const { lineItems, metadata } = attributesOf(tx);
      const earning = earningOf(metadata);
      const earned = earning ? earning.earnedCents : 0;
      return {
        earnedCents: sum.earnedCents + earned,
        usedCents: sum.usedCents + rewardsUsedInCents(lineItems),
        earnedThisMonthCents:
          sum.earnedThisMonthCents +
          (earning && options.month && earning.month === options.month ? earned : 0),
      };
    },
    { earnedCents: 0, usedCents: 0, earnedThisMonthCents: 0 }
  );
  return { ...totals, balanceCents: Math.max(0, totals.earnedCents - totals.usedCents) };
};

/**
 * What a member already earned in one month, from their orders.
 *
 * @param {Array<Object>} transactions
 * @param {string} month '2027-01'
 * @param {string?} leaveOutId an order not to count (the one being recorded)
 * @returns {number} whole cents
 */
const earnedInMonth = (transactions, month, leaveOutId) =>
  (Array.isArray(transactions) ? transactions : [])
    .filter(tx => {
      const id = tx?.id?.uuid || tx?.id;
      return !(leaveOutId && id === leaveOutId) && !isUndone(tx);
    })
    .reduce((sum, tx) => {
      const earning = earningOf(attributesOf(tx).metadata);
      return sum + (earning && earning.month === month ? earning.earnedCents : 0);
    }, 0);

/**
 * How much of the balance an order can use, in cents: never more than the balance, never more
 * than CapeSwap's fee on the order after any other discount (what the buyer pays minus what
 * the seller gets), and never so much that the buyer would pay less than Stripe's smallest
 * charge.
 *
 * @param {Object} params
 * @param {number} params.payinInCents what the buyer pays without rewards
 * @param {number} params.payoutInCents what the seller gets
 * @param {number} params.availableInCents the member's balance
 * @param {number} params.stripeMinimumInCents Stripe's smallest card charge
 * @returns {number} whole cents, 0 when nothing can be used
 */
const rewardsToUseInCents = ({
  payinInCents,
  payoutInCents,
  availableInCents,
  stripeMinimumInCents,
}) => {
  if (
    !Number.isInteger(payinInCents) ||
    !Number.isInteger(payoutInCents) ||
    !isWholeCents(availableInCents) ||
    !isWholeCents(stripeMinimumInCents)
  ) {
    return 0;
  }
  const fee = payinInCents - payoutInCents;
  const aboveMinimum = payinInCents - stripeMinimumInCents;
  return Math.max(0, Math.min(availableInCents, fee, aboveMinimum));
};

module.exports = {
  LINE_ITEM_REWARDS,
  METADATA_KEY,
  REWARDS_CURRENCY,
  SELLER_OFFER_LINES,
  UNDONE_TRANSITIONS,
  lineAmountOf,
  itemPriceInCents,
  rewardsUsedInCents,
  hasRewardsLine,
  isUndone,
  isCompletedSale,
  paymentNoteOf,
  earningOf,
  monthOf,
  completedAtOf,
  isPremiumUser,
  memberStatusOf,
  monthlyCapInCents,
  earningFor,
  balanceOf,
  earnedInMonth,
  rewardsToUseInCents,
};
