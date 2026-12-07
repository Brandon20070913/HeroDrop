/**
 * CapeSwap: who sees what on a profile. One place for the rules, so the page and the tests read
 * the same thing.
 *
 * Owner: everything. Edit shop, Share my collection, the badge picker (or the progress card),
 * the collection's value, the chart, "Where the value is" and the Wishlist tab.
 *
 * Everyone else (signed in or not): picture, @name, badge, bio, the stats line, Share profile,
 * and the For sale, Collection and Reviews tabs. No values, unless the owner switched on "Show
 * values on my shared collection" (off by default). Never a city, an address or a location.
 */
import { SHOW_VALUES_KEY } from './capeswapCollection';

export const TAB_FOR_SALE = 'for-sale';
export const TAB_COLLECTION = 'collection';
export const TAB_WISHLIST = 'wishlist';
export const TAB_REVIEWS = 'reviews';

export const TAB_QUERY_PARAM = 'tab';
// The Collection tab shown for one category ("Where the value is" rows link to it)
export const CATEGORY_QUERY_PARAM = 'category';

/**
 * Has the owner switched on "Show values on my shared collection"?
 *
 * @param {Object?} user the profile's user
 * @returns {boolean} false unless it is exactly true
 */
export const showsValuesToVisitors = user =>
  user?.attributes?.profile?.publicData?.[SHOW_VALUES_KEY] === true;

/**
 * @param {Object} params
 * @param {boolean} params.isOwner the signed-in user is looking at their own profile
 * @param {Object?} params.user the profile's user
 * @returns {Object} what this viewer sees
 */
export const profileView = ({ isOwner, user }) => {
  const owner = !!isOwner;
  return {
    isOwner: owner,
    showEditShop: owner,
    showShareProfile: true,
    showShareCollection: owner,
    showBadgeCard: owner,
    showValueCards: owner,
    // Values on the collection's item cards
    canSeeItemValues: owner || showsValuesToVisitors(user),
    // What the owner paid is never shown to anyone else
    canSeePaidPrice: owner,
    canEditCollection: owner,
    tabs: owner
      ? [TAB_FOR_SALE, TAB_COLLECTION, TAB_WISHLIST, TAB_REVIEWS]
      : [TAB_FOR_SALE, TAB_COLLECTION, TAB_REVIEWS],
  };
};

/**
 * The tab to open: the one in the address (?tab=collection) when this viewer can see it,
 * otherwise For sale.
 *
 * @param {string?} search location.search
 * @param {Array<string>} tabs from profileView()
 * @returns {string}
 */
export const tabFromSearch = (search, tabs) => {
  const wanted = new URLSearchParams(search || '').get(TAB_QUERY_PARAM);
  return tabs.includes(wanted) ? wanted : TAB_FOR_SALE;
};

/**
 * The category the Collection tab is narrowed to (?category=comics), or null for all.
 *
 * @param {string?} search location.search
 * @returns {string|null}
 */
export const categoryFromSearch = search => {
  const wanted = new URLSearchParams(search || '').get(CATEGORY_QUERY_PARAM);
  return typeof wanted === 'string' && /^[a-z0-9-]{1,64}$/.test(wanted) ? wanted : null;
};
