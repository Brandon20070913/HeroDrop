// CapeSwap Bundle and save (22 features, 7): the browser's side.
//
// A seller's bundle settings are in their public profile (capeswapBundle: { percent,
// extraShippingCents }): X% off two or more items bought together, one shipping fee (the
// highest of the items') plus a fee for each extra item.
//
// The cart works out what a bundle would cost only to show it. The real price is worked out
// by the server at checkout (server/api-util/capeswapDeals/), which checks every item itself.
import configFeatures22 from '../config/configFeatures22';
import { fetchCurrentUser } from '../ducks/user.duck';
import {
  BUNDLE_KEY,
  bundleOf,
  bundleShippingCents,
  percentOff,
  runningSaleOf,
} from './capeswapDeals';
import { getDirectBuyValues, isListingGone } from './heroDropCart';
import * as log from './log';

/**
 * What buying a seller's group of cart items as one bundle would cost, or null when there is
 * no bundle to offer (the seller offers none, fewer than 2 items can go in one, or buying
 * them one by one costs no more).
 *
 * @param {Object} group { seller, listings } from groupCartBySeller
 * @param {Object} options
 * @param {Object} options.config the site's configuration
 * @param {string?} options.currentUserId the signed-in user's ID
 * @param {boolean?} options.salesOn true while Shop sales (14) is switched on
 * @returns {Object|null} { main, others, count, percent, itemsCents, discountCents,
 *   shippingCents, totalCents, savingCents, currency }
 */
export const bundleForGroup = (group, { config, currentUserId, salesOn = false } = {}) => {
  const bundle = bundleOf(group?.seller);
  if (!bundle) {
    return null;
  }
  const items = (group.listings || [])
    .filter(l => {
      const isOwn = !!currentUserId && l.author?.id?.uuid === currentUserId;
      const fee = l.attributes?.publicData?.shippingPriceInSubunitsOneItem;
      return (
        !isOwn &&
        !isListingGone(l) &&
        getDirectBuyValues(l, config)?.deliveryMethod === 'shipping' &&
        Number.isInteger(fee) &&
        fee >= 0
      );
    })
    .slice(0, configFeatures22.bundleMaxItems);
  if (items.length < 2) {
    return null;
  }
  const currency = items[0].attributes.price.currency;
  const fees = items.map(l => l.attributes.publicData.shippingPriceInSubunitsOneItem);
  const itemsCents = items.reduce((sum, l) => sum + l.attributes.price.amount, 0);
  // What the items' own sales take off: an order gets one discount, the larger one
  const saleCents = salesOn
    ? items.reduce((sum, l) => {
        const sale = runningSaleOf(l);
        return sum + (sale ? l.attributes.price.amount - sale.priceCents : 0);
      }, 0)
    : 0;
  const discountCents = Math.max(percentOff(itemsCents, bundle.percent), saleCents);
  const shippingCents = bundleShippingCents(fees, bundle.extraShippingCents);
  if (shippingCents === null) {
    return null;
  }
  const totalCents = itemsCents - discountCents + shippingCents;
  const apartCents = itemsCents - saleCents + fees.reduce((sum, fee) => sum + fee, 0);
  const savingCents = apartCents - totalCents;
  if (savingCents <= 0) {
    return null;
  }
  return {
    main: items[0],
    others: items.slice(1),
    count: items.length,
    percent: bundle.percent,
    itemsCents,
    discountCents,
    shippingCents,
    totalCents,
    savingCents,
    currency,
  };
};

/**
 * What "Buy as a bundle" hands to checkout: the first item is the order's own listing, and
 * the others ride along by their IDs.
 *
 * @param {Object} offer from bundleForGroup
 * @returns {{ quantity: string, deliveryMethod: string, bundleListingIds: Array<string> }}
 */
export const bundleBuyValues = offer => ({
  quantity: '1',
  deliveryMethod: 'shipping',
  bundleListingIds: offer.others.map(l => l.id.uuid),
});

/**
 * What is wrong with bundle settings a seller typed, or null.
 *
 * @param {Object} bundle { percent, extraShippingCents }
 * @returns {'percent'|'shipping'|null}
 */
export const bundleProblem = bundle => {
  const { percent, extraShippingCents } = bundle || {};
  if (!Number.isInteger(percent) || percent < 0 || percent > configFeatures22.bundleMaxPercent) {
    return 'percent';
  }
  const okFee =
    Number.isInteger(extraShippingCents) &&
    extraShippingCents >= 0 &&
    extraShippingCents <= configFeatures22.bundleMaxExtraShippingCents;
  return okFee ? null : 'shipping';
};

/**
 * Saves the seller's bundle settings, or with null stops offering bundles.
 * Resolves { ok } or { ok: false }.
 *
 * @param {Object|null} bundle { percent, extraShippingCents }
 * @returns {Function} a thunk
 */
export const saveBundleSettings = bundle => (dispatch, getState, sdk) =>
  Promise.resolve()
    .then(() =>
      sdk.currentUser.updateProfile({
        publicData: {
          [BUNDLE_KEY]: bundle
            ? { percent: bundle.percent, extraShippingCents: bundle.extraShippingCents }
            : null,
        },
      })
    )
    .then(() => dispatch(fetchCurrentUser({ enforce: true })))
    .then(() => ({ ok: true }))
    .catch(e => {
      log.error(e, 'capeswap-bundle-save-failed', {});
      return { ok: false };
    });
