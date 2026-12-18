/**
 * Klarna at checkout (CHECKOUT_KLARNA), on the server: starting a Klarna order.
 *
 * The checkout page only offers Klarna when the order fits (src/util/capeswapKlarnaCore.js).
 * This is the second lock, for a request that skipped the page. The server decides by itself:
 *
 *   - while the switch is off, a Klarna order is refused
 *   - so is one on a server without the Sharetribe Integration API keys: that server could
 *     not finish a paid order whose buyer never comes back from Klarna's page (watch.js)
 *   - a Klarna order always starts on the process version that has the Klarna steps
 *     (default-purchase/klarna-1), whatever the browser asked for, and always with the payment
 *     type "klarna" and nothing else
 *   - the order's real total, currency and shipping address are checked against the rules
 *     once the server has worked out the price
 *
 * It changes no price, fee or line item: a Klarna order costs the buyer, and pays the seller,
 * exactly what the same order paid by card does.
 */
const settings = require('../../../src/config/configCapeSwapBuying');
const core = require('../../../src/util/capeswapKlarnaCore');
const { isBuyingOn } = require('../capeswapBuying/switches');
const { hasIntegrationKeys } = require('../capeswapIntegration');
const { calculateTotalForCustomer } = require('../lineItemHelpers');

const ERROR_PREFIX = 'capeswapKlarna/';

/**
 * An error the checkout page can read: its statusText is "capeswapKlarna/<reason>".
 *
 * @param {string} reason 'off', 'setup', 'not-allowed', or a reason from klarnaFits
 * @param {number?} status
 * @returns {Error}
 */
const createKlarnaError = (reason, status = 400) => {
  const text = `${ERROR_PREFIX}${reason}`;
  const error = new Error(text);
  error.status = status;
  error.statusText = text;
  error.data = { capeswapKlarnaError: reason };
  return error;
};

const isKlarnaError = error =>
  !!error && `${error.statusText || error.message || ''}`.indexOf(ERROR_PREFIX) === 0;

const isKlarnaRequest = bodyParams => bodyParams?.transition === core.REQUEST_KLARNA_PAYMENT;

/**
 * The request as the server sends it on. A request that is not a Klarna order comes back as it
 * was.
 *
 * @param {Object?} bodyParams the request's bodyParams
 * @param {Object?} options
 * @param {boolean?} options.isSpeculative a price check (never needed for Klarna: the price is
 *   the card order's price)
 * @param {Object?} options.env the server's settings (tests)
 * @returns {Object?} bodyParams
 * @throws {Error} status 400 while the switch is off, or for a price check
 */
const withKlarnaOrder = (bodyParams, { isSpeculative = false, env = process.env } = {}) => {
  if (!isKlarnaRequest(bodyParams)) {
    return bodyParams;
  }
  if (!isBuyingOn('checkoutKlarna', env)) {
    throw createKlarnaError('off');
  }
  if (!hasIntegrationKeys(env)) {
    throw createKlarnaError('setup');
  }
  // A Klarna order is always a new order: it never continues one that was started another way
  if (isSpeculative || bodyParams.id) {
    throw createKlarnaError('not-allowed');
  }
  return {
    ...bodyParams,
    processAlias: settings.klarna.processAlias,
    params: { ...bodyParams.params, paymentMethodTypes: [core.PAYMENT_METHOD] },
  };
};

/**
 * Does this order fit Klarna? Asked once the server has worked out the order's price lines.
 *
 * @param {Object} order
 * @param {Object?} order.bodyParams the request's bodyParams
 * @param {Array?} order.lineItems the price lines the server made
 * @param {Object?} order.orderData the request's orderData
 * @param {Object?} order.env the server's settings (tests)
 * @throws {Error} status 400 with the reason when it does not fit
 */
const assertKlarnaFits = ({ bodyParams, lineItems, orderData, env = process.env } = {}) => {
  if (!isKlarnaRequest(bodyParams)) {
    return;
  }
  const total = calculateTotalForCustomer(lineItems || []);
  const protectedData = bodyParams.params?.protectedData || {};
  const deliveryMethod = orderData?.deliveryMethod || protectedData.deliveryMethod;
  const fit = core.klarnaFits({
    on: isBuyingOn('checkoutKlarna', env),
    currency: total?.currency,
    totalInCents: total?.amount,
    country: protectedData.shippingDetails?.address?.country,
    // An order with no delivery method named is not one that ships
    deliveryMethod: deliveryMethod || 'none',
    strictCountry: true,
  });
  if (!fit.ok) {
    throw createKlarnaError(fit.reason);
  }
};

/**
 * The later steps of an order (transition-privileged.js) never take a Klarna step: the one
 * that starts a Klarna order only starts an order, and the others are not price steps.
 *
 * @param {string?} transition
 * @throws {Error} status 400
 */
const assertNoKlarnaStep = transition => {
  if (core.isKlarnaStep(transition)) {
    throw createKlarnaError('not-allowed');
  }
};

module.exports = {
  ERROR_PREFIX,
  createKlarnaError,
  isKlarnaError,
  isKlarnaRequest,
  withKlarnaOrder,
  assertKlarnaFits,
  assertNoKlarnaStep,
};
