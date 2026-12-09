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
 *
 * Quick list (fix #28): a new listing gets only the steps it can't be published without: Box
 * condition for an item with a box, and Proof when the sticker close-up or the return
 * fingerprint is required. Care and the optional Proof parts wait for "Boost trust", after it's
 * live. The rules are in src/util/capeswapTrustLevel.js.
 */
import configFirsts from '../../../../config/configFirsts';
import {
  STICKER_SHOWN,
  brandNamesOf,
  hasBoxToMap,
  labelledImageOf,
} from '../../../../util/capeswapFirstsFields';
import {
  fingerprintSpotsOf,
  isFingerprintRequired,
  stickerBrandOf,
} from '../../../../util/capeswapProofCore';
import {
  BOX_MAP_RULES,
  isBoxMapDone,
  isCareDone,
  partFitsItemType,
} from '../../../../util/capeswapTrustLevel';

export { BOX_MAP_RULES, isBoxMapDone, isCareDone };

export const CARE = 'care';
export const BOX_CONDITION = 'box-condition';
export const PROOF = 'proof';

// The features with a part in the Proof step
const PROOF_FEATURES = ['stickerCheck', 'editionGuard', 'receiptOnFile', 'returnFingerprint'];

/**
 * The Firsts steps that follow Photos, in order.
 *
 * @param {Object} firsts the switches, { careBadges: true, ... }
 * @param {Object} listing
 * @param {Array<Object>?} listingFields config.listing.listingFields
 * @param {Object?} options
 * @param {boolean?} options.quickList a new listing (fix #28): only the required steps
 * @returns {Array<string>}
 */
export const firstsTabsAfterPhotos = (firsts, listing, listingFields, options = {}) => {
  const { quickList = false } = options;
  const on = firsts || {};
  const publicData = listing?.attributes?.publicData;
  const proofParts = proofPartsOf(on, listing, listingFields, { requiredOnly: quickList });
  return [
    ...(on.careBadges && !quickList ? [CARE] : []),
    ...(on.boxMap && hasBoxToMap(publicData, BOX_MAP_RULES) ? [BOX_CONDITION] : []),
    ...(proofParts.length > 0 ? [PROOF] : []),
  ];
};

/**
 * The parts of the Proof step this listing gets.
 *
 * - 'sticker': Sticker & Seal Check (5), when the listing's brand is on the sticker list.
 * - 'edition': Edition Number Guard (6), the optional edition number and size.
 * - 'receipt': Receipt on File (7), optional.
 * - 'fingerprint': Return Fingerprint (16), required from $100.
 *
 * Optional parts show only for the item types they fit (fix #28). With requiredOnly (a new
 * listing), only the sticker and a required fingerprint.
 *
 * @param {Object} firsts the switches
 * @param {Object} listing
 * @param {Array<Object>?} listingFields config.listing.listingFields, for the brand's label
 * @param {Object?} options
 * @param {boolean?} options.requiredOnly only what must be done before publishing
 * @returns {Array<string>}
 */
export const proofPartsOf = (firsts, listing, listingFields, options = {}) => {
  const { requiredOnly = false } = options;
  const on = firsts || {};
  if (!PROOF_FEATURES.some(id => on[id])) {
    return [];
  }
  const publicData = listing?.attributes?.publicData;
  const stickerBrand = stickerBrandOf(
    brandNamesOf(publicData, listingFields),
    configFirsts.stickerBrands
  );
  const fingerprintRequired = isFingerprintRequired(
    listing?.attributes?.price,
    configFirsts.fingerprintRequiredFromCents
  );
  const optionalPart = (id, isOn) =>
    isOn && !requiredOnly && partFitsItemType(id, publicData) ? [id] : [];
  return [
    ...(on.stickerCheck && stickerBrand ? ['sticker'] : []),
    ...optionalPart('edition', on.editionGuard),
    ...optionalPart('receipt', on.receiptOnFile),
    ...(on.returnFingerprint && (fingerprintRequired || !requiredOnly) ? ['fingerprint'] : []),
  ];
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
