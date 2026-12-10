/**
 * CapeSwap deals (22 features, Batch 3): the answers a buyer gets when a bundle can't be
 * bought as asked. They are answers for the buyer, not server problems (status 400, no error
 * log), like a refused promo code.
 */
const ERROR_PREFIX = 'capeswapBundle/';

// The seller offers no bundles (or the feature is off, or this is not a shipped order)
const REASON_NOT_OFFERED = 'notOffered';
// One of the items sold, was closed, or isn't this seller's
const REASON_UNAVAILABLE = 'unavailable';
// The list of items makes no sense (too many, doubles, not listing IDs)
const REASON_INVALID = 'invalid';

const createBundleError = reason => {
  const statusText = `${ERROR_PREFIX}${reason}`;
  const error = new Error(statusText);
  error.status = 400;
  error.statusText = statusText;
  error.data = { capeswapBundleError: reason };
  error.isCapeswapBundleError = true;
  return error;
};

const isBundleError = error => !!error && error.isCapeswapBundleError === true;

module.exports = {
  REASON_NOT_OFFERED,
  REASON_UNAVAILABLE,
  REASON_INVALID,
  createBundleError,
  isBundleError,
};
