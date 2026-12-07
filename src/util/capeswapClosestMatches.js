/**
 * CapeSwap Sold out? Closest matches (AI feature 20) in the browser: is a listing sold or
 * closed, and loading the matched listings for their cards.
 */
import { createImageVariantConfig } from './sdkLoader';
import { LISTING_STATE_CLOSED } from './types';
import { addMarketplaceEntities } from '../ducks/marketplaceData.duck';

export const CLOSEST_MATCHES_ANCHOR = 'closest-matches';

/**
 * 'sold' when none is left, 'closed' when the seller or the team closed it, otherwise null.
 */
export const soldOrClosed = listing => {
  if (listing?.attributes?.state === LISTING_STATE_CLOSED) {
    return 'closed';
  }
  return listing?.currentStock?.attributes?.quantity === 0 ? 'sold' : null;
};

/**
 * Loads the matched listings, with what their cards need, into the page's listing data.
 * Used with dispatch: dispatch(fetchMatchListings(ids, config)).
 *
 * @returns {Promise<Array<string>>} the ids of those still in stock, in the same order
 */
export const fetchMatchListings = (ids, config) => (dispatch, getState, sdk) => {
  if (!ids || ids.length === 0) {
    return Promise.resolve([]);
  }
  const {
    aspectWidth = 1,
    aspectHeight = 1,
    variantPrefix = 'listing-card',
  } = config.layout.listingImage;
  const aspectRatio = aspectHeight / aspectWidth;
  return sdk.listings
    .query({
      ids: ids.join(','),
      include: ['author', 'images', 'currentStock'],
      'fields.image': [
        'variants.scaled-small',
        'variants.scaled-medium',
        `variants.${variantPrefix}`,
        `variants.${variantPrefix}-2x`,
      ],
      ...createImageVariantConfig(`${variantPrefix}`, 400, aspectRatio),
      ...createImageVariantConfig(`${variantPrefix}-2x`, 800, aspectRatio),
      'limit.images': 1,
    })
    .then(response => {
      dispatch(addMarketplaceEntities(response, { listingFields: config.listing?.listingFields }));
      const included = response.data.included || [];
      const inStock = (response.data.data || [])
        .filter(l => {
          const ref = l.relationships?.currentStock?.data;
          const stock = ref
            ? included.find(i => i.type === 'stock' && i.id.uuid === ref.id.uuid)
            : null;
          return !stock || stock.attributes?.quantity > 0;
        })
        .map(l => l.id.uuid);
      return ids.filter(id => inStock.includes(id));
    })
    .catch(() => []);
};
