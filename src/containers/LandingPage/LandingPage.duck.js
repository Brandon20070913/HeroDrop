import { fetchPageAssets } from '../../ducks/hostedAssets.duck';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import { createImageVariantConfig } from '../../util/sdkLoader';
import { denormalisedResponseEntities } from '../../util/data';
import { isForbiddenError, storableError } from '../../util/errors';
import { isCollectionItem, validListingTypeParams } from '../../util/capeswapCollection';
import * as log from '../../util/log';
import configHomeSections from '../../config/configHomeSections';

export const ASSET_NAME = 'landing-page';

// CapeSwap Fresh Drops: a few more listings are asked for than are shown, because collection
// items (never for sale) are skipped
const FRESH_DROPS_EXTRA = 12;

// ================ Action types ================ //

export const FETCH_FRESH_DROPS_REQUEST = 'app/LandingPage/FETCH_FRESH_DROPS_REQUEST';
export const FETCH_FRESH_DROPS_SUCCESS = 'app/LandingPage/FETCH_FRESH_DROPS_SUCCESS';
export const FETCH_FRESH_DROPS_ERROR = 'app/LandingPage/FETCH_FRESH_DROPS_ERROR';

// ================ Reducer ================ //

const initialState = {
  freshDropIds: [],
  freshDropsFetched: false,
  freshDropsInProgress: false,
  freshDropsError: null,
  // When the listings were loaded: "Listed 2h ago" is measured from it until the page runs in
  // the browser, so the server and the browser write the same words
  freshDropsAt: null,
};

export default function landingPageReducer(state = initialState, action = {}) {
  const { type, payload } = action;
  switch (type) {
    case FETCH_FRESH_DROPS_REQUEST:
      return { ...state, freshDropsInProgress: true, freshDropsError: null };
    case FETCH_FRESH_DROPS_SUCCESS:
      return {
        ...state,
        freshDropIds: payload.ids,
        freshDropsAt: payload.at,
        freshDropsFetched: true,
        freshDropsInProgress: false,
      };
    case FETCH_FRESH_DROPS_ERROR:
      return { ...state, freshDropsInProgress: false, freshDropsError: payload };
    default:
      return state;
  }
}

// ================ Helpers ================ //

/**
 * CapeSwap Fresh Drops: the newest published listings, newest first, at most `count`.
 * Collection items (never for sale) are left out. A listing without a photo is kept: it shows
 * the same pastel dotted tile as on the search page (round 2, fix 3). Leaving it out hid live
 * listings and filled their spots with sold items.
 *
 * @param {Array<Object>} listings the search results, newest first, with their images joined
 * @param {number} count the most to keep
 * @returns {Array<Object>} the listings to show
 */
export const freshDropsOf = (listings, count) =>
  (listings || []).filter(l => !isCollectionItem(l)).slice(0, count);

// ================ Thunks ================ //

/**
 * CapeSwap Fresh Drops: load the newest listings. It runs with the page's data, so on the
 * server too: the home page arrives with the Fresh Drops tiles already in it.
 *
 * @param {Object} config the app configuration
 */
export const fetchFreshDrops = config => (dispatch, getState, sdk) => {
  const count = configHomeSections.freshDrops?.count || 12;
  if (configHomeSections.sections?.freshDrops === false) {
    return Promise.resolve();
  }

  const { aspectWidth = 1, aspectHeight = 1, variantPrefix = 'listing-card' } =
    config?.layout?.listingImage || {};
  const aspectRatio = aspectHeight / aspectWidth;

  dispatch({ type: FETCH_FRESH_DROPS_REQUEST });
  // Inside a promise, so a missing connection ends in the error branch below, never in a crash
  return Promise.resolve()
    .then(() =>
      sdk.listings.query({
        ...validListingTypeParams(config?.listing?.listingTypes),
        sort: 'createdAt',
        perPage: count + FRESH_DROPS_EXTRA,
        page: 1,
        minStock: 1,
        stockMode: 'match-undefined',
        include: ['images'],
        'fields.listing': [
          'title',
          'price',
          'createdAt',
          'state',
          'deleted',
          'publicData.listingType',
          'publicData.transactionProcessAlias',
          // CapeSwap Family Mode (10): mature listings are hidden while it is on
          'publicData.mature',
          'metadata.matureFlag',
          // CapeSwap Ships to my country (12): where the listing ships
          'publicData.shipsTo',
          'publicData.shipsInternationally',
          // CapeSwap launch basics, Build 1: the card's "Ships to" line is for shipped items only
          'publicData.shippingEnabled',
          'publicData.unitType',
          'publicData.priceVariationsEnabled',
          'publicData.priceVariants',
          'publicData.capeswapAltText',
          // CapeSwap Shop sales (22 features, 14): a running sale, for the crossed-out price
          'publicData.capeswapSale',
        ],
        'fields.image': [`variants.${variantPrefix}`, `variants.${variantPrefix}-2x`],
        ...createImageVariantConfig(`${variantPrefix}`, 400, aspectRatio),
        ...createImageVariantConfig(`${variantPrefix}-2x`, 800, aspectRatio),
        'limit.images': 1,
      })
    )
    .then(response => {
      dispatch(addMarketplaceEntities(response));
      // The listings with their images joined, newest first, as the search returned them
      const ids = freshDropsOf(denormalisedResponseEntities(response), count).map(l => l.id);
      dispatch({ type: FETCH_FRESH_DROPS_SUCCESS, payload: { ids, at: Date.now() } });
      return ids;
    })
    .catch(e => {
      // Private marketplace / pending-approval users get 403 on listings.query
      log.error(e, 'capeswap-fresh-drops-fetch-failed', {}, { skipSentry: isForbiddenError(e) });
      dispatch({ type: FETCH_FRESH_DROPS_ERROR, payload: storableError(e) });
    });
};

export const loadData = (params, search, config) => dispatch => {
  const pageAsset = { landingPage: `content/pages/${ASSET_NAME}.json` };
  return Promise.all([
    dispatch(fetchPageAssets(pageAsset, true)),
    dispatch(fetchFreshDrops(config)),
  ]);
};
