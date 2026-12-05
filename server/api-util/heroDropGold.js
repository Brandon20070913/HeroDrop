/**
 * HeroDrop Gold: the server's side.
 *
 * A Gold member pays a lower buyer fee. Who is a Gold member, and so which percent is used,
 * is decided here on the server and nowhere else:
 * - the server asks Sharetribe who is signed in, with the visitor's own session cookie,
 * - it reads one field of that account: the "metadata" value only the marketplace owner can
 *   set in Console (a user cannot write their own metadata),
 * - nothing the browser sends is read for this: no flag, no rate, no fee in the request.
 *
 * Only the buyer's percent changes. The smallest fee, the seller's fee, the shipping, how the
 * payment is taken and how the seller is paid all stay as they are.
 *
 * While the switch in src/config/configHeroDropGold.js is off, the server asks Sharetribe
 * nothing extra and every commission is passed on untouched.
 */
const settings = require('../../src/config/configHeroDropGold');
const core = require('../../src/util/heroDropGoldCore');

// The two steps of the purchase process in which a buyer asks to pay. Only the buyer can
// take them, so the signed-in user of such a request is the buyer of the order.
const BUYER_PAYMENT_TRANSITIONS = [
  'transition/request-payment',
  'transition/request-payment-after-inquiry',
];

/**
 * Is the signed-in user of this request a Gold member?
 *
 * @param {Object} sdk the SDK made from the request's own session (from getSdk)
 * @param {Object?} options
 * @param {string?} options.transition the step being taken, for a payment request. When it is
 *   given and is not a buyer's payment step, the answer is "no" without asking Sharetribe:
 *   the user of such a request may be the seller.
 * @param {Object?} options.goldSettings defaults to src/config/configHeroDropGold.js
 * @returns {Promise<boolean>} true only for a signed-in user the owner marked as Gold
 */
const fetchIsGoldBuyer = async (sdk, options = {}) => {
  const { transition, goldSettings = settings } = options;

  // Switch off: Gold does not exist. No extra question to Sharetribe.
  if (!core.isGoldOn(goldSettings)) {
    return false;
  }
  if (transition != null && !BUYER_PAYMENT_TRANSITIONS.includes(transition)) {
    return false;
  }

  let response;
  try {
    response = await sdk.currentUser.show();
  } catch (e) {
    if (e && (e.status === 401 || e.status === 403)) {
      // Nobody is signed in (a visitor looking at a price): the normal fee.
      return false;
    }
    // Anything else (Sharetribe cannot be reached, for example) stops the request. A price
    // is never shown, and a payment never made, with a fee the server could not check.
    throw e;
  }

  return core.isGoldMember(response?.data?.data, goldSettings);
};

/**
 * The buyer's commission settings to use for this request.
 *
 * @param {Object?} customerCommission from Console, for example { percentage: 5, minimum_amount: 200 }
 * @param {boolean} isGoldBuyer the answer of fetchIsGoldBuyer(), and nothing else
 * @param {Object?} goldSettings defaults to src/config/configHeroDropGold.js
 * @returns {Object?} the same settings, with the Gold percent for a Gold member
 */
const buyerCommission = (customerCommission, isGoldBuyer, goldSettings = settings) =>
  isGoldBuyer === true
    ? core.goldCustomerCommission(customerCommission, goldSettings)
    : customerCommission;

module.exports = {
  BUYER_PAYMENT_TRANSITIONS,
  fetchIsGoldBuyer,
  buyerCommission,
};
