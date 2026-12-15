/**
 * CapeSwap Quick list and Boost trust (fix #28 of the "50 fixes" job): which trust parts fit a
 * listing, which are done, and which must be done before it's published.
 *
 * The numbers and item types are in src/config/configCapeSwapTrustLevel.js.
 */
import configFirsts from '../config/configFirsts';
import configTrust from '../config/configCapeSwapTrustLevel';
import { BOX_FACES, BOX_FLAW_TYPES, protectorOf } from './capeswapFirstsCore';
import {
  CARE_KEYS,
  LIGHTS_TESTED,
  STICKER_SHOWN,
  brandNamesOf,
  hasBoxToMap,
  labelledImageOf,
} from './capeswapFirstsFields';
import {
  fingerprintSpotsOf,
  isFingerprintRequired,
  receiptStatusOf,
  stickerBrandOf,
} from './capeswapProofCore';

// The Console answers that mean there is no box to map (a loose item, a graded slab)
export const BOX_MAP_RULES = {
  skipBox: configFirsts.boxMapSkipBoxOptions,
  skipCondition: configFirsts.boxMapSkipConditionOptions,
  // CapeSwap trust rebuild (2-1): a professionally graded item (it has a grading company)
  skipGraded: true,
  // Categories whose items have no box (comics)
  skipCategories: configFirsts.noBoxCategories,
};

const PROTECTOR_RULES = {
  types: configFirsts.protectorTypes,
  maxCents: configFirsts.protectorMaxCents,
};

// Each trust part's feature switch (configFirsts.js)
const SWITCH_OF = {
  care: 'careBadges',
  boxMap: 'boxMap',
  sticker: 'stickerCheck',
  edition: 'editionGuard',
  retail: 'retailCheck',
  receipt: 'receiptOnFile',
  protector: 'protector',
  fingerprint: 'returnFingerprint',
};

// The sell form step each part is in
export const TRUST_PART_TAB = {
  care: 'care',
  boxMap: 'box-condition',
  sticker: 'proof',
  edition: 'proof',
  retail: 'pricing-and-stock',
  receipt: 'proof',
  protector: 'pricing-and-stock',
  fingerprint: 'proof',
};

/**
 * Does this part fit the item type (the "Category" field, publicData.categoryLevel1)?
 * A listing without an item type yet gets every part.
 *
 * @param {string} part e.g. 'edition'
 * @param {Object?} publicData
 * @returns {boolean}
 */
export const partFitsItemType = (part, publicData) => {
  const itemType = publicData?.categoryLevel1;
  const skip = configTrust.skipForItemTypes?.[part] || [];
  return !itemType || !skip.includes(itemType);
};

/**
 * Care is done once its answers were saved, with the "lit up" photo when the item has lights
 * or sound.
 *
 * @param {Object} listing
 * @returns {boolean}
 */
export const isCareDone = listing => {
  const publicData = listing?.attributes?.publicData || {};
  const answered = CARE_KEYS.every(key => typeof publicData[key] === 'boolean');
  if (!answered) {
    return false;
  }
  return publicData.lightsUp !== true || !!labelledImageOf(listing, LIGHTS_TESTED);
};

/**
 * Box condition is done with "No box flaws", or with at least one dot, each with a flaw type.
 *
 * @param {Object} listing
 * @returns {boolean}
 */
export const isBoxMapDone = listing => {
  const publicData = listing?.attributes?.publicData || {};
  if (publicData.boxNoFlaws === true) {
    return true;
  }
  const flaws = publicData.boxFlaws;
  return (
    Array.isArray(flaws) &&
    flaws.length > 0 &&
    flaws.every(f => BOX_FACES.includes(f?.face) && BOX_FLAW_TYPES.includes(f?.type))
  );
};

const hasStickerBrand = (listing, listingFields) =>
  !!stickerBrandOf(
    brandNamesOf(listing?.attributes?.publicData, listingFields),
    configFirsts.stickerBrands
  );

const fits = (part, listing, listingFields) => {
  const publicData = listing?.attributes?.publicData;
  if (part === 'boxMap') {
    return hasBoxToMap(publicData, BOX_MAP_RULES);
  }
  if (part === 'sticker') {
    return hasStickerBrand(listing, listingFields);
  }
  return partFitsItemType(part, publicData);
};

const isDone = (part, listing) => {
  const { publicData = {}, privateData, metadata } = listing?.attributes || {};
  switch (part) {
    case 'care':
      return isCareDone(listing);
    case 'boxMap':
      return isBoxMapDone(listing);
    case 'sticker':
      return publicData.noSticker === true || !!labelledImageOf(listing, STICKER_SHOWN);
    case 'edition':
      return Number.isInteger(publicData.editionNumber) && Number.isInteger(publicData.editionSize);
    case 'retail':
      return Number.isInteger(publicData.retailPrice) && publicData.retailPrice > 0;
    case 'receipt':
      // Waiting for the CapeSwap team counts. A rejected receipt can be sent again.
      return ['pending', 'approved'].includes(receiptStatusOf(metadata));
    case 'protector':
      return !!protectorOf(publicData, PROTECTOR_RULES);
    case 'fingerprint':
      return fingerprintSpotsOf(privateData).length > 0;
    default:
      return false;
  }
};

/**
 * Must this part be done before the listing is published? Only where the part's own rule says
 * so: a box to map, a brand on the sticker list, and the return fingerprint from $100.
 *
 * @param {string} part
 * @param {Object} listing
 * @returns {boolean}
 */
export const isTrustPartRequired = (part, listing) => {
  if (part === 'boxMap' || part === 'sticker') {
    return true;
  }
  if (part === 'fingerprint') {
    return isFingerprintRequired(
      listing?.attributes?.price,
      configFirsts.fingerprintRequiredFromCents
    );
  }
  return false;
};

/**
 * The trust parts this listing gets, in order: those switched on that fit the item.
 *
 * @param {Object} listing
 * @param {Object} options
 * @param {Object} options.firsts the switches, { careBadges: true, ... }
 * @param {Array<Object>?} options.listingFields config.listing.listingFields, for the brand
 * @returns {Array<{ id: string, tab: string, done: boolean, required: boolean }>}
 */
export const trustPartsOf = (listing, { firsts, listingFields } = {}) => {
  const on = firsts || {};
  return configTrust.parts
    .filter(part => on[SWITCH_OF[part]] && fits(part, listing, listingFields))
    .map(part => ({
      id: part,
      tab: TRUST_PART_TAB[part],
      done: isDone(part, listing),
      required: isTrustPartRequired(part, listing),
    }));
};

/**
 * "Trust level 3 of 6": how many of the listing's trust parts are done.
 *
 * @param {Array<Object>} parts from trustPartsOf
 * @returns {{ done: number, total: number }}
 */
export const trustLevelOf = parts => ({
  done: parts.filter(p => p.done).length,
  total: parts.length,
});
