/**
 * CapeSwap "More from this seller" and "Similar items" (Rival Radar, finding 16): which listings
 * the two rows at the bottom of the item page show, and loading them.
 */
import { addMarketplaceEntities } from '../../../ducks/marketplaceData.duck';
import { createImageVariantConfig } from '../../../util/sdkLoader';
import { isCollectionItem, validListingTypeParams } from '../../../util/capeswapCollection';
import { isHiddenByFamilyMode } from '../../../util/capeswapFamilyMode';
import { LISTING_STATE_PUBLISHED } from '../../../util/types';

// The most cards in a row
export const MAX_ITEMS = 8;
// "Similar items" shows only with at least this many that aren't in the first row
export const MIN_SIMILAR = 3;
// Asked for in one search: more than a row, because some may be left out afterwards (Family Mode,
// blocked sellers, items that don't ship to the visitor)
const PER_PAGE = 24;

const NOTHING = { sellerIds: [], similarIds: [] };

const isSame = (a, b) => a?.id?.uuid === b?.id?.uuid;

/**
 * Loads the seller's newest open listings, and the newest ones like this listing: the same
 * category first (the same universe leading), then the same universe. Sold and closed ones, and
 * this listing itself, are left out.
 *
 * @param {Object} params
 * @param {Object} params.listing the listing of the page, with its author
 * @param {Object} params.config the app configuration
 * @param {boolean} params.withSimilar false asks for the seller's listings only
 * @returns {Function} a thunk. It resolves to { sellerIds, similarIds } (UUIDs, in order) and
 *   never rejects: a search that fails counts as one that found nothing.
 */
export const loadMoreItems = ({ listing, config, withSimilar }) => (dispatch, getState, sdk) => {
  const sellerId = listing?.author?.id?.uuid;
  const { categoryLevel1, universe } = listing?.attributes?.publicData || {};
  const { aspectWidth = 1, aspectHeight = 1, variantPrefix = 'listing-card' } =
    config?.layout?.listingImage || {};
  const aspectRatio = aspectHeight / aspectWidth;

  const search = params =>
    Promise.resolve()
      .then(() =>
        sdk.listings.query({
          ...validListingTypeParams(config?.listing?.listingTypes),
          ...params,
          minStock: 1,
          stockMode: 'match-undefined',
          include: ['author', 'images'],
          'fields.image': [`variants.${variantPrefix}`, `variants.${variantPrefix}-2x`],
          ...createImageVariantConfig(`${variantPrefix}`, 400, aspectRatio),
          ...createImageVariantConfig(`${variantPrefix}-2x`, 800, aspectRatio),
          'limit.images': 1,
          sort: 'createdAt',
          perPage: PER_PAGE,
        })
      )
      .then(response => {
        // This listing stays as the page loaded it: here it has one photo only
        const others = (response.data.data || []).filter(l => !isSame(l, listing));
        dispatch(
          addMarketplaceEntities(
            { ...response, data: { ...response.data, data: others } },
            { listingFields: config?.listing?.listingFields }
          )
        );
        return others;
      })
      .catch(() => []);

  if (!sellerId) {
    return Promise.resolve(NOTHING);
  }
  const idsOf = listings => listings.map(l => l.id);
  const isSameUniverse = l => !!universe && l.attributes?.publicData?.universe === universe;

  return Promise.all([
    search({ author_id: sellerId }),
    withSimilar && categoryLevel1 ? search({ pub_categoryLevel1: categoryLevel1 }) : [],
    withSimilar && universe ? search({ pub_universe: universe }) : [],
  ]).then(([ofSeller, ofCategory, ofUniverse]) => {
    const inOrder = [
      ...ofCategory.filter(isSameUniverse),
      ...ofCategory.filter(l => !isSameUniverse(l)),
      ...ofUniverse,
    ];
    const similar = inOrder.filter((l, i) => inOrder.findIndex(other => isSame(other, l)) === i);
    return { sellerIds: idsOf(ofSeller), similarIds: idsOf(similar) };
  });
};

/**
 * The cards of the two rows, for this visitor.
 *
 * @param {Object} params
 * @param {Object} params.listing the listing of the page
 * @param {Array<Object>} params.ofSeller the seller's listings, newest first
 * @param {Array<Object>} params.similar the listings like this one, closest first
 * @param {boolean} params.familyMode the visitor has Family Mode on
 * @param {Function} params.isBlocked (userId) => is there a block between the two?
 * @param {Function} params.isNotShipped (listing) => it doesn't ship to the visitor
 * @returns {{ sellerItems: Array<Object>, similarItems: Array<Object> }} empty rows aren't drawn
 */
export const pickMoreItems = ({
  listing,
  ofSeller = [],
  similar = [],
  familyMode = false,
  isBlocked = () => false,
  isNotShipped = () => false,
}) => {
  const canShow = l =>
    !isSame(l, listing) &&
    l?.attributes?.state === LISTING_STATE_PUBLISHED &&
    !l.attributes.deleted &&
    !isCollectionItem(l) &&
    !(familyMode && isHiddenByFamilyMode(l)) &&
    !isBlocked(l.author?.id?.uuid) &&
    !isNotShipped(l);

  const sellerItems = ofSeller.filter(canShow).slice(0, MAX_ITEMS);
  const others = similar
    .filter(canShow)
    .filter(l => !sellerItems.some(shown => isSame(shown, l)))
    .slice(0, MAX_ITEMS);
  return { sellerItems, similarItems: others.length >= MIN_SIMILAR ? others : [] };
};
