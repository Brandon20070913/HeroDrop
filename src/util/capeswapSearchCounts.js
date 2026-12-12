import { useEffect, useState } from 'react';

import { apiBaseUrl } from './api';
import { unitDivisor } from './currency';
import { validListingTypeParams } from './capeswapCollection';

/**
 * CapeSwap search counts (fix #3 of the "50 fixes" job): how many listings a search link finds.
 * An empty search suggests only searches that find something. (The shop menus no longer use
 * these counts: hiding their links that found nothing left the menus empty, so every menu link
 * shows again since 2026-12-11.)
 *
 * The counts come from the site's server (POST /api/capeswap/search-counts), which asks
 * Sharetribe about each search at most once an hour. The browser keeps what it got for 10
 * minutes (in sessionStorage, so it is gone when the tab closes). Nothing about the visitor is
 * sent.
 */

const ADDRESS = '/api/capeswap/search-counts';
const STORAGE_KEY = 'capeswapSearchCounts';
const KEEP_MS = 10 * 60 * 1000;
// The server counts new searches one a second; ask once more after this long for those
const ASK_AGAIN_MS = 20 * 1000;
const ASK_AGAIN_TIMES = 3;
const MAX_ITEMS = 300;

const known = new Map();
const asking = new Set();
const listeners = new Set();
let loadedFromStorage = false;

const decode = value => {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch (e) {
    return '';
  }
};

/**
 * The search a search-page link runs, as the search page sends it to Sharetribe: its listing
 * field filters, keywords and price, only listing types that can be bought, and in stock.
 * Sorting doesn't change a count, so it is left out.
 *
 * @param {string} href a site address like "/s?pub_categoryLevel1=comics&sort=createdAt"
 * @param {Object?} options
 * @param {Array<Object>?} options.listingTypes config.listing.listingTypes
 * @param {string?} options.currency the marketplace currency
 * @returns {Object|null} null for an address that isn't a search
 */
export const searchOfLink = (href, options = {}) => {
  if (typeof href !== 'string') {
    return null;
  }
  const [path, query = ''] = href.trim().split('?');
  if (path !== '/s') {
    return null;
  }
  const { listingTypes, currency = 'USD' } = options;
  const filters = query
    .split('&')
    .filter(Boolean)
    .reduce((picked, part) => {
      const at = part.indexOf('=');
      const name = at >= 0 ? part.slice(0, at) : part;
      const value = at >= 0 ? decode(part.slice(at + 1)).trim() : '';
      if (!value) {
        return picked;
      }
      if (name.startsWith('pub_') || name === 'keywords') {
        return { ...picked, [name]: value };
      }
      if (name === 'price') {
        // As on the search page: in cents, and the top of the range counted in
        const [low, high] = value.split(',').map(Number);
        const divisor = unitDivisor(currency);
        return Number.isFinite(low) && Number.isFinite(high)
          ? {
              ...picked,
              price: `${Math.round(low * divisor)},${Math.round(high * divisor) + 1}`,
            }
          : picked;
      }
      return picked;
    }, {});
  return {
    ...validListingTypeParams(listingTypes),
    ...filters,
    minStock: 1,
    stockMode: 'match-undefined',
  };
};

const loadStored = () => {
  if (loadedFromStorage || typeof window === 'undefined') {
    return;
  }
  loadedFromStorage = true;
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || '{}');
    const now = Date.now();
    Object.entries(stored || {}).forEach(([href, entry]) => {
      if (Number.isInteger(entry?.count) && now - entry.at < KEEP_MS) {
        known.set(href, entry);
      }
    });
  } catch (e) {
    // No storage (private window): counts are kept for this page only
  }
};

const store = () => {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(known)));
  } catch (e) {
    // Nothing to do
  }
};

const isFresh = entry => !!entry && Date.now() - entry.at < KEEP_MS;

/**
 * How many listings this link finds, when known.
 *
 * @param {string} href
 * @returns {number|undefined}
 */
export const countOfLink = href => {
  const entry = known.get(href);
  return isFresh(entry) ? entry.count : undefined;
};

/**
 * Does this link find nothing? False while that isn't known, so links show until then.
 *
 * @param {string} href
 * @returns {boolean}
 */
export const findsNothing = href => countOfLink(href) === 0;

/**
 * Ask the server about these links (the ones not known yet).
 *
 * @param {Array<string>} hrefs
 * @param {Object} options what searchOfLink needs
 * @returns {Promise<number>} how many the server didn't know yet
 */
export const askSearchCounts = (hrefs, options) => {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return Promise.resolve(0);
  }
  loadStored();
  const items = [...new Set(hrefs || [])]
    .filter(href => !asking.has(href) && !isFresh(known.get(href)))
    .map(href => ({ id: href, query: searchOfLink(href, options) }))
    .filter(item => item.query)
    .slice(0, MAX_ITEMS);
  if (items.length === 0) {
    return Promise.resolve(0);
  }
  items.forEach(item => asking.add(item.id));
  return window
    .fetch(`${apiBaseUrl()}${ADDRESS}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    })
    .then(response => (response.ok ? response.json() : null))
    .then(body => {
      let unknown = 0;
      Object.entries(body?.counts || {}).forEach(([href, count]) => {
        if (Number.isInteger(count)) {
          known.set(href, { count, at: Date.now() });
        } else {
          unknown += 1;
        }
      });
      store();
      listeners.forEach(listener => listener());
      return unknown;
    })
    .catch(() => 0)
    .finally(() => items.forEach(item => asking.delete(item.id)));
};

/**
 * Counts for these links, asked for after the page has loaded (and once more a little later
 * for the ones the server was still counting). The component draws again when counts arrive.
 *
 * @param {Array<string>} hrefs the links
 * @param {Object} options what searchOfLink needs
 * @param {Object?} settings
 * @param {boolean?} settings.enabled false asks for nothing
 * @param {number?} settings.delayMs wait this long first, so the page loads first
 * @returns {{ ready: boolean }} ready: the page has loaded in the browser (counts may be known)
 */
export const useSearchCounts = (hrefs, options, settings = {}) => {
  const { enabled = true, delayMs = 0 } = settings;
  const [version, setVersion] = useState(0);
  const key = enabled ? (hrefs || []).join('|') : '';

  useEffect(() => {
    loadStored();
    const listener = () => setVersion(v => v + 1);
    listeners.add(listener);
    setVersion(v => v + 1);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!key) {
      return undefined;
    }
    let stopped = false;
    let again = null;
    // The server counts about one search a second, so a long menu takes a minute the first
    // time. Ask again a few times while some counts are still unknown.
    const ask = round =>
      askSearchCounts(hrefs, options).then(unknown => {
        if (!stopped && unknown > 0 && round < ASK_AGAIN_TIMES) {
          again = setTimeout(() => ask(round + 1), ASK_AGAIN_MS);
        }
      });
    const first = setTimeout(() => ask(0), delayMs);
    return () => {
      stopped = true;
      clearTimeout(first);
      clearTimeout(again);
    };
  }, [key]);

  return { ready: version > 0 };
};

/**
 * Forget every count. For tests.
 */
export const clearSearchCounts = () => {
  known.clear();
  asking.clear();
  loadedFromStorage = false;
};
