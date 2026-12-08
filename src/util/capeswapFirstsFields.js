/**
 * CapeSwap 20 Firsts: the listing fields the Firsts features own (0.2).
 *
 * They live in the listing's public data, written by the features' own steps of the sell form
 * (price step, Care, Box condition, the in-hand and mature questions on the first step, the
 * box size in the shipping step). Sharetribe Console may also hold them (for search: `mature`,
 * `smokeFree`, `petFree`), but the template's generic parts never draw them, so a field never
 * shows twice and a save of the first step never wipes them:
 *   - the first step of the sell form (EditListingDetailsPanel) leaves them out,
 *   - the listing page's "Item details" list and extra sections leave them out.
 *
 * `brand` is not one of them: it is an ordinary Console field the seller picks on the first
 * step, which Sticker & Seal Check (5) and Edition Number Guard (6) read.
 */

export const FIRSTS_FIELD_KEYS = [
  'retailPrice',
  'releaseYear',
  'smokeFree',
  'petFree',
  'sunSafe',
  'displayedInCase',
  'lightsUp',
  'noSticker',
  'editionNumber',
  'editionSize',
  'inHand',
  'boxWeightLb',
  'boxLengthIn',
  'boxWidthIn',
  'boxHeightIn',
  'mature',
  'protectorType',
  'protectorPrice',
];

// Care Badges (4): the five answers, in the order they show
export const CARE_KEYS = ['smokeFree', 'petFree', 'sunSafe', 'displayedInCase', 'lightsUp'];

/**
 * The listing fields without the ones the Firsts features draw themselves.
 *
 * @param {Array<Object>} listingFields config.listing.listingFields
 * @returns {Array<Object>}
 */
export const withoutFirstsFields = listingFields =>
  (listingFields || []).filter(f => !FIRSTS_FIELD_KEYS.includes(f?.key));

/**
 * The Console settings of one of these fields, when Console holds it.
 *
 * @param {Array<Object>} listingFields config.listing.listingFields
 * @param {string} key
 * @returns {Object|null}
 */
export const firstsFieldConfig = (listingFields, key) =>
  (listingFields || []).find(f => f?.key === key) || null;

/**
 * True when Console holds the field with "Enable this field for search" on, so the search
 * API accepts pub_<key>.
 */
export const isSearchableField = (listingFields, key) =>
  !!firstsFieldConfig(listingFields, key)?.filterConfig?.indexForSearch;

const wholeNumber = value =>
  typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) ? value : null;

const positiveNumber = value =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

/**
 * The image labels a listing's photos carry (publicData.imageLabels): { imageId: label }.
 * Labels are ids like "lights-tested", shown with the words of the language in use.
 */
export const imageLabelsOf = publicData => {
  const labels = publicData?.imageLabels;
  return labels && typeof labels === 'object' && !Array.isArray(labels) ? labels : {};
};

/**
 * The image ID of the first photo with this label, or null.
 */
export const imageIdWithLabel = (publicData, label) => {
  const entry = Object.entries(imageLabelsOf(publicData)).find(([, l]) => l === label);
  return entry ? entry[0] : null;
};

/**
 * The Firsts values of a listing, checked: anything of the wrong kind reads as missing.
 *
 * @param {Object} publicData the listing's public data
 * @returns {Object}
 */
export const firstsDataOf = publicData => {
  const pd = publicData || {};
  return {
    retailPrice: positiveNumber(wholeNumber(pd.retailPrice)),
    releaseYear: wholeNumber(pd.releaseYear),
    care: CARE_KEYS.reduce((all, key) => ({ ...all, [key]: pd[key] === true }), {}),
    inHand: pd.inHand === true,
    mature: typeof pd.mature === 'boolean' ? pd.mature : null,
    box: {
      weightLb: positiveNumber(pd.boxWeightLb),
      lengthIn: positiveNumber(pd.boxLengthIn),
      widthIn: positiveNumber(pd.boxWidthIn),
      heightIn: positiveNumber(pd.boxHeightIn),
    },
    editionNumber: positiveNumber(wholeNumber(pd.editionNumber)),
    editionSize: positiveNumber(wholeNumber(pd.editionSize)),
  };
};
