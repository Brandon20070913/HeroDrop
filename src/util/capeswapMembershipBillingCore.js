/**
 * CapeSwap "the new 12 features", 8: the renewal date and past charges of a Premium or Gold
 * membership (user friction 36). The rules only, shared by the server and the website.
 *
 * Memberships are paid on Stripe's own pages (payment links), so only Stripe knows the dates
 * and charges. The server reads them with a read-only key and turns each Stripe record into the
 * few things the member sees here. Nothing is saved, and nothing is ever charged or changed.
 */

const MAX_CHARGES = 12;

// Shown memberships: anything Stripe still counts as running. Ended ones show only as charges.
const RUNNING = ['active', 'trialing', 'past_due', 'unpaid'];

const isoOf = seconds =>
  Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : null;

const currencyOf = value =>
  typeof value === 'string' && /^[a-z]{3}$/i.test(value) ? value.toUpperCase() : null;

/**
 * One membership, as the member sees it, or null when it isn't running.
 *
 * status: 'renews' (renewsOn), 'ends' (endsOn: cancelled, runs until then) or 'pastDue' (the
 * last payment didn't go through).
 *
 * @param {Object} subscription a Stripe subscription, with plan.product expanded
 * @returns {Object|null} { name, interval, amount, currency, status, renewsOn, endsOn }
 */
const membershipOf = subscription => {
  if (!subscription || !RUNNING.includes(subscription.status)) {
    return null;
  }
  const item = subscription.items?.data?.[0] || {};
  const price = subscription.plan || item.price || item.plan || {};
  const product = price.product;
  const periodEnd = subscription.current_period_end || item.current_period_end;
  const cancelAt = subscription.cancel_at || (subscription.cancel_at_period_end ? periodEnd : null);
  const interval = price.interval || price.recurring?.interval || null;
  const status =
    subscription.status === 'past_due' || subscription.status === 'unpaid'
      ? 'pastDue'
      : cancelAt
      ? 'ends'
      : 'renews';
  return {
    name: product && typeof product === 'object' && product.name ? `${product.name}` : null,
    interval: ['day', 'week', 'month', 'year'].includes(interval) ? interval : null,
    amount: Number.isInteger(price.amount)
      ? price.amount
      : Number.isInteger(price.unit_amount)
      ? price.unit_amount
      : null,
    currency: currencyOf(price.currency),
    status,
    renewsOn: status === 'renews' ? isoOf(periodEnd) : null,
    endsOn: status === 'ends' ? isoOf(cancelAt) : null,
  };
};

/**
 * One paid charge, or null.
 *
 * @param {Object} invoice a Stripe invoice
 * @returns {Object|null} { paidAt, amount, currency, receiptUrl }
 */
const chargeOf = invoice => {
  if (!invoice || invoice.status !== 'paid' || !Number.isInteger(invoice.amount_paid)) {
    return null;
  }
  const url = `${invoice.hosted_invoice_url || ''}`;
  return {
    paidAt: isoOf(invoice.status_transitions?.paid_at || invoice.created),
    amount: invoice.amount_paid,
    currency: currencyOf(invoice.currency),
    // Stripe's own page for this invoice, with its receipt. Only a Stripe address is passed on.
    receiptUrl: /^https:\/\/([a-z0-9-]+\.)*stripe\.com\//.test(url) ? url : null,
  };
};

/**
 * The member's answer from every Stripe record found for them: running memberships, and the
 * newest paid charges first.
 *
 * @param {Array<Object>} subscriptions
 * @param {Array<Object>} invoices
 * @returns {{ memberships: Array<Object>, charges: Array<Object> }}
 */
const billingOf = (subscriptions, invoices) => ({
  memberships: (subscriptions || []).map(membershipOf).filter(Boolean),
  charges: (invoices || [])
    .map(chargeOf)
    .filter(Boolean)
    .sort((a, b) => `${b.paidAt || ''}`.localeCompare(`${a.paidAt || ''}`))
    .slice(0, MAX_CHARGES),
});

module.exports = { MAX_CHARGES, billingOf, chargeOf, membershipOf };
