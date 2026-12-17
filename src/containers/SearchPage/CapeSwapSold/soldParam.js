import { parse } from '../../../util/urlHelpers';

/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the "Sold" switch on the search page, the part
 * that only reads and writes the page address.
 *
 * "sold=1" in the address means the visitor asked for sold items. It is the site's own value:
 * Sharetribe's listing search never gets it (SearchPage.duck.js takes it out, with the build on
 * or off).
 *
 * Nothing here draws anything, so the search page's data loader can use it too.
 */

// The name of the value in the page address
export const SOLD_PARAM = 'sold';
// What it holds while the switch is on
const SOLD_ON = '1';

// The address reader turns "1" into a number, so every value is read as text
const paramsOf = search => (typeof search === 'string' ? parse(search) : search || {});

/**
 * Does the address ask for sold items?
 *
 * @param {string|Object} search the address's search part ("?sold=1"), or its values
 * @returns {boolean}
 */
export const isSoldChosen = search => `${paramsOf(search)[SOLD_PARAM]}` === SOLD_ON;

// A Sharetribe filter value can say how it matches: "has_any:marvel,dc" or "has_all:a,b".
// The sold items only need the list: "marvel,dc".
const listOf = value =>
  value == null
    ? ''
    : `${value}`
        .replace(/^has_(any|all):/, '')
        .split(',')
        .map(part => part.trim())
        .filter(Boolean)
        .join(',');

/**
 * What the sold items are asked with: the search's own category, universe, condition, words
 * and page. Other filters are left out.
 *
 * @param {string|Object} search the address's search part, or its values
 * @returns {{ category: string, universe: string, condition: string, keywords: string,
 *   page: string }} '' for what the search doesn't have
 */
export const soldFiltersOf = search => {
  const params = paramsOf(search);
  const page = Number.parseInt(params.page, 10);
  return {
    category: listOf(params.pub_categoryLevel1),
    universe: listOf(params.pub_universe),
    condition: listOf(params.pub_condition),
    keywords: params.keywords == null ? '' : `${params.keywords}`.trim(),
    page: Number.isInteger(page) && page > 1 ? `${page}` : '',
  };
};

/**
 * The address's values with the switch turned on or off. The page number goes: the other list
 * starts at its first page.
 *
 * @param {string|Object} search the address's search part, or its values
 * @param {boolean} on
 * @returns {Object} the values for the new address
 */
export const withSold = (search, on) => {
  const { [SOLD_PARAM]: omitSold, page: omitPage, ...rest } = paramsOf(search);
  return on ? { ...rest, [SOLD_PARAM]: SOLD_ON } : rest;
};

/**
 * The address's values for another page of the same list. Page 1 has no page value.
 *
 * @param {string|Object} search the address's search part, or its values
 * @param {number} page
 * @returns {Object} the values for the new address
 */
export const withPage = (search, page) => {
  const { page: omitPage, ...rest } = paramsOf(search);
  return page > 1 ? { ...rest, page } : rest;
};
