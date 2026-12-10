/**
 * CapeSwap Ships to my country (22 features, 12), on the server: an order can't be shipped to
 * a country its listing doesn't ship to.
 *
 * The checkout page only offers the countries the listing ships to. This is the second lock,
 * for a request that skipped the page: the server reads the listing itself and compares it
 * with the country of the shipping address. It changes no price, fee or line item.
 *
 * A request without a shipping address passes (the price check before the address is typed,
 * and orders that are picked up).
 */
const { isFeature22On } = require('../capeswapFeatures22/switches');
const {
  isCountryCode,
  shipsToCountry,
  shipsToOf,
} = require('../../../src/util/capeswapShipsToCore');

const ERROR_TEXT = 'capeswap-ships-to-country';

const shipsToError = () => {
  const error = new Error(ERROR_TEXT);
  error.status = 400;
  error.statusText = ERROR_TEXT;
  error.data = { capeswapShipsToError: 'country' };
  return error;
};

/**
 * @param {Object?} listing the listing as Sharetribe returned it
 * @param {Object?} protectedData the order's protectedData (deliveryMethod, shippingDetails)
 * @param {Object?} options
 * @param {Object?} options.env the environment (tests)
 * @throws {Error} status 400 when the listing doesn't ship to the address's country
 */
const assertShipsToAddress = (listing, protectedData, { env = process.env } = {}) => {
  if (!isFeature22On('shipsTo', env) || !protectedData || typeof protectedData !== 'object') {
    return;
  }
  const method = protectedData.deliveryMethod;
  if (method && method !== 'shipping') {
    return;
  }
  const raw = protectedData.shippingDetails?.address?.country;
  if (raw == null || raw === '') {
    return;
  }
  const country = `${raw}`.trim().toUpperCase();
  // Something that isn't a country at all is refused too
  if (
    !isCountryCode(country) ||
    !shipsToCountry(shipsToOf(listing?.attributes?.publicData), country)
  ) {
    throw shipsToError();
  }
};

module.exports = { ERROR_TEXT, assertShipsToAddress };
