/**
 * CapeSwap trust rebuild (3-3): has Stripe verified a seller's identity? For the "Secret
 * Identity: Verified" badge.
 *
 * Sharetribe only tells the server whether a seller connected Stripe, not whether Stripe checked
 * who they are. So the job asks Stripe itself, with a restricted key that can only read
 * connected accounts (CAPESWAP_STRIPE_READ_KEY, see settings.js). Plain HTTPS with Node's own
 * fetch: no new package. The key is only put in the request header to Stripe, never logged.
 *
 * Without the key the badge stays "not checked yet" for everyone.
 *
 * CapeSwap launch basics, Build 3 ("ID checked"): while it is on, the badge goes to sellers who
 * finished their payout setup (capeswapSellerBadgesCore.js isPayoutSetupFinished) instead.
 * Only the yes or no is kept; nothing else from Stripe is saved or shown.
 */
const {
  isStripeIdentityVerified,
  isPayoutSetupFinished,
} = require('../../../src/util/capeswapSellerBadgesCore');
const { isLaunchBasicOn } = require('../capeswapLaunchBasics/switches');

const STRIPE_ACCOUNTS_URL = 'https://api.stripe.com/v1/accounts/';
const ACCOUNT_ID_PATTERN = /^acct_[A-Za-z0-9]{4,64}$/;

const defaultTransport = (url, options) => fetch(url, options);

/**
 * @param {Object} options
 * @param {string} options.key the restricted key
 * @param {Function?} options.transport tests only: (url, options) => Promise<Response>
 * @returns {{ isVerified: Function }}
 */
const createStripeIdentity = options => {
  const { key, transport = defaultTransport } = options;

  /**
   * @param {string} stripeAccountId for example acct_1A2b3C
   * @returns {Promise<boolean>} Stripe's answer
   * @throws when Stripe can't be asked (the job then keeps what was saved before)
   */
  const isVerified = async stripeAccountId => {
    if (!ACCOUNT_ID_PATTERN.test(`${stripeAccountId || ''}`)) {
      return false;
    }
    const res = await transport(`${STRIPE_ACCOUNTS_URL}${stripeAccountId}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!res.ok) {
      const error = new Error(`Stripe answered ${res.status}`);
      error.status = res.status;
      throw error;
    }
    const account = await res.json();
    return isLaunchBasicOn('idChecked')
      ? isPayoutSetupFinished(account)
      : isStripeIdentityVerified(account);
  };

  return { isVerified };
};

module.exports = { createStripeIdentity, ACCOUNT_ID_PATTERN };
