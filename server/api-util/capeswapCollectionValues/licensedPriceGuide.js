/**
 * CapeSwap: the place for a licensed price guide, later. It does nothing today.
 *
 * Collection values come from two places only: the owner's own estimate, and CapeSwap's own
 * completed sales ("CapeSwap value"). Prices are never taken from eBay or any other site: eBay's
 * developer rules forbid using its data to work out prices, and copying a site is not allowed
 * either.
 *
 * When CapeSwap signs a licence with a price guide, this is the one file to fill in:
 * - look the item up by its details (brand, line, item or set number, edition) and condition,
 * - answer { amount, currency: 'USD', updatedAt, sourceName } or null,
 * - and add the third source (LICENSED_SOURCE in src/util/capeswapValueCore.js) to the item
 *   card's labels, so every number keeps showing where it comes from.
 * Until then it always answers null, and nothing is asked from anywhere.
 */

// Off until a licensed source is signed and added here
const LICENSED_PRICE_GUIDE_ON = false;

/**
 * @param {Object} item a collection item (with private data)
 * @returns {Promise<null>} always null today
 */
// eslint-disable-next-line no-unused-vars
const lookupLicensedValue = async item => null;

module.exports = { LICENSED_PRICE_GUIDE_ON, lookupLicensedValue };
