/**
 * CapeSwap new 12, feature 8: reads a member's Premium or Gold billing from Stripe.
 *
 * With a restricted key that can only read (CAPESWAP_STRIPE_BILLING_KEY, rk_...): Customers,
 * Subscriptions, Invoices and Products, all "Read". Plain HTTPS with Node's own fetch: no new
 * package. The key is only put in the request header to Stripe, never logged. Nothing is saved.
 *
 * The member is found by their account's email: the payment links fill it in and lock it on
 * Stripe's page (configHeroDropPremium.js lockEmailAtStripe), so the payment carries the same
 * email as the account.
 */
const { billingOf } = require('../../../src/util/capeswapMembershipBillingCore');

const STRIPE_API = 'https://api.stripe.com/v1/';
// Read the records in one fixed shape, whatever the Stripe account's default version is
const STRIPE_VERSION = '2024-06-20';
const KEY_VAR = 'CAPESWAP_STRIPE_BILLING_KEY';
const CUSTOMER_ID_PATTERN = /^cus_[A-Za-z0-9]{4,64}$/;
// Most people have one Stripe customer; a few joined twice
const MAX_CUSTOMERS = 5;

/**
 * The read-only key, or null. Only a restricted key (rk_) counts: a full secret key could
 * change things, and this never needs to.
 *
 * @param {Object?} env
 * @returns {string|null}
 */
const billingKeyOf = (env = process.env) => {
  const key = `${env[KEY_VAR] || ''}`.trim();
  return /^rk_(test|live)_[A-Za-z0-9]{8,}$/.test(key) ? key : null;
};

const hasBillingKey = env => !!billingKeyOf(env);

const defaultTransport = (url, options) => fetch(url, options);

/**
 * @param {Object} options
 * @param {string} options.key the restricted key
 * @param {Function?} options.transport tests only: (url, options) => Promise<Response>
 * @returns {{ findBilling: Function }}
 */
const createStripeBilling = ({ key, transport = defaultTransport }) => {
  const get = async (path, params) => {
    const query = new URLSearchParams(params).toString();
    const res = await transport(`${STRIPE_API}${path}?${query}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}`, 'Stripe-Version': STRIPE_VERSION },
    });
    if (!res.ok) {
      const error = new Error(`Stripe answered ${res.status}`);
      error.status = res.status;
      throw error;
    }
    const json = await res.json();
    return Array.isArray(json?.data) ? json.data : [];
  };

  /**
   * @param {string} email the member's account email
   * @returns {Promise<{ found: boolean, memberships: Array, charges: Array }>}
   * @throws when Stripe can't be asked
   */
  const findBilling = async email => {
    const customers = (await get('customers', { email, limit: `${MAX_CUSTOMERS}` }))
      .map(c => c?.id)
      .filter(id => CUSTOMER_ID_PATTERN.test(`${id || ''}`));
    if (customers.length === 0) {
      return { found: false, memberships: [], charges: [] };
    }
    const perCustomer = await Promise.all(
      customers.map(async customer => {
        const [subscriptions, invoices] = await Promise.all([
          // Without "status", Stripe leaves out the ended ones
          get('subscriptions', { customer, limit: '10', 'expand[]': 'data.plan.product' }),
          get('invoices', { customer, status: 'paid', limit: '12' }),
        ]);
        return { subscriptions, invoices };
      })
    );
    const billing = billingOf(
      perCustomer.flatMap(c => c.subscriptions),
      perCustomer.flatMap(c => c.invoices)
    );
    return { found: true, ...billing };
  };

  return { findBilling };
};

module.exports = { KEY_VAR, STRIPE_VERSION, billingKeyOf, createStripeBilling, hasBillingKey };
