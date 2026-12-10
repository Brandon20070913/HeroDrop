/**
 * CapeSwap deals (22 features, Batch 3): what the three places that make an order's price
 * lines use (server/api/transaction-line-items.js, initiate-privileged.js and
 * transition-privileged.js).
 */
const resolve = require('./resolve');
const lines = require('./lines');
const bundles = require('./bundles');
const errors = require('./errors');

module.exports = {
  anyOn: resolve.anyOn,
  codeForDeals: resolve.codeForDeals,
  listingQuery: resolve.listingQuery,
  sellerOf: resolve.sellerOf,
  resolveDeals: resolve.resolveDeals,
  assertCodeLine: resolve.assertCodeLine,
  withDealNotes: lines.withDealNotes,
  bundleListingIds: lines.bundleListingIds,
  reserveExtraStock: bundles.reserveExtraStock,
  restoreExtraStock: bundles.restoreExtraStock,
  isBundleError: errors.isBundleError,
};
