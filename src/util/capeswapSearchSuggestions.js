/**
 * CapeSwap new 12 (11) and RR-13: search suggestions under the search box, with Family Mode
 * (user friction 19). Switch: NEW12_SEARCH_SUGGESTIONS_ENABLED.
 *
 * While someone types:
 * - From MIN_LETTERS on, the categories and universes whose names match. They are looked up in
 *   the site's own settings, so nothing is asked from Sharetribe.
 * - From MIN_LISTING_LETTERS on, up to MAX_SUGGESTIONS listings, found the same way the search
 *   page finds them (nicknames and small typos too; sold and closed items left out). With Family
 *   Mode on, mature listings are never among them.
 */
import { denormalisedResponseEntities } from './data';
import { constructQueryParamName } from './search';
import { getUniverseField } from './capeswapUniverses';
import { widenKeywords } from './capeswapSearchWords';
import { isHiddenByFamilyMode } from './capeswapFamilyMode';

export const MIN_LETTERS = 2;
// Sharetribe finds parts of words from 3 letters on
export const MIN_LISTING_LETTERS = 3;
export const MAX_SUGGESTIONS = 5;
export const MAX_PLACES = 4;
// Asked for more than shown. Sharetribe finds a listing when ANY of the words match, so the ones
// that match every word are picked out of these. A few may be hidden by Family Mode, too.
const ASKED_FOR = 30;
// How long typing must pause before the site asks (milliseconds)
export const TYPING_PAUSE_MS = 250;
// The photo sizes of a suggestion
export const PHOTO_VARIANTS = ['square-small', 'square-small2x'];

const CATEGORY_PARAM = constructQueryParamName('categoryLevel1', 'public');

const lettersIn = text => `${text || ''}`.replace(/[^\p{L}\p{N}]/gu, '').length;

// "The Amazing Spider-Man #300" => "the amazing spider man 300"
const plain = value =>
  `${value ?? ''}`
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * The words in the search box, or '' when there are too few letters to suggest anything.
 *
 * @param {string} text what is in the search box
 * @returns {string}
 */
export const suggestionText = text => {
  const trimmed = `${text || ''}`.replace(/\s+/g, ' ').trim();
  return lettersIn(trimmed) >= MIN_LETTERS ? trimmed : '';
};

/**
 * Are there enough letters to look for listings?
 *
 * @param {string} text from suggestionText
 * @returns {boolean}
 */
export const canFindListings = text => lettersIn(text) >= MIN_LISTING_LETTERS;

/**
 * The top categories and the universes with a word that starts with what was typed: "co" gives
 * "Comics" and "Cosplay and props", "star w" gives "Star Wars". Names that start with it come
 * first. No API call.
 *
 * @param {string} text from suggestionText
 * @param {Object} config the app's configuration
 * @returns {Array<{ id: string, kind: 'category'|'universe', label: string, search: string }>}
 */
export const placesFor = (text, config) => {
  const typed = plain(text);
  if (!typed) {
    return [];
  }
  const categories = (config?.categoryConfiguration?.categories || []).map(c => ({
    id: `category-${c.id}`,
    kind: 'category',
    label: c.name,
    search: `?${CATEGORY_PARAM}=${encodeURIComponent(c.id)}`,
  }));
  const universeField = getUniverseField(config?.listing?.listingFields);
  const universes = (universeField?.options || []).map(o => ({
    id: `universe-${o.option}`,
    kind: 'universe',
    label: o.label,
    search: `?${universeField.param}=${encodeURIComponent(o.option)}`,
  }));
  const at = place => ` ${plain(place.label)}`.indexOf(` ${typed}`);
  const found = [...categories, ...universes].filter(place => place.label && at(place) >= 0);
  return [...found.filter(p => at(p) === 0), ...found.filter(p => at(p) > 0)].slice(0, MAX_PLACES);
};

/**
 * The listing search the suggestions come from.
 *
 * @param {string} text the words (from suggestionText)
 * @param {Object} config the app's configuration
 * @returns {Object} query parameters for sdk.listings.query
 */
