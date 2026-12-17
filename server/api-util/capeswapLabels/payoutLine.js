/**
 * CapeSwap labels, seller pays (December 16, 2026): what a seller owes for CapeSwap labels comes
 * out of their next sale (Brandon chose this, LABELS-PAYOUT-PLAN.md).
 *
 * MONEY RULE: only while CAPESWAP_LABELS_ENABLED and CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED are
 * both on, and only on a buyer's real payment request (never a price preview). The amount is
 * worked out by this server from the seller's own sales (owed.js); nothing the browser sends
 * sets it.
 *
 * The line is on the seller's side only ("provider"), so the buyer pays exactly what they were
 * shown. It lowers what the seller gets on this order by what they owe, never by more than the
 * order pays them less 1 cent (Stripe can't pay out $0). What's left stays owed and comes out
 * of a later sale. If the order is cancelled or refunded, Sharetribe reverses the line too, and
 * the amount is owed again.
 *
 * While one of the seller's orders is being made, their next one waits (a lock), so two orders
 * at once can't both take the same amount.
 */
const { types } = require('sharetribe-flex-sdk');
const configLabels = require('../../../src/config/configCapeSwapLabels');
const owedCore = require('../../../src/util/capeswapLabelsOwedCore');
const { createMemberLocks } = require('../capeswapNew12/rewards');
const { calculateTotalForCustomer, calculateTotalForProvider } = require('../lineItemHelpers');
const { isSwitchOn } = require('./settings');
const { isDeductionOn, readOwed } = require('./owed');
const { log: labelsLog } = require('./setup');

const { Money } = types;

const REQUEST_PAYMENT_TRANSITIONS = [
  'transition/request-payment',
  'transition/request-payment-after-inquiry',
  // CapeSwap offers (Build 6): paying an accepted offer
  'transition/request-payment-for-offer',
  // Build 6B: the same payment, made by CapeSwap's server with the buyer's saved card
  'transition/autopay-offer',
  // Klarna at checkout (CHECKOUT_KLARNA): the buyer asks to pay with Klarna
  'transition/request-klarna-payment',
];

const locks = createMemberLocks();
const noRelease = () => {};

// How much of the order's payout always stays with the seller (US cents)
const keepPayoutCents = () => {
  const keep = configLabels.payoutDeduction.keepPayoutCents;
  return Number.isInteger(keep) && keep >= 1 ? keep : 1;
};

/**
 * Is the deduction on for this step? Both switches, and a buyer's payment request.
 */
const isWanted = (transition, env = process.env) =>
  isSwitchOn(env) && isDeductionOn(env) && REQUEST_PAYMENT_TRANSITIONS.includes(transition);

/**
 * The seller's id from the listing's or the order's "author"/"provider" relationship.
 */
const sellerIdOf = (resource, relationship) => {
  const id = resource?.relationships?.[relationship]?.data?.id;
  return (id && typeof id === 'object' ? id.uuid : id) || null;
};

/**
 * What the seller owes, read for a real payment request, holding the seller's lock. Never
 * throws: without an answer nothing is taken.
 *
 * @param {Object} params
 * @param {string|null} params.sellerId
 * @param {string} params.transition
 * @param {boolean} params.isSpeculative
 * @param {Object|null} params.client the Integration API client
 * @param {Object?} params.env
 * @param {Object?} params.sellerLocks tests only
 * @returns {Promise<{ owedCents: number, release: Function }|null>} null: nothing to take
 */
const checkoutLabelsOwed = async ({
  sellerId,
  transition,
  isSpeculative,
  client,
  env = process.env,
  sellerLocks = locks,
  log = labelsLog,
}) => {
  if (isSpeculative || !sellerId || !client || !isWanted(transition, env)) {
    return null;
  }
  const release = await sellerLocks.acquire(sellerId);
  try {
    const { owedCents } = await readOwed(client, sellerId);
    if (!(owedCents > 0)) {
      release();
      return null;
    }
    return { owedCents, release };
  } catch (e) {
    // Unknown: nothing is taken from this sale (it stays owed)
    log({ event: 'checkout-owed-failed', reason: e?.code || null, status: e?.status || null });
    release();
    return null;
  }
};

/**
 * The labels line for an order, or no line.
 *
 * @param {Array<Object>} lineItems the order's lines (every other line made)
 * @param {string} currency
 * @param {number} owedCents what the seller owes for labels
 * @returns {Array<Object>} no line or one line
 */
const labelsLineItems = (lineItems, currency, owedCents) => {
  if (currency !== 'USD' || !Number.isInteger(owedCents) || owedCents <= 0) {
    return [];
  }
  const keep = keepPayoutCents();
  const payin = calculateTotalForCustomer(lineItems).amount;
  const payout = calculateTotalForProvider(lineItems).amount;
  const take = Math.min(owedCents, payout - keep);
  if (!Number.isInteger(take) || take <= 0) {
    return [];
  }
  const line = {
    code: owedCore.LABELS_LINE_CODE,
    unitPrice: new Money(take, currency),
    quantity: -1,
    includeFor: ['provider'],
  };
  // A safety check that can only fail if the sums above were broken: the buyer pays the same,
  // the seller keeps at least 1 cent, and the buyer pays at least what the seller gets
  const all = [...lineItems, line];
  const newPayin = calculateTotalForCustomer(all).amount;
  const newPayout = calculateTotalForProvider(all).amount;
  return newPayin === payin && newPayout === payout - take && newPayout >= keep ? [line] : [];
};

/**
 * The order's lines with the labels line added (or as they were).
 *
 * @param {Array<Object>} lineItems
 * @param {Object|null} owed from checkoutLabelsOwed
 * @returns {Array<Object>}
 */
const withLabelsLine = (lineItems, owed) => {
  if (!owed || !Array.isArray(lineItems) || lineItems.length === 0) {
    return lineItems;
  }
  const currency = lineItems[0]?.unitPrice?.currency;
  return [...lineItems, ...labelsLineItems(lineItems, currency, owed.owedCents)];
};

module.exports = {
  REQUEST_PAYMENT_TRANSITIONS,
  isWanted,
  sellerIdOf,
  checkoutLabelsOwed,
  labelsLineItems,
  withLabelsLine,
  noRelease,
};
