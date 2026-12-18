// CapeSwap Premium and Gold: which Stripe payment link a Join (or Manage) button uses.
//
// The links come from build-time settings on Render, so the live site gets live links without
// a code change:
//
//   REACT_APP_PREMIUM_MONTHLY_URL    Premium, monthly payment link   (https://buy.stripe.com/...)
//   REACT_APP_PREMIUM_YEARLY_URL     Premium, yearly payment link    (https://buy.stripe.com/...)
//   REACT_APP_GOLD_JOIN_URL          Gold, yearly payment link       (https://buy.stripe.com/...)
//   REACT_APP_MEMBERSHIP_MANAGE_URL  the customer portal link where a member changes or cancels,
//                                    for both memberships        (https://billing.stripe.com/...)
//
// Rules, so a wrong link never reaches a member:
//   - only https://buy.stripe.com/... and https://billing.stripe.com/... links are taken;
//     anything else in a setting is refused, and that button is hidden;
//   - with the live Stripe key (pk_live_...), a TEST link (it has "test_" after the domain) is
//     refused too;
//   - without a setting, the test links written in configHeroDropPremium.js and
//     configHeroDropGold.js are used ONLY while the site has a TEST Stripe key (pk_test_...),
//     as staging does. With a live key and no setting the button is hidden (the page shows
//     its "not available" state), never a test link.
//
// The links are not secrets: anyone who clicks a join button sees them. Never put a Stripe key
// (sk_..., rk_..., whsec_...) in a setting that starts with REACT_APP_: those are visible on
// the site.
//
// (CommonJS on purpose: the server reads the membership config files too.)

const STRIPE_LINK_HOSTS = ['buy.stripe.com', 'billing.stripe.com'];

const trimmed = value => (typeof value === 'string' ? value.trim() : '');

/**
 * Is this a test Stripe publishable key? Only the start is looked at.
 *
 * @param {string?} publishableKey
 * @returns {boolean}
 */
const isTestStripeKey = publishableKey => trimmed(publishableKey).startsWith('pk_test_');

/**
 * Is this a Stripe payment link or customer portal link (https, buy.stripe.com or
 * billing.stripe.com, nothing hidden in it)?
 *
 * @param {string?} value
 * @returns {boolean}
 */
const isStripeLink = value => {
  const text = trimmed(value);
  if (!/^https:\/\/\S+$/.test(text)) {
    return false;
  }
  try {
    const url = new URL(text);
    return (
      url.protocol === 'https:' &&
      STRIPE_LINK_HOSTS.includes(url.hostname) &&
      url.port === '' &&
      url.username === '' &&
      url.password === '' &&
      url.pathname.length > 1
    );
  } catch (e) {
    return false;
  }
};

// A Stripe test-mode link: "test_" right after the domain (buy.stripe.com/test_..., or the
// portal's billing.stripe.com/p/login/test_...)
const isTestLink = value => /^https:\/\/[^/]+\/(?:p\/login\/)?test_/i.test(trimmed(value));

/**
 * The link a button uses, or '' when the button must be hidden.
 *
 * @param {Object} params
 * @param {string?} params.setting the value of the setting (REACT_APP_..._URL), if any
 * @param {string?} params.testFallback the test link written in the config file
 * @param {string?} params.publishableKey the site's Stripe publishable key
 * @returns {string}
 */
const pickPaymentLink = ({ setting, testFallback, publishableKey }) => {
  const testKey = isTestStripeKey(publishableKey);
  const fromSetting = trimmed(setting);
  if (fromSetting) {
    const usable = isStripeLink(fromSetting) && (testKey || !isTestLink(fromSetting));
    return usable ? fromSetting : '';
  }
  const fallback = trimmed(testFallback);
  return testKey && isStripeLink(fallback) ? fallback : '';
};

module.exports = { pickPaymentLink, isStripeLink, isTestStripeKey, isTestLink, STRIPE_LINK_HOSTS };
