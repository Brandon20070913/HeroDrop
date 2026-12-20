/**
 * CapeSwap Shelf Budget (11): the budget math, in whole cents.
 *
 * The buyer's monthly shelf budget is saved in their private data (shelfBudget, in cents). What
 * they spent is what they paid this calendar month (on their own clock) on orders that weren't
 * cancelled or refunded: an order counts from the moment its payment went through
 * (transition/confirm-payment) and stops counting when it is cancelled (all four cancel
 * transitions refund the buyer in full).
 *
 * A plain "module.exports" file with no imports, so tests and any part of the site can use it.
 */

// (CapeSwap offers, Build 6: the payment of an accepted offer is a paid step too; Build 6B:
// so is the same payment made with the buyer's saved card)
// (Klarna at checkout, CHECKOUT_KLARNA: a Klarna payment is a paid step too, whether the
// buyer came back from Klarna or CapeSwap's server finished the order)
const PAID = [
  'transition/confirm-payment',
  'transition/confirm-offer-payment',
  'transition/autopay-offer',
  'transition/confirm-klarna-payment',
  'transition/operator-confirm-klarna-payment',
];
const REFUNDED = [
  'transition/cancel',
  'transition/auto-cancel',
  'transition/cancel-from-disputed',
  'transition/auto-cancel-from-disputed',
  // Sealed item protection (ext/sealed-protection): refunded after the return check
  'transition/refund-after-return-check',
  'transition/auto-refund-after-return-check',
  'transition/operator-refund-after-return',
  'transition/auto-refund-from-return-review',
];
// The most a budget can be: $100,000
const MAX_BUDGET_CENTS = 10000000;

/**
 * A budget in cents (whole dollars or cents, at least $1), or null for "no budget".
 *
 * @param {*} value
 * @returns {number|null}
 */
const cleanBudgetCents = value =>
  Number.isInteger(value) && value >= 100 && value <= MAX_BUDGET_CENTS ? value : null;

/**
 * Dollars typed by the buyer ("300", "$1,250.50") in cents, or null.
 *
 * @param {string} text
 * @returns {number|null}
 */
const dollarsToCents = text => {
  const plain = `${text || ''}`.replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(plain)) {
    return null;
  }
  const [whole, part = ''] = plain.split('.');
  return cleanBudgetCents(Number(whole) * 100 + Number(part.padEnd(2, '0')));
};

/**
 * "YYYY-MM" of a moment, on a time zone's wall clock.
 *
 * @param {Date|string} moment
 * @param {string?} timeZone
 * @returns {string}
 */
const monthOf = (moment, timeZone) => {
  const date = moment instanceof Date ? moment : new Date(moment);
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(date);
  } catch (e) {
    return monthOf(date, 'UTC');
  }
  const get = type => (parts.find(p => p.type === type) || {}).value;
  return `${get('year')}-${get('month')}`;
};

/**
 * What the buyer paid in a month, in cents.
 *
 * @param {Array<Object>} orders the buyer's orders, as the Marketplace API gives them
 *   ({ attributes: { payinTotal, transitions: [{ transition, createdAt }] } })
 * @param {string} month "YYYY-MM"
 * @param {string?} timeZone the buyer's
 * @returns {number}
 */
const spentInMonthCents = (orders, month, timeZone) =>
  (orders || []).reduce((sum, order) => {
    const { payinTotal, transitions = [] } = order?.attributes || {};
    const paid = transitions.find(t => PAID.includes(t?.transition));
    const refunded = transitions.some(t => REFUNDED.includes(t?.transition));
    const amount = payinTotal?.amount;
    const counts =
      paid && !refunded && Number.isInteger(amount) && monthOf(paid.createdAt, timeZone) === month;
    return counts ? sum + amount : sum;
  }, 0);

/**
 * Where the buyer stands: { leftCents, overCents, afterOrderOverCents }.
 * - leftCents: what is left this month (0 when over)
 * - overCents: how far over the budget they already are (0 when not)
 * - afterOrderOverCents: how far over this order would put them (0 when it fits)
 *
 * @param {Object} params
 * @param {number} params.budgetCents
 * @param {number} params.spentCents
 * @param {number} [params.orderCents] the order about to be placed
 * @returns {{ leftCents: number, overCents: number, afterOrderOverCents: number }}
 */
const budgetStanding = ({ budgetCents, spentCents, orderCents = 0 }) => {
  const left = budgetCents - spentCents;
  const afterOrder = left - (Number.isInteger(orderCents) && orderCents > 0 ? orderCents : 0);
  return {
    leftCents: Math.max(left, 0),
    overCents: Math.max(-left, 0),
    afterOrderOverCents: orderCents > 0 ? Math.max(-afterOrder, 0) : 0,
  };
};

module.exports = {
  cleanBudgetCents,
  dollarsToCents,
  monthOf,
  spentInMonthCents,
  budgetStanding,
  MAX_BUDGET_CENTS,
};
