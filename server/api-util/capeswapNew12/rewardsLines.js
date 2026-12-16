/**
 * CapeSwap "the new 12 features", 12: the "CapeSwap Rewards" price line of an order.
 *
 * MONEY RULE: only made while Rewards is switched on (configNew12.js, NEW12_REWARDS_ENABLED),
 * and only when the server itself worked out the buyer's balance (rewards.js). Nothing the
 * browser sends sets the amount: the browser only asks "use my rewards".
 *
 * The line lowers what the buyer pays only ("customer" side, like the Gold savings line), so
 * what the seller gets never changes. CapeSwap pays it out of its own fee: it is never more
 * than CapeSwap's fee left on the order after any other discount, never more than the
 * balance, and the order's total never falls under Stripe's smallest charge. The rules are in
 * src/util/capeswapRewardsCore.js.
 */
const { types } = require('sharetribe-flex-sdk');
const configNew12 = require('../../../src/config/configNew12');
const core = require('../../../src/util/capeswapRewardsCore');
const { calculateTotalForCustomer, calculateTotalForProvider } = require('../lineItemHelpers');

const { Money } = types;

const rewardsFeature = () => configNew12.features.find(f => f.id === 'rewards') || {};

// Stripe's smallest card charge in US cents (configNew12.js). Unreadable: nothing is used.
const stripeMinimumInCents = (feature = rewardsFeature()) =>
  Number.isInteger(feature.stripeMinimumChargeCents) && feature.stripeMinimumChargeCents >= 0
    ? feature.stripeMinimumChargeCents
    : null;

/**
 * The rewards line for an order, or no line.
 *
 * @param {Array<Object>} lineItems the order's lines, every other discount included
 * @param {string} currency the order's currency (rewards are US dollars only)
 * @param {number} availableInCents the buyer's balance, worked out by the server
 * @param {Object?} options { stripeMinimumInCents } for tests
 * @returns {Array<Object>} no line or one line
 */
const rewardsLineItems = (lineItems, currency, availableInCents, options = {}) => {
  const minimum =
    options.stripeMinimumInCents === undefined
      ? stripeMinimumInCents()
      : options.stripeMinimumInCents;
  if (currency !== core.REWARDS_CURRENCY || minimum === null || !(availableInCents > 0)) {
    return [];
  }
  const payin = calculateTotalForCustomer(lineItems).amount;
  const payout = calculateTotalForProvider(lineItems).amount;
  const amount = core.rewardsToUseInCents({
    payinInCents: payin,
    payoutInCents: payout,
    availableInCents,
    stripeMinimumInCents: minimum,
  });
  if (amount <= 0) {
    return [];
  }
  const line = {
    code: core.LINE_ITEM_REWARDS,
    unitPrice: new Money(amount, currency),
    quantity: -1,
    includeFor: ['customer'],
  };
  // A safety check that can only fail if the rules above were broken: the seller's money is
  // the same, the buyer pays at least that and at least Stripe's smallest charge
  const all = [...lineItems, line];
  const newPayin = calculateTotalForCustomer(all).amount;
  const newPayout = calculateTotalForProvider(all).amount;
  return newPayout === payout && newPayin >= newPayout && newPayin >= minimum ? [line] : [];
};

module.exports = { rewardsLineItems, stripeMinimumInCents };
