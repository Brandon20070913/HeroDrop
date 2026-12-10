import { addMarketplaceEntities } from '../../../../ducks/marketplaceData.duck';
import { denormalisedResponseEntities } from '../../../../util/data';
import { createImageVariantConfig } from '../../../../util/sdkLoader';
import { validListingTypeParams } from '../../../../util/capeswapCollection';
import {
  pickListings,
  pickTrending,
  seedSearch,
  seedsOf,
} from '../../../../util/capeswapHomeSections';
import * as log from '../../../../util/log';

// How many hearted or viewed listings are read to find out what the visitor likes
const MAX_SEED_LISTINGS = 10;
// How many kinds of item (universe and category) are searched for at most
const MAX_SEEDS = 3;
// How many results each search asks for
const PER_SEARCH = 24;
// How many of the newest listings "Just listed" picks from
const NEWEST_POOL = 60;

export const PICKS_FROM_HEARTS = 'hearts';
export const PICKS_FROM_VIEWED = 'viewed';
export const PICKS_TRENDING = 'trending';

const listingFields = [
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
  'publicData.unitType',
  'publicData.priceVariationsEnabled',
  'publicData.priceVariants',
  'publicData.universe',
  'publicData.categoryLevel1',
  'publicData.capeswapAltText',
];

/**
 * CapeSwap Picked For You: find the listings to show one visitor. In this order:
 *
 * 1. Signed in with hearts: listings of the same universe and category as their most recent
 *    hearted listings. Not one they hearted already, and not their own.
 * 2. Otherwise, from what this browser looked at last (kept on the visitor's own device):
 *    listings like those. Not the ones they looked at already.
 * 3. Otherwise, the newest listings, mixed across universes (at most a few from each).
 *
 * A step that finds fewer than `minimum` listings hands over to the next one.
 *
 * @param {Object} params
 * @param {Object} params.config the app configuration
 * @param {string?} params.ownUserId the signed-in user's ID: their own listings are left out
 * @param {Array<string>} params.heartedIds the hearted listing IDs, the most recent last
 * @param {Array<string>} params.viewedIds the recently viewed listing IDs, the most recent first
 * @param {Object} params.settings configHomeSections.pickedForYou
 * @returns {Function} a thunk. It resolves to { kind, title, ids } (ids are UUIDs), with
 *   kind null when no step found enough.
 */
export const loadPicks = params => (dispatch, getState, sdk) => {
  const { config, ownUserId = null, heartedIds = [], viewedIds = [], settings = {} } = params;
  const count = settings.count || 12;
  const minimum = settings.minimum || 4;
  const perUniverse = settings.perUniverse || 2;

  const { aspectWidth = 1, aspectHeight = 1, variantPrefix = 'listing-card' } =
    config?.layout?.listingImage || {};
  const aspectRatio = aspectHeight / aspectWidth;

  // In a promise, so a missing connection gives "nothing to show" instead of a crash
  const query = extra =>
    Promise.resolve()
      .then(() =>
        sdk.listings.query({
          ...validListingTypeParams(config?.listing?.listingTypes),
          minStock: 1,
          stockMode: 'match-undefined',
          include: ['images', 'author'],
          'fields.listing': listingFields,
          'fields.image': [`variants.${variantPrefix}`, `variants.${variantPrefix}-2x`],
          ...createImageVariantConfig(`${variantPrefix}`, 400, aspectRatio),
          ...createImageVariantConfig(`${variantPrefix}-2x`, 800, aspectRatio),
          'limit.images': 1,
          ...extra,
        })
      )
      .then(response => {
        dispatch(addMarketplaceEntities(response));
        return denormalisedResponseEntities(response);
      });

  // Listings like the given ones (the most recent first), or null when there are not enough
  const similarTo = (sourceIds, excludeIds) => {
    const ids = sourceIds.slice(0, MAX_SEED_LISTINGS);
    if (ids.length === 0) {
      return Promise.resolve(null);
    }
    return query({ ids, perPage: ids.length }).then(sources => {
      // In the order of the IDs, the most recent first
      const ordered = ids.map(id => sources.find(l => l.id.uuid === id)).filter(Boolean);
      const seeds = seedsOf(ordered, MAX_SEEDS);
      if (seeds.length === 0) {
        return null;
      }
      return Promise.all(
        seeds.map(seed => query({ ...seedSearch(seed), sort: 'createdAt', perPage: PER_SEARCH }))
      ).then(resultsBySeed => {
        const picked = pickListings(resultsBySeed.flat(), { excludeIds, ownUserId, count });
        // The listing named in "Because you hearted ...": the first one whose kind gave a pick
        const firstSeed = seeds.find((seed, i) => resultsBySeed[i].some(l => picked.includes(l)));
        return picked.length >= minimum ? { picked, title: firstSeed?.title || '' } : null;
      });
    });
  };

  const done = (kind, picked, title = '') => ({ kind, title, ids: picked.map(l => l.id) });

  const recentHearts = heartedIds.slice(-MAX_SEED_LISTINGS).reverse();
  return similarTo(recentHearts, heartedIds)
    .then(fromHearts => {
      if (fromHearts) {
        return done(PICKS_FROM_HEARTS, fromHearts.picked, fromHearts.title);
      }
      const viewed = viewedIds.filter(id => !heartedIds.includes(id));
      return similarTo(viewed, [...viewedIds, ...heartedIds]).then(fromViewed => {
        if (fromViewed) {
          return done(PICKS_FROM_VIEWED, fromViewed.picked);
        }
        return query({ sort: 'createdAt', perPage: NEWEST_POOL }).then(newest => {
          const picked = pickTrending(newest, { perUniverse, count, ownUserId });
          return picked.length >= minimum
            ? done(PICKS_TRENDING, picked)
            : { kind: null, title: '', ids: [] };
        });
      });
    })
    .catch(e => {
      log.error(e, 'capeswap-picked-for-you-failed', {});
      return { kind: null, title: '', ids: [] };
    });
};
