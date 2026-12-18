/**
 * CapeSwap: a US shipping address needs a state and a 5-digit ZIP code, on the server too.
 *
 * The checkout page asks for both (src/util/capeswapUsStates.js has the one list of states and
 * the one ZIP code rule). This is the second lock, for a request that skipped the page: an order
 * whose US shipping address has no state from the list, or no 5-digit ZIP code (or ZIP+4), is
 * refused before anything is sent to Sharetribe. It changes no price, fee or line item.
 *
 * What passes:
 * - a price preview (speculative): it makes no order
 * - an order that is not shipped (picked up)
 * - a request without a shipping address (the checkout page always sends one for an order
 *   that ships; the steps after payment send none)
 * - an address in another country: it keeps its own postal code, and the state may stay empty
 */
const { usesUsStates, usStateCodeOf, usZipOk } = require('../../../src/util/capeswapUsStates');

const ERROR_TEXT = 'capeswap-us-address';

const addressError = problems => {
  const error = new Error(ERROR_TEXT);
  error.status = 400;
  error.statusText = ERROR_TEXT;
  error.data = { capeswapAddressError: problems };
  return error;
};

/**
 * What is wrong with the US shipping address of an order.
 *
 * @param {Object?} protectedData the order's protectedData (deliveryMethod, shippingDetails)
 * @returns {Array<string>} 'state' and/or 'zip'; empty when nothing is wrong or nothing is
 *   checked
 */
const usAddressProblems = protectedData => {
  if (!protectedData || typeof protectedData !== 'object') {
    return [];
  }
  const method = protectedData.deliveryMethod;
  if (method && method !== 'shipping') {
    return [];
  }
  const address = protectedData.shippingDetails?.address;
  if (!address || typeof address !== 'object') {
    return [];
  }
  const country = address.country == null ? '' : `${address.country}`.trim().toUpperCase();
  if (!usesUsStates(country)) {
    return [];
  }
  return [
    ...(usStateCodeOf(address.state) ? [] : ['state']),
    ...(usZipOk(address.postalCode) ? [] : ['zip']),
  ];
};

/**
 * @param {Object?} protectedData the order's protectedData
 * @param {Object?} options
 * @param {boolean} options.isSpeculative a price preview: never refused
 * @throws {Error} status 400, data { capeswapAddressError: ['state', 'zip'] }, when the US
 *   shipping address has no state from the list or no 5-digit ZIP code
 */
const assertUsShippingAddress = (protectedData, { isSpeculative = false } = {}) => {
  if (isSpeculative) {
    return;
  }
  const problems = usAddressProblems(protectedData);
  if (problems.length > 0) {
    throw addressError(problems);
  }
};

const isUsAddressError = error =>
  !!error && (error.message === ERROR_TEXT || error.statusText === ERROR_TEXT);

module.exports = { ERROR_TEXT, usAddressProblems, assertUsShippingAddress, isUsAddressError };
