/**
 * CapeSwap trust rebuild (4-3 and 1-4): required photo slots.
 *
 * A listing asks for named photos ("Front cover", "Spine" ...) set by its top category and the
 * seller's Box and Flaws answers. The lists are in src/config/configCapeSwapTrust.js
 * (photoSlots); the names are in en.json under "HeroDrop.photoSlots.".
 *
 * What is saved, in the listing's public data (the seller can edit both):
 * - photoSlots: { <image ID>: <slot ID> }, which photo fills which slot;
 * - photoSlotsSkipped: [<slot ID>], slots the seller said can't be photographed (only slots
 *   the config allows, for example a comic sealed in a grading case).
 *
 * The photos themselves are saved in slot order, then any extra photos.
 */
import trust from '../config/configCapeSwapTrust';
import { BOX, FLAWS } from './capeswapCondition';

export const isPhotoSlotsOn = () => trust.switches?.photoSlots === true;

const idString = id => (typeof id === 'string' ? id : id?.uuid || null);

/**
 * Every ID an image goes by (a new upload has a temporary ID and, once uploaded, its real one).
 *
 * @param {Object} image a listing image or an upload
 * @returns {Array<string>}
 */
export const imageIdsOf = image => [image?.id, image?.imageId].map(idString).filter(Boolean);

/**
 * The ID the image is saved under: the uploaded image's real ID, or the listing image's ID.
 *
 * @param {Object} image
 * @returns {string|null}
 */
export const savedImageIdOf = image => idString(image?.imageId) || idString(image?.id);

/**
 * The slots a listing asks for, in order. Nothing while the switch is off.
 *
 * @param {Object?} publicData the listing's public data (categoryLevel1, box, flaws)
 * @returns {Array<{id: string, canSkip: boolean}>}
 */
export const photoSlotsFor = publicData => {
  if (!isPhotoSlotsOn()) {
    return [];
  }
  const data = publicData || {};
  const list = (trust.photoSlots || {})[data.categoryLevel1] || [];
  const box = BOX.includes(data.box) ? data.box : null;
  const slots = list
    .filter(slot => !(box && (slot.skipWhenBox || []).includes(box)))
    .map(slot => ({ id: slot.id, canSkip: slot.sellerCanSkip === true }));
  const hasFlaw = FLAWS.includes(data.flaws) && data.flaws !== trust.noFlaws;
  return hasFlaw ? [...slots, { id: trust.flawPhotoSlot, canSkip: false }] : slots;
};

/**
 * The saved "which photo fills which slot", cleaned: { <image ID>: <slot ID> }.
 *
 * @param {Object?} publicData
 * @returns {Object}
 */
export const savedPhotoSlots = publicData => {
  const saved = publicData?.photoSlots;
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    return {};
  }
  return Object.keys(saved).reduce((map, imageId) => {
    const slotId = saved[imageId];
    return typeof slotId === 'string' && slotId ? { ...map, [imageId]: slotId } : map;
  }, {});
};

/**
 * The saved "can't take this photo" slots, only those the slots allow.
 *
 * @param {Object?} publicData
 * @param {Array<Object>} slots from photoSlotsFor
 * @returns {Array<string>} slot IDs
 */
export const savedSkippedSlots = (publicData, slots) => {
  const saved = Array.isArray(publicData?.photoSlotsSkipped) ? publicData.photoSlotsSkipped : [];
  return slots.filter(slot => slot.canSkip && saved.includes(slot.id)).map(slot => slot.id);
};

/**
 * Which image fills each slot, from a "image ID to slot ID" map and the images there are.
 * An image fills one slot at most; a slot holds the first image marked for it.
 *
 * @param {Array<Object>} slots from photoSlotsFor
 * @param {Object} slotMap { <any image ID>: <slot ID> }
 * @param {Array<Object>} images listing images or uploads
 * @returns {Object} { <slot ID>: image }
 */
