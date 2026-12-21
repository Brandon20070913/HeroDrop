/**
 * CapeSwap anti-swap, round 2 (ANTI_SWAP_PLUS): the rules, with no Sharetribe calls so they can
 * be tested. Shared by the server (its checks before an order ships or gets a claim) and the
 * website (what it shows). The numbers are in src/config/configAntiSwap.js.
 *
 *   itemCentsOf             the order's item price, without shipping
 *   isAntiSwapValue         is that $150 or more?
 *   needsPackingPhotos      gap 1: must the seller add packing photos before shipping?
 *   packingPhotosStateOf    gap 1: which packing photos are saved and which are missing
 *   claimNeedsVideoFor      gap 1: must a claim on this order carry the unboxing video?
 *   trustedMinCents         gap 2: the lowest price "Only sell to trusted buyers" works at
 *   originalDetailsOf       gap 3: the browser's report on a claim photo's original file,
 *                           cleaned
 *
 * TODO: Brandon + lawyer review before prod (the $150 rules are new policy).
 */
const settings = require('../config/configAntiSwap');
const sealedSettings = require('../config/configSealedProtection');
const { itemPriceCentsOf } = require('./capeswapShipPhotoCore');

const isText = v => typeof v === 'string' && v.trim().length > 0;

/**
 * The order's item price in cents: its item lines (the item or accepted offer, and every item
 * of a bundle), without shipping, fees or discounts.
 *
 * @param {Object} tx an order with attributes.lineItems
 * @returns {number}
 */
const itemCentsOf = tx => itemPriceCentsOf(tx);

/**
 * Is this many cents $150 or more?
 *
 * @param {number} cents
 * @returns {boolean}
 */
const isAntiSwapValue = cents => Number.isFinite(cents) && cents >= settings.minCents;

/**
 * Gap 1: an open or loose item of $150 or more, shipped (not picked up), needs packing photos
 * before it can be marked shipped. A factory sealed item has its own box photos instead.
 *
 * @param {Object} params
 * @param {boolean} params.on the switch (and the sealed item protection) is on
 * @param {boolean} params.sealed the order is for a factory sealed item
 * @param {boolean} params.pickup the order is picked up
 * @param {number} params.itemCents the order's item price
 * @returns {boolean}
 */
const needsPackingPhotos = ({ on, sealed, pickup, itemCents }) =>
  !!on && !sealed && !pickup && isAntiSwapValue(itemCents);

/**
 * The packing photos saved on the order, and which slots are still missing.
 *
 * @param {Object?} saved the order's metadata capeswapPackingPhotos
 * @returns {{ slots: Array<{ slot, saved }>, missing: string[], done: boolean, tag: string|null }}
 */
const packingPhotosStateOf = saved => {
  const photos = saved && typeof saved.photos === 'object' && saved.photos ? saved.photos : {};
  const slots = settings.packingPhotoSlots.map(slot => {
    const photo = photos[slot];
    return { slot, saved: !!(photo && isText(photo.photoKey)) };
  });
  const missing = slots.filter(s => !s.saved).map(s => s.slot);
  return {
    slots,
    missing,
    done: missing.length === 0,
    tag: isText(saved?.tag) ? saved.tag.trim() : null,
  };
};

/**
 * Gap 1: does a claim on this order need the unboxing video (unless it "never arrived")? A
 * factory sealed item always does; while the switch is on, so does any order of $150 or more.
 *
 * @param {Object} params
 * @param {boolean} params.on
 * @param {boolean} params.sealed
 * @param {number} params.itemCents
 * @returns {boolean}
 */
const claimNeedsVideoFor = ({ on, sealed, itemCents }) =>
  !!sealed || (!!on && isAntiSwapValue(itemCents));

/**
 * Gap 2: "Only sell to trusted buyers" can be turned on from this price, in cents: $150 while
 * the switch is on, else $500 (the sealed item protection's own rule).
 *
 * @param {boolean} on
 * @returns {number}
 */
const trustedMinCents = on => (on ? settings.minCents : sealedSettings.trusted.minPriceInCents);

