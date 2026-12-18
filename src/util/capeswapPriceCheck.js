import { useEffect, useState } from 'react';

import { apiBaseUrl } from './api';
import { useBuying } from './capeswapBuying';
import { useFamilyMode } from './capeswapFamilyMode';
import { FLAG_ID, priceLabelOf } from './capeswapPriceCheckCore';

/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): what the pages share.
 *
 *   usePriceCheckOn()       is the build on? (the server setting PRICE_CHECK)
 *   usePriceCheck(id)       one listing's Price Check, from the server
 *   useSoldItems(filters)   one page of sold items, for the "Sold" switch on search
 *   useSoldOffered()        may this visitor be shown sold items right now?
 *
 * Everything is asked only in the browser, after the page is drawn (the server draws the page
 * without it), and only while the build is on. The rules are in capeswapPriceCheckCore.js.
 */

/**
 * Hook: true while Price Check is on.
 */
export const usePriceCheckOn = () => useBuying(FLAG_ID);

const canFetch = () => typeof window !== 'undefined' && typeof window.fetch === 'function';

const getJson = path =>
  window
    .fetch(`${apiBaseUrl()}${path}`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
    .then(res => (res.ok ? res.json() : null))
    .catch(() => null);

// One listing's answer is asked once and shared by everything on the page that shows it. Kept
// a minute, so a seller who changes an answer and comes back sees the new one.
const KEEP_MS = 60 * 1000;
const asked = new Map(); // listingId => { at, promise }

const fetchPriceCheck = listingId => {
  const kept = asked.get(listingId);
  if (kept && Date.now() - kept.at < KEEP_MS) {
    return kept.promise;
  }
  const promise = getJson(
    `/api/capeswap/price-check?listingId=${encodeURIComponent(listingId)}`
  ).then(data => (data?.ok && data.available ? data : null));
  asked.set(listingId, { at: Date.now(), promise });
  return promise;
};

/**
 * Hook: a listing's Price Check.
 *
 * @param {string?} listingId
 * @returns {{ ready: boolean, data: Object|null }} ready turns true once the server answered
 *   (or the build is off). data is null when there is nothing to show, otherwise:
 *   { matched, canMatch, graded, days, compare: { count, middle, low, high, from, to }|null,
 *     lastSold: [{ soldOn, amount, facts }], suggested: { low, high, count }|null,
 *     active: { count, lowest, search }|null, retail, history: [{ on, from, to }], hearts }
 */
export const usePriceCheck = listingId => {
  const isOn = usePriceCheckOn();
  const [state, setState] = useState({ ready: false, data: null });
  useEffect(() => {
    if (!isOn || !listingId || !canFetch()) {
      setState({ ready: !isOn, data: null });
      return undefined;
    }
    let active = true;
    setState({ ready: false, data: null });
    fetchPriceCheck(listingId).then(data => {
      if (active) {
        setState({ ready: true, data });
      }
    });
    return () => {
      active = false;
    };
  }, [isOn, listingId]);
  return state;
};

/**
 * The label for the price a page shows: 'below', 'inLine' or 'above', or null without enough
 * sales to compare.
 *
 * @param {Object?} data from usePriceCheck
 * @param {number?} priceCents the price a buyer pays for the item now, in US cents
 * @returns {string|null}
 */
export const priceCheckLabelOf = (data, priceCents) =>
  data?.compare ? priceLabelOf(priceCents, data.compare.middle) : null;

/**
 * Hook: may this visitor be shown sold items right now? Only while the build is on, and not
 * while the visitor has Family Mode on: a sold record doesn't carry what Family Mode checks
 * (whether the item was marked mature), so sold items can't be filtered for it.
 *
 * The "Sold" switch on search, the sold items that fill a short home shelf and the sold matches
 * under an empty search (pre-launch fix 2) all ask this.
 *
 * @returns {boolean}
 */
export const useSoldOffered = () => {
  const isOn = usePriceCheckOn();
  const familyMode = useFamilyMode();
  return isOn && !familyMode;
};

const SOLD_FILTERS = [
  'category',
  'universe',
  'condition',
  'keywords',
  'page',
  'limit',
  'skipListings',
  'onePerListing',
];

/**
 * Hook: one page of sold items for the "Sold" switch.
 *
 * @param {Object?} filters { category, universe, condition, keywords, page, limit,
 *   skipListings, onePerListing }; null: don't ask. limit: only the newest few (the home shelf
 *   and the empty search). skipListings: listing IDs joined by commas whose sales are left out,
 *   and onePerListing '1': each listing once (the home shelf, round 2, fix 3)
 * @returns {{ loading: boolean, failed: boolean, items: Array<Object>, page: number,
 *   pages: number, total: number }} items: { title, category, universe, facts, amount (US
 *   cents), soldOn ('YYYY-MM-DD'), photoUrl }
 */
export const useSoldItems = filters => {
  const isOn = usePriceCheckOn();
  const query = filters
    ? SOLD_FILTERS.filter(name => filters[name] != null && `${filters[name]}` !== '')
        .map(name => `${name}=${encodeURIComponent(`${filters[name]}`)}`)
        .join('&')
    : null;
  const empty = { loading: false, failed: false, items: [], page: 1, pages: 1, total: 0 };
  const [state, setState] = useState({ ...empty, loading: query !== null });
  useEffect(() => {
    if (!isOn || query === null || !canFetch()) {
      setState(empty);
      return undefined;
    }
    let active = true;
    setState(current => ({ ...current, loading: true, failed: false }));
    getJson(`/api/capeswap/price-check/sold${query ? `?${query}` : ''}`).then(data => {
      if (!active) {
        return;
      }
      setState(
        data?.ok && data.available
          ? {
              loading: false,
              failed: false,
              items: data.items || [],
              page: data.page || 1,
              pages: data.pages || 1,
              total: data.total || 0,
            }
          : { ...empty, failed: true }
      );
    });
    return () => {
      active = false;
    };
    // "empty" is the same every time
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOn, query]);
  return state;
};

// Tests only
export const clearPriceCheckForTests = () => asked.clear();
