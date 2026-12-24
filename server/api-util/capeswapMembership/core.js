/**
 * CapeSwap memberships (Premium and Gold): the rules, with nothing that talks to Stripe or
 * Sharetribe. server/api/capeswapMembershipWebhook.js uses them.
 *
 * A member pays on a Stripe payment link. Stripe then tells the site (a webhook) about the
 * subscription, every change to it, each paid invoice, refunds and the coming yearly renewal.
 * The site keeps two things on the member's account.
 *
 * In metadata, which everyone can read, and only the marketplace can write (so a member can never
 * give themselves a membership). Yes or no only, never anything about the payment:
 *
 *   premium: true | false        the perks are on (config/configHeroDropPremium.js reads it)
 *   gold: true | false           the same for Gold (config/configHeroDropGold.js)
 *
 * In privateData, which only the member and this server can read (record.js reads and writes it):
 *
 *   capeswapMembershipRecord: {  what the webhook knows, per plan
 *     customer: 'cus_...',
 *     premium: { subscription, interval, amount, currency, status, perks, renewsOn, endsOn,
 *                refundedAt, confirmedFor, remindedFor, updatedAt },
 *     gold: { ... }
 *   }
 *
 * When the perks stop:
 *  - cancelled at the end of the period: the perks stay until that day; Stripe ends the
 *    subscription then and the perks stop
 *  - cancelled right away, or ended by Stripe: at once
 *  - a payment that failed: the perks stay while Stripe tries again (status past_due); they
 *    stop when Stripe gives up (status unpaid or canceled, by the account's retry settings)
 *  - a full refund of a membership payment: at once, until a later payment goes through
 */

const PLANS = ['premium', 'gold'];
// Stripe statuses that keep the perks on. past_due: Stripe is still trying to collect.
const PERK_STATUSES = ['active', 'trialing', 'past_due'];
const INTERVALS = ['month', 'year'];
const ID_PATTERNS = {
  subscription: /^sub_[A-Za-z0-9]{6,64}$/,
  customer: /^cus_[A-Za-z0-9]{4,64}$/,
  invoice: /^in_[A-Za-z0-9]{6,64}$/,
  charge: /^(ch|py)_[A-Za-z0-9]{6,64}$/,
  paymentIntent: /^pi_[A-Za-z0-9]{6,64}$/,
};

const isId = (kind, value) => typeof value === 'string' && ID_PATTERNS[kind].test(value);
const idOf = value => (value && typeof value === 'object' ? value.id : value);
const isoOf = seconds =>
  Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : null;

/**
 * Which membership a Stripe product is: its metadata "capeswap_plan" ("premium" or "gold"),
 * else its name ("CapeSwap Gold", "CapeSwap Premium"), else null (not a membership).
 *
 * @param {Object?} product a Stripe product
 * @returns {'premium'|'gold'|null}
 */
const planOfProduct = product => {
  if (!product || typeof product !== 'object') {
    return null;
  }
  const marked = `${product.metadata?.capeswap_plan || ''}`.trim().toLowerCase();
  if (PLANS.includes(marked)) {
    return marked;
  }
  const name = `${product.name || ''}`;
  if (/\bgold\b/i.test(name)) {
    return 'gold';
  }
  return /\bpremium\b/i.test(name) ? 'premium' : null;
};

/**
 * What the site needs from a Stripe subscription (read with Stripe-Version 2024-06-20, its
 * product expanded).
 *
 * @param {Object?} subscription
 * @returns {Object|null} { id, customer, plan, interval, amount, currency, status, periodEnd,
 *   cancelAtPeriodEnd, cancelAt }
 */
