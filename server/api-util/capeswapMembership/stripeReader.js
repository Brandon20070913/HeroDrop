/**
 * CapeSwap memberships: reads a subscription, a customer or a customer's paid invoices from
 * Stripe with the read-only key CAPESWAP_STRIPE_BILLING_KEY (rk_..., the one the membership
 * billing box already uses: Customers, Subscriptions, Invoices and Products, all "Read").
 *
 * The webhook reads the subscription again instead of trusting the notice's copy: the answer is
 * Stripe's latest, and always in one shape (Stripe-Version below), whatever API version the
 * webhook endpoint was made with. The key only goes in the request header; it is never logged.
 */
const { STRIPE_VERSION, billingKeyOf } = require('../capeswapNew12/stripeBilling');
const { isId } = require('./core');

const STRIPE_API = 'https://api.stripe.com/v1/';
const TIMEOUT_MS = 15 * 1000;

const defaultTransport = (url, options) => fetch(url, options);

/**
 * @param {Object} options
 * @param {string} options.key the restricted read key
 * @param {Function?} options.transport tests only: (url, options) => Promise<Response>
 * @returns {Object} { subscription, customer, paidInvoices }
 */
const createStripeReader = ({ key, transport = defaultTransport }) => {
  const get = async (path, params = {}) => {
    const query = new URLSearchParams(params).toString();
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), TIMEOUT_MS) : null;
    try {
      const res = await transport(`${STRIPE_API}${path}${query ? `?${query}` : ''}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${key}`, 'Stripe-Version': STRIPE_VERSION },
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) {
        const error = new Error(`Stripe answered ${res.status}`);
        error.status = res.status;
        throw error;
      }
      return await res.json();
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  };

  return {
    /** The subscription with its price's product, or null for an ID that isn't one */
    subscription: async id =>
      isId('subscription', id)
        ? get(`subscriptions/${id}`, { 'expand[]': 'items.data.price.product' })
        : null,
    /** The customer (for its email), or null */
    customer: async id => (isId('customer', id) ? get(`customers/${id}`) : null),
    /** The customer's newest paid invoices */
    paidInvoices: async customer => {
      if (!isId('customer', customer)) {
        return [];
      }
      const answer = await get('invoices', { customer, status: 'paid', limit: '24' });
      return Array.isArray(answer?.data) ? answer.data : [];
    },
  };
};

/**
 * The reader for the server's settings, or null when the read key isn't set.
 */
const stripeReaderFor = (env = process.env) => {
  const key = billingKeyOf(env);
  return key ? createStripeReader({ key }) : null;
};

module.exports = { createStripeReader, stripeReaderFor };
