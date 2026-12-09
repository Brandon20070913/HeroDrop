/**
 * CapeSwap History (17) in the browser: what a new listing starts with when a buyer sells on
 * what they bought here (the rules shared with the server are in capeswapHistoryCore.js).
 */

// What the item is: kept from the listing it was bought through
const ITEM_KEYS = [
  'listingType',
  'transactionProcessAlias',
  'unitType',
  'editionNumber',
  'editionSize',
  // Retail Check (3): the item's release year and retail price
  'releaseYear',
  'retailPrice',
];
// What the earlier seller said about it: the new seller says it again
const SELLER_SAYS_AGAIN = ['condition'];

/**
 * The new listing's title and public data, from the listing the order was for: the title, the
 * listing type, the categories, the edition number, the release year and retail price, and the
 * item's listing fields. Not the
 * price, the photos, the description, the condition or anything the earlier seller added about
 * their own copy (care, box flaws, receipts and so on).
 *
 * @param {Object} listing the order's listing
 * @param {Array<Object>} listingFields config.listing.listingFields
 * @param {string} categoryKey config.categoryConfiguration.key, e.g. 'categoryLevel'
 * @returns {{ title: string, publicData: Object }}
 */
export const historyPrefillOf = (listing, listingFields = [], categoryKey = 'categoryLevel') => {
  const { title = '', publicData = {} } = listing?.attributes || {};
  const fieldKeys = (listingFields || [])
    .filter(f => f?.key && (f.scope || 'public') === 'public')
    .map(f => f.key)
    .filter(key => !SELLER_SAYS_AGAIN.includes(key));
  const keep = key =>
    ITEM_KEYS.includes(key) ||
    new RegExp(`^${categoryKey}\\d+$`).test(key) ||
    fieldKeys.includes(key);
  const prefill = {};
  Object.keys(publicData)
    .filter(keep)
    .forEach(key => {
      if (publicData[key] != null) {
        prefill[key] = publicData[key];
      }
    });
  return { title, publicData: prefill };
};