// ---------------------------------------------------------------- gap 3: original photo details

const SHA256 = /^[0-9a-f]{64}$/;
const SAFE_TEXT = /^[\x20-\x7e]{1,80}$/;
const DETAIL_NAMES = ['exif', 'xmp', 'iptc', 'comment', 'text', 'unchecked'];
const KINDS = ['jpeg', 'png', 'gif', 'webp', 'heic', 'avif', 'unknown'];

const textOrNull = v => (typeof v === 'string' && SAFE_TEXT.test(v) ? v : null);
const isoOrNull = v =>
  typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : null;

/**
 * The browser's report on the file the member picked, before it was made smaller: cleaned, so
 * only these fields, in these shapes, are ever kept. The browser can be lied to, so CapeSwap
 * treats this as what the member's device said, not as proof. The fingerprint lets CapeSwap
 * check a file the member sends later: the same file gives the same SHA-256.
 *
 * Never kept: the place a photo was taken (only whether it had one) or the file's name.
 *
 * @param {string|Object?} raw the header's JSON, or the object
 * @returns {Object|null} null when it can't be read
 */
const originalDetailsOf = raw => {
  let value = raw;
  if (typeof raw === 'string') {
    if (raw.length > settings.originalHeaderMax) {
      return null;
    }
    try {
      value = JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }
  if (!value || typeof value !== 'object' || !SHA256.test(value.sha256 || '')) {
    return null;
  }
  const size = Number.isInteger(value.bytes) && value.bytes > 0 ? value.bytes : null;
  return {
    sha256: value.sha256,
    bytes: size,
    type:
      typeof value.type === 'string' && /^[a-z0-9.+/-]{1,40}$/.test(value.type) ? value.type : null,
    kind: KINDS.includes(value.kind) ? value.kind : null,
    lastModified: isoOrNull(value.lastModified),
    make: textOrNull(value.make),
    model: textOrNull(value.model),
    software: textOrNull(value.software),
    editedBy: textOrNull(value.editedBy),
    takenText: textOrNull(value.takenText),
    savedText: textOrNull(value.savedText),
    hasLocation: typeof value.hasLocation === 'boolean' ? value.hasLocation : null,
    aiSource: value.aiSource === true,
    c2pa: value.c2pa === true,
    details: Array.isArray(value.details)
      ? [...new Set(value.details.filter(d => DETAIL_NAMES.includes(d) || /^app\d{1,2}$/.test(d)))]
      : [],
  };
};

/**
 * Should CapeSwap look twice at this photo? Only a hint for the admin page: the file says an
 * editor or an AI touched it. Nothing is decided from it.
 *
 * @param {Object?} details originalDetailsOf's answer
 * @returns {boolean}
 */
// Content Credentials (c2pa) alone don't count: some phones add them to every camera photo.
// The admin pages show them as their own note.
const looksEdited = details =>
  !!details &&
  (details.aiSource ||
    /photoshop|lightroom|gimp|snapseed|picsart|facetune|canva|pixlr|affinity|firefly|midjourney|dall|stable diffusion|generative/i.test(
      `${details.software || ''} ${details.editedBy || ''}`
    ));

/**
 * What the server keeps next to a stored claim photo: the browser's report, the fingerprint of
 * the bytes the server got, and the fingerprint of the file it stored, with the time.
 *
 * @param {Object} params
 * @param {Object?} params.reported originalDetailsOf's answer
 * @param {string} params.receivedSha256
 * @param {number} params.receivedBytes
 * @param {string} params.storedSha256
 * @param {string} params.at ISO time
 * @returns {Object}
 */
const photoRecordOf = ({ reported, receivedSha256, receivedBytes, storedSha256, at }) => ({
  at,
  received: { sha256: receivedSha256, bytes: receivedBytes },
  storedSha256,
  ...(reported ? { original: reported } : {}),
});

module.exports = {
  itemCentsOf,
  isAntiSwapValue,
  needsPackingPhotos,
  packingPhotosStateOf,
  claimNeedsVideoFor,
  trustedMinCents,
  originalDetailsOf,
  looksEdited,
  photoRecordOf,
};
