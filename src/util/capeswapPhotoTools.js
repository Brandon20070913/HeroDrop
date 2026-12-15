/**
 * CapeSwap "the new 12 features", 6: photo tools in the sell form (user friction 39): several
 * photos at once, "Make cover", and "Rotate" for a sideways photo.
 */
import { types as sdkTypes } from './sdkLoader';
import { imageIdsOf, savedImageIdOf } from './capeswapPhotoSlots';

const { UUID } = sdkTypes;

// The biggest copies Sharetribe makes of every photo, biggest first (2400 and 1200 pixels)
const LARGE_VARIANTS = ['scaled-xlarge', 'scaled-large'];

/**
 * Does the image carry any of these IDs (its upload ID or its saved ID)?
 *
 * @param {Object} image
 * @param {Array<string>?} ids
 * @returns {boolean}
 */
export const hasAnyId = (image, ids) =>
  !!image && Array.isArray(ids) && imageIdsOf(image).some(id => ids.includes(id));

/**
 * The photos with the chosen cover first; the rest keep their order. Unchanged when no photo
 * is the chosen one.
 *
 * @param {Array<Object>} images
 * @param {Array<string>?} coverIds the chosen photo's IDs
 * @returns {Array<Object>}
 */
export const withCoverFirst = (images, coverIds) => {
  const list = images || [];
  const cover = list.find(image => hasAnyId(image, coverIds));
  return cover ? [cover, ...list.filter(image => image !== cover)] : list;
};

/**
 * What the listing saves about the cover: { coverPhoto: <saved image ID> }, or null to clear it
 * when the chosen photo is gone.
 *
 * @param {Array<Object>} images
 * @param {Array<string>?} coverIds
 * @returns {{ coverPhoto: string|null }}
 */
export const coverPhotoUpdate = (images, coverIds) => {
  const cover = (images || []).find(image => hasAnyId(image, coverIds));
  return { coverPhoto: cover ? savedImageIdOf(cover) : null };
};

/**
 * The cover chosen before, as saved on the listing.
 *
 * @param {Object?} publicData
 * @returns {Array<string>|null}
 */
export const savedCoverIds = publicData =>
  typeof publicData?.coverPhoto === 'string' && publicData.coverPhoto
    ? [publicData.coverPhoto]
    : null;

/**
 * A large copy of a photo already saved on the listing, as a file, to turn it. (The sell form
 * only loads small copies, and turning one of those would make the photo blurrier.)
 *
 * @param {Object|string} listingId
 * @param {string} imageId the saved image's ID
 * @returns {Function} a thunk: Promise<Blob>
 */
export const fetchLargePhoto = (listingId, imageId) => (dispatch, getState, sdk) => {
  const id = typeof listingId === 'string' ? new UUID(listingId) : listingId;
  return sdk.ownListings
    .show({
      id,
      include: ['images'],
      'fields.image': LARGE_VARIANTS.map(name => `variants.${name}`),
    })
    .then(response => {
      const image = (response?.data?.included || []).find(
        entity => entity?.type === 'image' && entity?.id?.uuid === imageId
      );
      const variants = image?.attributes?.variants || {};
      const url = LARGE_VARIANTS.map(name => variants[name]?.url).find(Boolean);
      if (!url) {
        throw new Error('no-large-photo');
      }
      // The photo host allows this (connect-src in server/csp.js)
      return window.fetch(url, { mode: 'cors', cache: 'no-store' });
    })
    .then(res => {
      if (!res.ok) {
        throw new Error(`photo-${res.status}`);
      }
      return res.blob();
    });
};