export const suggestionsQuery = (text, config) => {
  const universeNames = (getUniverseField(config?.listing?.listingFields)?.options || []).map(
    o => o?.label
  );
  const listingTypes = config?.listing?.listingTypes || [];
  const listingTypesMaybe =
    config?.listing?.enforceValidListingType && listingTypes.length > 0
      ? { pub_listingType: listingTypes.map(l => l.listingType) }
      : {};
  return {
    keywords: widenKeywords(text, { extraNames: universeNames }),
    ...listingTypesMaybe,
    // Nothing that is sold out. (Sharetribe's search never gives a closed listing.)
    minStock: 1,
    stockMode: 'match-undefined',
    page: 1,
    perPage: ASKED_FOR,
    include: ['images', 'author'],
    'fields.listing': [
      'title',
      'price',
      // What the words can match, to put the best matches first
      'description',
      'publicData.categoryLevel1',
      'publicData.universe',
      'publicData.itemIdentity',
      'publicData.itemNumber',
      'publicData.gradingCompany',
      'publicData.gradeScore',
      // What the price line needs, as on a listing card
      'publicData.listingType',
      'publicData.transactionProcessAlias',
      'publicData.unitType',
      'publicData.priceVariationsEnabled',
      'publicData.priceVariants',
      'publicData.capeswapSale',
      // Family Mode
      'publicData.mature',
      'metadata.matureFlag',
    ],
    'fields.user': ['profile.displayName'],
    'fields.image': PHOTO_VARIANTS.map(name => `variants.${name}`),
    'limit.images': 1,
  };
};

/**
 * How well a listing matches: 0 when its title has every typed word, 1 when the rest of the
 * listing has the missing ones, 2 when only some words match. A word matches the start of a word
 * ("spid" and "Spider-Man"), and a nickname or a typo matches what the search looks for instead.
 *
 * @param {Object} listing
 * @param {string} text the words (from suggestionText)
 * @returns {0|1|2}
 */
export const matchRank = (listing, text) => {
  const { title, description, publicData } = listing?.attributes || {};
  const { itemIdentity, categoryLevel1, universe, itemNumber, gradingCompany, gradeScore } =
    publicData || {};
  const titleText = plain(title);
  const allText = [
    titleText,
    ...[categoryLevel1, universe, itemNumber, gradingCompany, gradeScore].map(plain),
    ...Object.values(itemIdentity || {}).map(plain),
    plain(description),
  ].join(' ');

  const has = (haystack, word) =>
    ` ${haystack}`.includes(` ${word}`) ||
    // "spiderman" and "Spider-Man"
    (word.length >= 5 && haystack.replace(/ /g, '').includes(word.replace(/ /g, '')));
  const typed = `${text || ''}`
    .split(/\s+/)
    .map(word => {
      const own = plain(word);
      const instead = plain(`${widenKeywords(word)}`.slice(word.length));
      return [own, instead].filter(Boolean);
    })
    .filter(ways => ways.length > 0);
  const hasEvery = haystack => typed.every(ways => ways.some(word => has(haystack, word)));
  return hasEvery(titleText) ? 0 : hasEvery(allText) ? 1 : 2;
};

/**
 * The listings to suggest, the ones that match every word first: never a listing without a
 * title, and never a mature listing while Family Mode is on.
 *
 * @param {Array<Object>} listings from the search
 * @param {string} text the words (from suggestionText)
 * @param {boolean} familyMode
 * @returns {Array<{ id: string, title: string, mature: boolean, listing: Object }>}
 */
export const pickSuggestions = (listings, text, familyMode) => {
  const shown = (Array.isArray(listings) ? listings : [])
    .filter(l => l?.id && typeof l?.attributes?.title === 'string' && l.attributes.title.trim())
    .filter(l => !(familyMode && isHiddenByFamilyMode(l)));
  const ranks = new Map(shown.map(l => [l, matchRank(l, text)]));
  return shown
    .sort((a, b) => ranks.get(a) - ranks.get(b))
    .slice(0, MAX_SUGGESTIONS)
    .map(l => ({
      id: l.id.uuid || `${l.id}`,
      title: l.attributes.title.trim(),
      mature: isHiddenByFamilyMode(l),
      listing: l,
    }));
};

/**
 * Asks the marketplace for the listings that match.
 *
 * @param {string} text the words (from suggestionText)
 * @param {Object} config the app's configuration
 * @returns {Function} a thunk that resolves to the listings, or to null when they can't be known
 *   now (so "nothing matches" is never said of a search that failed)
 */
export const fetchSuggestionListings = (text, config) => (dispatch, getState, sdk) => {
  if (!text || !sdk?.listings?.query) {
    return Promise.resolve(null);
  }
  return sdk.listings
    .query(suggestionsQuery(text, config))
    .then(response => denormalisedResponseEntities(response))
    .catch(() => null);
};
