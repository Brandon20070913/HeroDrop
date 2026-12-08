/**
 * CapeSwap 20 Firsts: the sell form's own steps.
 *
 * - Care (4) comes after Photos, because its "lit up" photo joins the listing photos.
 * - Box condition (1) comes after Care, because its dots point at the listing photos. It is
 *   there only for an item with a box (not loose, not a graded slab).
 * - Proof (Batch 2) comes last: the sticker or seal close-up (5) and the edition number (6).
 *
 * The last step of a new listing publishes it, so with these steps on, Photos says "Next".
 * Each step shows only while its switch is on.
 */
import configFirsts from '../../../../config/configFirsts';
import {
  CARE_KEYS,
  LIGHTS_TESTED,
  STICKER_SHOWN,
  brandNamesOf,
  hasBoxToMap,
  labelledImageOf,
} from '../../../../util/capeswapFirstsFields';
import { BOX_FACES, BOX_FLAW_TYPES } from '../../../../util/capeswapFirstsCore';
import {
  fingerprintSpotsOf,
  isFingerprintRequired,
  stickerBrandOf,
} from '../../../../util/capeswapProofCore';

export const CARE = 'care';
export const BOX_CONDITION = 'box-condition';
export const PROOF = 'proof';

// The features with a part in the Proof step
const PROOF_FEATURES = ['stickerCheck', 'editionGuard', 'receiptOnFile', 'returnFingerprint'];

// The Console answers that mean there is no box to map (a loose item, a graded slab)
export const BOX_MAP_RULES = {
  skipBox: configFirsts.boxMapSkipBoxOptions,
  skipCondition: configFirsts.boxMapSkipConditionOptions,
};

/**
 * The Firsts steps that follow Photos, in order.
 *
 * @param {Object} firsts the switches, { careBadges: true, ... }
 * @param {Object} listing
 * @param {Array<Object>?} listingFields config.listing.listingFields
 * @returns {Array<string>}
 */
export const firstsTabsAfterPhotos = (firsts, listing, listingFields) => {
  const on = firsts || {};
  const publicData = listing?.attributes?.publicData;
  return [
    ...(on.careBadges ? [CARE] : []),
    ...(on.boxMap && hasBoxToMap(publicData, BOX_MAP_RULES) ? [BOX_CONDITION] : []),
    ...(proofPartsOf(on, listing, listingFields).length > 0 ? [PROOF] : []),
  ];
};

/**
 * The parts of the Proof step this listing gets.
 *
 * - 'sticker': Sticker & Seal Check (5), when the listing's brand is on the sticker list.
 * - 'edition': Edition Number Guard (6), the optional edition number and size.
 *
 * @param {Object} firsts the switches
 * @param {Object} listing
 * @param {Array<Object>?} listingFields config.listing.listingFields, for the brand's label
 * @returns {Array<string>}
 */
export const proofPartsOf = (firsts, listing, listingFields) => {
  const on = firsts || {};
  if (!PROOF_FEATURES.some(id => on[id])) {
    return [];
  }
  const publicData = listing?.attributes?.publicData;
  const stickerBrand = stickerBrandOf(
    brandNamesOf(publicData, listingFields),
    configFirsts.stickerBrands
  );
  return [
    ...(on.stickerCheck && stickerBrand ? ['sticker'] : []),
    ...(on.editionGuard ? ['edition'] : []),
    ...(on.receiptOnFile ? ['receipt'] : []),
    ...(on.returnFingerprint ? ['fingerprint'] : []),
  ];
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

/**
 * Proof is done once what it requires is there: for a brand on the sticker list, the close-up
 * of the sticker or seal, or "My item has no sticker".
 *
 * @param {Object} listing
 * @param {Object} options { firsts, listingFields }
 * @returns {boolean}
 */
export const isProofDone = (listing, { firsts, listingFields } = {}) => {
  const parts = proofPartsOf(firsts, listing, listingFields);
  const publicData = listing?.attributes?.publicData || {};
  if (parts.includes('sticker')) {
    const stickerDone = publicData.noSticker === true || !!labelledImageOf(listing, STICKER_SHOWN);
    if (!stickerDone) {
      return false;
    }
  }
  // Return Fingerprint (16): the 2 close-ups are required from $100
  if (
    parts.includes('fingerprint') &&
    isFingerprintRequired(listing?.attributes?.price, configFirsts.fingerprintRequiredFromCents) &&
    fingerprintSpotsOf(listing?.attributes?.privateData).length === 0
  ) {
    return false;
  }
  return true;
};
