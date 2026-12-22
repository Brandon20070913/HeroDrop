/**
 * CapeSwap feature 12, Sell another one: one tap copies a seller's own listing into a new draft.
 *
 * Copied: title, description, price, listing type, category, universe and the other item
 * details, shipping and pickup settings, and the box contents list.
 * Never copied: photos, the condition and its answers (and a graded item's grade and
 * certificate number), photo proof, privateData and the quantity. The copy starts with 1 in
 * stock: it is one more of the same item. Its privateData only says which listing it came from
 * (capeswapCopy.from), so Snap and list fills just the empty fields on it.
 *
 * No AI. The switch is SELL_ANOTHER_ENABLED.
 */
import { LISTING_STATE_DRAFT, LISTING_STATE_PENDING_APPROVAL } from './types';
import { isUnderReview, isClosedForReview } from './capeswapReview';

export const COLLECTION_LISTING_TYPE = 'capeswap-collection';

// About this one copy of the item, never the next one
export const NOT_COPIED = [
  'condition',
  'grade',
  'gradingCompany',
  'gradeScore',
  // RR-12: the same grade, as the grade filter reads it
  'gradeTimes10',
  'certNumber',
  'box',
  'contents',
  'flaws',
  'conditionNote',
  'shownValue',
  'shownValueSource',
  'photoProof',
  // CapeSwap 20 Firsts: the seller ticks "in hand" again for the next one (8), and photo
  // labels belong to photos, which are never copied (4)
  'inHand',
  'imageLabels',
  // Box Condition Map (1): this box's own flaws, on photos that aren't copied
  'boxFlaws',
  'boxNoFlaws',
  // Sticker & Seal Check (5): the next one may have its sticker
  'noSticker',
  // Edition Number Guard (6): each piece has its own number
  'editionNumber',
];

export const SELL_ANOTHER_PARAM = 'copied';

/**
 * Is this draft a copy made with Sell another one?
 */
export const isSellAnotherCopy = listing => !!listing?.attributes?.privateData?.capeswapCopy;

/**
 * Can this listing be copied? The seller's own, live or sold (closed or out of stock), not a
 * draft, not a collection item and not a listing the team is checking.
 *
 * @param {Object} listing an ownListing
 * @returns {boolean}
 */
export const canSellAnother = listing => {
  const { state, publicData = {}, metadata = {} } = listing?.attributes || {};
  if (!listing?.id || !state) {
    return false;
  }
  if (state === LISTING_STATE_DRAFT || state === LISTING_STATE_PENDING_APPROVAL) {
    return false;
  }
  if (publicData.listingType === COLLECTION_LISTING_TYPE) {
    return false;
  }
  return !isUnderReview(metadata) && !isClosedForReview(metadata);
};

/**
 * The new draft's attributes.
 *
 * @param {Object} listing an ownListing
 * @returns {Object} { title, description, price, geolocation, publicData, privateData }
 */
export const copyForSellAnother = listing => {
  const { title, description, price, geolocation, publicData = {} } = listing.attributes || {};
  const copiedPublicData = Object.entries(publicData).reduce(
    (all, [key, value]) =>
      NOT_COPIED.includes(key) || value === undefined ? all : { ...all, [key]: value },
    {}
  );
  return {
    title,
    ...(description ? { description } : {}),
    ...(price ? { price } : {}),
    ...(geolocation ? { geolocation } : {}),
    publicData: copiedPublicData,
    privateData: { capeswapCopy: { from: listing.id.uuid } },
  };
};

/**
 * Makes the copy as a new draft with 1 in stock. Used with dispatch: dispatch(sellAnotherOne(l)).
 *
 * @returns {Promise<Object>} the new draft listing
 */
export const sellAnotherOne = listing => (dispatch, getState, sdk) =>
  sdk.ownListings.createDraft(copyForSellAnother(listing), { expand: true }).then(response => {
    const draft = response.data.data;
    return sdk.stock
      .compareAndSet({ listingId: draft.id, oldTotal: null, newTotal: 1 }, { expand: false })
      .catch(() => null)
      .then(() => draft);
  });