const subscriptionInfo = subscription => {
  if (!subscription || !isId('subscription', subscription.id)) {
    return null;
  }
  const item = subscription.items?.data?.[0] || {};
  const price = item.price || subscription.plan || {};
  const interval = price.recurring?.interval || price.interval || null;
  const amount = Number.isInteger(price.unit_amount)
    ? price.unit_amount
    : Number.isInteger(price.amount)
    ? price.amount
    : null;
  const periodEnd = subscription.current_period_end || item.current_period_end || null;
  return {
    id: subscription.id,
    customer: isId('customer', idOf(subscription.customer)) ? idOf(subscription.customer) : null,
    plan: planOfProduct(price.product),
    interval: INTERVALS.includes(interval) ? interval : null,
    amount,
    currency: typeof price.currency === 'string' ? price.currency.toUpperCase() : null,
    status: typeof subscription.status === 'string' ? subscription.status : null,
    periodEnd: Number.isFinite(periodEnd) ? periodEnd : null,
    cancelAtPeriodEnd: subscription.cancel_at_period_end === true,
    cancelAt: Number.isFinite(subscription.cancel_at) ? subscription.cancel_at : null,
  };
};

/**
 * Do the perks stay on? Only while Stripe counts the subscription as running, and not after a
 * full refund (until a later payment).
 *
 * @param {Object} info from subscriptionInfo
 * @param {Object?} record the plan's record on the account
 * @returns {boolean}
 */
const hasPerks = (info, record) => {
  if (!info || !PERK_STATUSES.includes(info.status)) {
    return false;
  }
  const refunded = record?.subscription === info.id && Number.isFinite(record?.refundedAt);
  return !refunded;
};

/**
 * The plan's record after this subscription's news. A subscription that isn't the one on the
 * account, and has no perks, changes nothing (a second, older subscription ending must not end
 * the newer one).
 *
 * @param {Object?} record the plan's record now
 * @param {Object} info from subscriptionInfo
 * @param {Object} changes { refundedAt?: number|null, confirmedFor?, remindedFor? }
 * @param {number} now ms
 * @returns {Object|null} the new record, or null when nothing should change
 */
const nextRecord = (record, info, changes = {}, now = Date.now()) => {
  const same = !record || !record.subscription || record.subscription === info.id;
  const base = same ? record || {} : {};
  const merged = { ...base, ...changes, subscription: info.id };
  const perks = hasPerks(info, merged);
  if (!same && !perks && record?.perks) {
    return null;
  }
  const endsAt = info.cancelAt || (info.cancelAtPeriodEnd ? info.periodEnd : null);
  return {
    ...merged,
    customer: info.customer,
    interval: info.interval,
    amount: info.amount,
    currency: info.currency,
    status: info.status,
    perks,
    renewsOn: perks && !endsAt ? isoOf(info.periodEnd) : null,
    endsOn: perks && endsAt ? isoOf(endsAt) : null,
    updatedAt: new Date(now).toISOString(),
  };
};

// The parts of a record that matter, to skip writes that change nothing
const SAME_FIELDS = [
  'subscription',
  'customer',
  'interval',
  'amount',
  'status',
  'perks',
  'renewsOn',
  'endsOn',
  'refundedAt',
  'confirmedFor',
  'remindedFor',
];
const isSameRecord = (a, b) =>
  !!a && !!b && SAME_FIELDS.every(k => (a[k] ?? null) === (b[k] ?? null));

/**
 * The subscription an invoice belongs to, in either shape Stripe sends (older API versions:
 * invoice.subscription; newer: invoice.parent.subscription_details.subscription).
 */
const subscriptionOfInvoice = invoice => {
  const id =
    idOf(invoice?.subscription) || idOf(invoice?.parent?.subscription_details?.subscription);
  return isId('subscription', id) ? id : null;
};

/**
 * The invoice a refunded charge paid, among the customer's paid invoices.
 *
 * @param {Object} charge the refunded charge
 * @param {Array<Object>} invoices the customer's paid invoices (Stripe-Version 2024-06-20)
 * @returns {Object|null}
 */
const invoiceOfCharge = (charge, invoices) => {
  const chargeId = charge?.id;
  const intent = idOf(charge?.payment_intent);
  return (
    (invoices || []).find(
      inv =>
        (chargeId && idOf(inv?.charge) === chargeId) ||
        (isId('paymentIntent', intent) && idOf(inv?.payment_intent) === intent)
    ) || null
  );
};

module.exports = {
  PLANS,
  PERK_STATUSES,
  isId,
  idOf,
  isoOf,
  planOfProduct,
  subscriptionInfo,
  hasPerks,
  nextRecord,
  isSameRecord,
  subscriptionOfInvoice,
  invoiceOfCharge,
};
