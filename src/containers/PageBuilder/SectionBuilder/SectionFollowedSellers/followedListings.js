import { addMarketplaceEntities } from '../../../../ducks/marketplaceData.duck';
import { denormalisedResponseEntities } from '../../../../util/data';
import { createImageVariantConfig } from '../../../../util/sdkLoader';
import { validListingTypeParams } from '../../../../util/capeswapCollection';

import { listingFields } from '../SectionPickedForYou/pickedForYou';

const timeOf = listing => {
  const at = listing?.attributes?.createdAt;
  const time = at ? new Date(at).getTime() : NaN;
  return Number.isFinite(time) ? time : 0;
};

/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): the listings for the home shelf "From
 * sellers you follow". The newest listings that can be bought from the sellers the member
 * followed last: one small search for each seller, then all of them together, newest first.
 *
 * One seller's search failing leaves that seller out. Only when every search failed does the
 * shelf say that it could not load.
 *
 * @param {Object} params
 * @param {Object} params.config the app configuration
 * @param {Array<string>} params.sellerIds the sellers to ask for, the most important first
 * @param {Object?} params.settings configCapeSwapBuying.follows
 * @returns {Function} a thunk. It resolves to { ids: Array<UUID>, failed: boolean } and never
 *   rejects.
 */
export const loadFollowedListings = params => (dispatch, getState, sdk) => {
  const { config, sellerIds = [], settings = {} } = params;
  const sellers = sellerIds.slice(0, settings.shelfSellers || 6);
  const perSeller = settings.shelfPerSeller || 4;
  const count = settings.shelfCount || 12;
  if (sellers.length === 0) {
    return Promise.resolve({ ids: [], failed: false });
  }

  const { aspectWidth = 1, aspectHeight = 1, variantPrefix = 'listing-card' } =
    config?.layout?.listingImage || {};
  const aspectRatio = aspectHeight / aspectWidth;

  // In a promise, so a missing connection gives "could not load" instead of a crash
  const query = sellerId =>
    Promise.resolve()
      .then(() =>
        sdk.listings.query({
          ...validListingTypeParams(config?.listing?.listingTypes),
          author_id: sellerId,
          minStock: 1,
          stockMode: 'match-undefined',
          include: ['images', 'author'],
          'fields.listing': listingFields,
          'fields.image': [`variants.${variantPrefix}`, `variants.${variantPrefix}-2x`],
          ...createImageVariantConfig(`${variantPrefix}`, 400, aspectRatio),
          ...createImageVariantConfig(`${variantPrefix}-2x`, 800, aspectRatio),
          'limit.images': 1,
          sort: 'createdAt',
          perPage: perSeller,
        })
      )
      .then(response => {
        dispatch(addMarketplaceEntities(response));
        return { ok: true, listings: denormalisedResponseEntities(response) };
      })
      .catch(() => ({ ok: false, listings: [] }));

  return Promise.all(sellers.map(query)).then(answers => {
    const all = answers
      .flatMap(answer => answer.listings)
      // Only a followed seller's own listings, each once
      .filter(l => sellers.includes(`${l?.author?.id?.uuid || ''}`.toLowerCase()))
      .filter((l, i, list) => list.findIndex(other => other.id.uuid === l.id.uuid) === i)
      .sort((a, b) => timeOf(b) - timeOf(a))
      .slice(0, count);
    return { ids: all.map(l => l.id), failed: answers.every(answer => !answer.ok) };
  });
};
