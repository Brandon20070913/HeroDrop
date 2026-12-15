/**
 * CapeSwap "the new 12 features", 8: the renewal date and past charges of a Premium or Gold
 * membership, for the signed-in member, on the Premium page.
 *
 *   GET /api/capeswap/membership-billing
 *       answers { ok, found, memberships: [...], charges: [...] }
 *       (src/util/capeswapMembershipBillingCore.js says what each holds)
 *
 * Read from Stripe with a read-only key (stripeBilling.js). Only for an account whose email is
 * confirmed, since the email is how the member is found at Stripe. Nothing is saved, charged or
 * changed. 404 while the feature is off (NEW12_MEMBERSHIP_BILLING_ENABLED, and
 * CAPESWAP_STRIPE_BILLING_KEY).
 */
const { isNew12On } = require('../api-util/capeswapNew12/switches');
const { billingKeyOf, createStripeBilling } = require('../api-util/capeswapNew12/stripeBilling');
const {
  createUserLimit,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const limit = createUserLimit({ perMinute: 10, perDay: 100 });
const log = entry => {
  // What happened only. Never a person, an email or an amount.
  console.log(`[capeswap-membership-billing] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const billing = async (req, res, { env = process.env, transport } = {}) => {
  if (!isNew12On('membershipBilling', env)) {
    return sendError(res, 'not-found');
  }
  try {
    const me = await requireUser(req, res);
    if (!me) {
      return null;
    }
    if (!limit(res, me.userId)) {
      return null;
    }
    const attributes = me.user?.attributes || {};
    const email = typeof attributes.email === 'string' ? attributes.email.trim() : '';
    if (!email || attributes.emailVerified !== true) {
      return sendOk(res, { found: false, needsEmailCheck: true, memberships: [], charges: [] });
    }
    const stripe = createStripeBilling({ key: billingKeyOf(env), transport });
    const answer = await stripe.findBilling(email);
    return sendOk(res, answer);
  } catch (e) {
    log({ event: 'failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

module.exports = { billing };