export const slotImages = (slots, slotMap, images) => {
  const map = slotMap || {};
  return slots.reduce((filled, slot) => {
    const used = Object.values(filled);
    const image = (images || []).find(
      img => !used.includes(img) && imageIdsOf(img).some(id => map[id] === slot.id)
    );
    return image ? { ...filled, [slot.id]: image } : filled;
  }, {});
};

/**
 * The slots still without a photo (a slot the seller marked "can't take this photo" counts as
 * done).
 *
 * @param {Array<Object>} slots
 * @param {Object} filled from slotImages
 * @param {Array<string>} skipped slot IDs
 * @returns {Array<Object>} slots
 */
export const missingPhotoSlots = (slots, filled, skipped = []) =>
  slots.filter(slot => !filled[slot.id] && !(slot.canSkip && skipped.includes(slot.id)));

/**
 * The images in the order they are saved: the slot photos in slot order, then the others in
 * their own order.
 *
 * @param {Array<Object>} images
 * @param {Array<Object>} slots
 * @param {Object} filled from slotImages
 * @returns {Array<Object>}
 */
export const imagesInSlotOrder = (images, slots, filled) => {
  const slotted = slots.map(slot => filled[slot.id]).filter(Boolean);
  const others = (images || []).filter(img => !slotted.includes(img));
  return [...slotted, ...others];
};

/**
 * What the listing saves: { photoSlots: { <saved image ID>: <slot ID> }, photoSlotsSkipped }.
 * Slots the listing does not ask for any more are dropped.
 *
 * @param {Array<Object>} slots
 * @param {Object} filled from slotImages
 * @param {Array<string>} skipped slot IDs
 * @returns {Object}
 */
export const photoSlotsUpdate = (slots, filled, skipped = []) => {
  const photoSlots = slots.reduce((map, slot) => {
    const imageId = savedImageIdOf(filled[slot.id]);
    return imageId ? { ...map, [imageId]: slot.id } : map;
  }, {});
  const photoSlotsSkipped = slots
    .filter(slot => slot.canSkip && skipped.includes(slot.id) && !filled[slot.id])
    .map(slot => slot.id);
  return { photoSlots, photoSlotsSkipped };
};

/**
 * Is the photo step done? Every slot has a photo (or is a "can't take this photo" slot that
 * the seller ticked). True while the switch is off or the listing asks for no slots.
 *
 * @param {Object?} listing the listing (attributes.publicData, images)
 * @returns {boolean}
 */
export const arePhotoSlotsDone = listing => {
  const publicData = listing?.attributes?.publicData;
  const slots = photoSlotsFor(publicData);
  if (slots.length === 0) {
    return true;
  }
  const filled = slotImages(slots, savedPhotoSlots(publicData), listing?.images || []);
  return missingPhotoSlots(slots, filled, savedSkippedSlots(publicData, slots)).length === 0;
};

/**
 * For the listing page (1-4): the slot of each photo, and whether every slot is there.
 *
 * @param {Object?} listing
 * @returns {{labels: Object, complete: boolean, count: number, skipped: Array<string>}}
 *   labels: { <image ID>: <slot ID> }; count: the photos the listing asks for (without the
 *   skipped ones); skipped: the slots the seller couldn't photograph
 */
export const listingPhotoSlots = listing => {
  const publicData = listing?.attributes?.publicData;
  const slots = photoSlotsFor(publicData);
  const empty = { labels: {}, complete: false, count: 0, skipped: [] };
  if (slots.length === 0) {
    return empty;
  }
  const images = listing?.images || [];
  const filled = slotImages(slots, savedPhotoSlots(publicData), images);
  const skipped = savedSkippedSlots(publicData, slots).filter(id => !filled[id]);
  const labels = slots.reduce((map, slot) => {
    const imageId = savedImageIdOf(filled[slot.id]);
    return imageId ? { ...map, [imageId]: slot.id } : map;
  }, {});
  const missing = missingPhotoSlots(slots, filled, skipped);
  return {
    labels,
    complete: Object.keys(labels).length > 0 && missing.length === 0,
    count: slots.length - skipped.length,
    skipped,
  };
};
