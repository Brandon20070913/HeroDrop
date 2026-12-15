/**
 * CapeSwap new 12 (11): search suggestions under the search box, with Family Mode
 * (user friction 19). Switch: NEW12_SEARCH_SUGGESTIONS_ENABLED.
 *
 * While someone types, up to MAX_SUGGESTIONS listings whose words match show under the box,
 * found the same way the search page finds them (nicknames and small typos too, sold items
 * left out). With Family Mode on, mature listings are never among them.
 */
import { getUniverseField } from './capeswapUniverses';
import { widenKeywords } from './capeswapSearchWords';
import { isHiddenByFamilyMode } from './capeswapFamilyMode';

export const MIN_LETTERS = 2;
export const MAX_SUGGESTIONS = 5;
// Asked for more than shown, so a few hidden by Family Mode still leave enough to show
const ASKED_FOR = 12;
// How long typing must pause before the site asks (milliseconds)
export const TYPING_PAUSE_MS = 250;

/**
 * The words worth asking about, or '' when there are too few letters.
 *
 * @param {string} text what is in the search box
 * @returns {string}
 */
export const suggestionText = text => {
  const trimmed = `${text || ''}`.replace(/\s+/g, ' ').trim();
  return trimmed.replace(/[^\p{L}\p{N}]/gu, '').length >= MIN_LETTERS ? trimmed : '';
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
    minStock: 1,
    stockMode: 'match-undefined',
    page: 1,
    perPage: ASKED_FOR,
    'fields.listing': ['title', 'publicData.mature', 'metadata.matureFlag'],
  };
};

/**
 * The listings to suggest: never a listing without a title, and never a mature listing while
 * Family Mode is on.
 *
 * @param {Array<Object>} listings from the search
 * @param {boolean} familyMode
 * @returns {Array<{ id: string, title: string, mature: boolean }>}
 */
export const pickSuggestions = (listings, familyMode) =>
  (Array.isArray(listings) ? listings : [])
    .filter(l => l?.id && typeof l?.attributes?.title === 'string' && l.attributes.title.trim())
    .filter(l => !(familyMode && isHiddenByFamilyMode(l)))
    .slice(0, MAX_SUGGESTIONS)
    .map(l => ({
      id: l.id.uuid || `${l.id}`,
      title: l.attributes.title.trim(),
      mature: isHiddenByFamilyMode(l),
    }));

/**
 * Asks the marketplace for the listings that match. Answers [] when anything fails.
 *
 * @param {string} text the words (from suggestionText)
 * @param {Object} config the app's configuration
 * @returns {Function} a thunk that resolves to the listings
 */
export const fetchSuggestionListings = (text, config) => (dispatch, getState, sdk) => {
  if (!text || !sdk?.listings?.query) {
    return Promise.resolve([]);
  }
  return sdk.listings
    .query(suggestionsQuery(text, config))
    .then(response => response?.data?.data || [])
    .catch(() => []);
};
