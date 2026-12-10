import { denormalisedResponseEntities } from '../../util/data';
import { createImageVariantConfig } from '../../util/sdkLoader';
import { validListingTypeParams } from '../../util/capeswapCollection';
import { photoSearchOf } from '../../util/capeswapMegaMenu';
import * as log from '../../util/log';
import { isHiddenByFamilyMode } from '../../util/capeswapFamilyMode';

// How many of the newest listings are read to find one with a photo
const POOL = 8;

// The fields the photo and its price chip need
const LISTING_FIELDS = [
  'title',
  'price',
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
  'publicData.capeswapAltText',
];

// Loaded photos for this visit, by menu ID: a promise of the listing, or of null
const cache = new Map();
// The same, once the answer is in, so a menu opened again shows its photo at once
const results = new Map();

/**
 * Forget the loaded photos. For tests.
 */
export const clearMegaMenuPhotos = () => {
  cache.clear();
  results.clear();
};

// CapeSwap Family Mode (10): while a visitor has it on, the photo is never of a mature listing
const pickPhoto = (entry, familyMode) =>
  (familyMode ? entry?.familyListing : entry?.listing) || null;

/**
 * A menu's photo, when it was loaded already during this visit.
 *
 * @param {string} menuId
 * @param {boolean?} familyMode the visitor has Family Mode on
 * @returns {{ done: boolean, listing: Object|null }} done is false while it was never loaded
 */
export const peekMegaMenuPhoto = (menuId, familyMode = false) =>
  results.has(menuId)
    ? { done: true, listing: pickPhoto(results.get(menuId), familyMode) }
    : { done: false, listing: null };

/**
 * The promo photo of a menu: the newest listing of the menu's category that has a photo. It is
 * asked for the first time that menu opens and kept for the rest of the visit, so opening the
 * menu again asks for nothing.
 *
 * @param {Object} params
 * @param {Object} params.menu a menu of config/configMegaMenu.js
 * @param {Object} params.config the app configuration
 * @param {boolean?} params.familyMode the visitor has Family Mode on
 * @returns {Function} a thunk. It resolves to the listing (with its first image), or to null
 *   when there is none or it could not be loaded.
 */
export const loadMegaMenuPhoto = ({ menu, config, familyMode = false }) => (
  dispatch,
  getState,
  sdk
) => {
  const key = menu?.id;
  if (!key) {
    return Promise.resolve(null);
  }
  if (cache.has(key)) {
    return cache.get(key).then(entry => pickPhoto(entry, familyMode));
  }

  const { aspectWidth = 1, aspectHeight = 1, variantPrefix = 'listing-card' } =
    config?.layout?.listingImage || {};
  const aspectRatio = aspectHeight / aspectWidth;

  // In a promise, so a missing connection gives the emoji card instead of a crash
  const promise = Promise.resolve()
    .then(() =>
      sdk.listings.query({
        ...validListingTypeParams(config?.listing?.listingTypes),
        ...photoSearchOf(menu),
        minStock: 1,
        stockMode: 'match-undefined',
        sort: 'createdAt',
        perPage: POOL,
        include: ['images'],
        'fields.listing': LISTING_FIELDS,
        'fields.image': [`variants.${variantPrefix}`, `variants.${variantPrefix}-2x`],
        ...createImageVariantConfig(`${variantPrefix}`, 400, aspectRatio),
        ...createImageVariantConfig(`${variantPrefix}-2x`, 800, aspectRatio),
        'limit.images': 1,
      })
    )
    .then(response => {
      const withPhotos = denormalisedResponseEntities(response).filter(l => l?.images?.length > 0);
      const entry = {
        listing: withPhotos[0] || null,
        familyListing: withPhotos.find(l => !isHiddenByFamilyMode(l)) || null,
      };
      results.set(key, entry);
      return entry;
    })
    .catch(e => {
      log.error(e, 'capeswap-mega-menu-photo-failed', { menu: key });
      // Not kept, so the next time this menu opens it tries again
      cache.delete(key);
      return null;
    });

  cache.set(key, promise);
  return promise.then(entry => pickPhoto(entry, familyMode));
};
