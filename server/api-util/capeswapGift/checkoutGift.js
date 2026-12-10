/**
 * CapeSwap Send as a gift (22 features, 10), on the server: what a buyer's "This is a gift"
 * choice may put on an order.
 *
 * The browser sends gift: true and giftMessage with the payment request. Nothing from the
 * browser is trusted, so before the order is made:
 * - both are dropped while the feature is off, when "gift" isn't exactly true, and on an order
 *   that isn't shipped;
 * - the message is tidied and cut to 250 characters (configFeatures22.giftMessageMax);
 * - a message with a phone number, an email, a link or a pay-outside word is dropped (the
 *   off-site deal blocker's rule, while that feature is on). The page stops it first, so this
 *   only ever happens to a request that skipped the page.
 */
const configFeatures22 = require('../../../src/config/configFeatures22');
const { cleanGiftMessage } = require('../../../src/util/capeswapGiftCore');
const { findOffsite } = require('../../../src/util/capeswapDealBlockerCore');
const { isFeature22On } = require('../capeswapFeatures22/switches');

/**
 * @param {Object?} protectedData the protectedData the browser sent
 * @param {Object?} options
 * @param {Object?} options.env the environment (tests)
 * @returns {Object?} the same data with a checked gift choice, or without one
 */
const cleanGift = (protectedData, { env = process.env } = {}) => {
  if (!protectedData || typeof protectedData !== 'object') {
    return protectedData;
  }
  if (!('gift' in protectedData) && !('giftMessage' in protectedData)) {
    return protectedData;
  }
  const { gift, giftMessage, ...rest } = protectedData;
  const isShipped = rest.deliveryMethod == null || rest.deliveryMethod === 'shipping';
  if (gift !== true || !isShipped || !isFeature22On('giftOrders', env)) {
    return rest;
  }
  const message = cleanGiftMessage(giftMessage, configFeatures22.giftMessageMax);
  const isOffsite =
    !!message &&
    isFeature22On('dealBlocker', env) &&
    findOffsite(message, { allowedLinkHosts: configFeatures22.allowedLinkHosts }).blocked;
  return { ...rest, gift: true, ...(message && !isOffsite ? { giftMessage: message } : {}) };
};

/**
 * The body of a payment request with its gift choice checked.
 *
 * @param {Object} bodyParams { id | processAlias, transition, params: { protectedData } }
 * @param {Object?} options see cleanGift
 * @returns {Object}
 */
const withCheckedGift = (bodyParams, options) => {
  const protectedData = bodyParams?.params?.protectedData;
  if (!protectedData) {
    return bodyParams;
  }
  const checked = cleanGift(protectedData, options);
  return checked === protectedData
    ? bodyParams
    : { ...bodyParams, params: { ...bodyParams.params, protectedData: checked } };
};

module.exports = { cleanGift, withCheckedGift };
