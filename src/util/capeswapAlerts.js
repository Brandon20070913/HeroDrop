/**
 * CapeSwap alerts (Build 7, switch ALERTS): the website's side.
 *
 * A member's alerts and finds are read from their own account (the private data only they can
 * read). They are changed through this site's server only (server/api/capeswapAlerts.js).
 * The rules are in capeswapAlertsCore.js, which the server reads too.
 */
import { firstsFetch } from './capeswapFirsts';
import { useBuying } from './capeswapBuying';
import * as core from './capeswapAlertsCore';

export const FLAG_ID = 'alerts';

/**
 * React hook: are alerts on? (The server setting ALERTS is the word "true".)
 */
export const useAlertsOn = () => useBuying(FLAG_ID);

export const saveAlert = body => firstsFetch('/api/capeswap/alerts/save', body);
export const removeAlert = id => firstsFetch('/api/capeswap/alerts/remove', { id });
export const pauseAlert = (id, paused) => firstsFetch('/api/capeswap/alerts/pause', { id, paused });

/**
 * The signed-in member's alerts and finds.
 *
 * @param {Object?} currentUser
 * @returns {{ saved: Array, matches: Array, mailed: Object, sent: Array }}
 */
export const alertsOfUser = currentUser =>
  core.alertsOf(currentUser?.attributes?.profile?.privateData);

/**
 * What a search page's address asks for, as an alert keeps it. null when the page has nothing
 * to look for (the plain "Shop all" page).
 *
 * @param {Object} urlQueryParams the page's checked filters (keywords, price, pub_...)
 * @param {string?} exact the item number of "Only this exact item", when it is on
 * @returns {Object|null}
 */
export const searchQueryOf = (urlQueryParams, exact) =>
  core.cleanQuery({ ...(urlQueryParams || {}), ...(exact ? { exact } : {}) });

/**
 * The member's alert for this search, if they have one.
 */
export const savedSearchOf = (alerts, query) => {
  const key = query ? core.queryKeyOf(query) : null;
  return key
    ? alerts.saved.find(a => a.kind === core.KIND_SEARCH && core.queryKeyOf(a.query) === key) ||
        null
    : null;
};

/**
 * The member's "another one" alert that was made on this listing, if they have one.
 */
export const savedItemOf = (alerts, listingId) =>
  listingId
    ? alerts.saved.find(
        a => a.kind === core.KIND_ITEM && a.from === `${listingId}`.toLowerCase()
      ) || null
    : null;

/**
 * A short name for a saved search, in the member's own words: "lego toothless · Building sets
 * · $10 to $200 · 2 filters".
 *
 * @param {Object} params
 * @param {Object} params.query from searchQueryOf
 * @param {Array<Object>?} params.categoryPath the picked category, from getCategoryPath()
 * @param {Object} params.intl
 * @param {Function?} params.formatPrice (number of dollars) => "$10"
 * @returns {string}
 */
export const searchLabelOf = ({ query, categoryPath = [], intl, formatPrice }) => {
  const parts = [];
  if (query?.keywords) {
    parts.push(query.keywords);
  }
  if (query?.exact) {
    parts.push(intl.formatMessage({ id: 'HeroDrop.alerts.label.exact' }, { number: query.exact }));
  }
  const category = categoryPath[categoryPath.length - 1];
  if (category?.name) {
    parts.push(category.name);
  }
  if (query?.price) {
    const [min, max] = query.price.split(',').map(Number);
    const money = amount => (formatPrice ? formatPrice(amount) : `${amount}`);
    parts.push(
      intl.formatMessage(
        { id: 'HeroDrop.alerts.label.priceRange' },
        { min: money(min), max: money(max) }
      )
    );
  }
  const others = Object.keys(query || {}).filter(
    key => key.startsWith('pub_') && !/^pub_categoryLevel\d+$/.test(key)
  ).length;
  if (others > 0) {
    parts.push(intl.formatMessage({ id: 'HeroDrop.alerts.label.filters' }, { count: others }));
  }
  const label = parts.join(' · ').slice(0, 120);
  return label || intl.formatMessage({ id: 'HeroDrop.alerts.label.fallback' });
};

/**
 * The search page's address for a saved search: "?keywords=lego&pub_categoryLevel1=...".
 */
export const searchOfAlert = alert =>
  Object.keys(alert?.query || {})
    .sort()
    .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(alert.query[key])}`)
    .join('&');

export { core as alertsCore };
