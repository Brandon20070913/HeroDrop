/**
 * CapeSwap search counts (fix #3 of the "50 fixes" job): how many listings a search finds, for
 * suggesting searches that do find something when a search comes up empty. (The shop menus no
 * longer hide their links that find nothing: that left the menus empty. Undone 2026-12-11.)
 *
 * The browser sends the searches it wants counted (the same search the search page would send
 * to Sharetribe). The answer is what is known now; a search that isn't known yet, or was last
 * counted more than an hour ago, is put in line and counted in the background, one search
 * about every second (Sharetribe's Dev and Test marketplaces allow about one search a second).
 * So each search is asked at most once an hour, however many visitors open the menus.
 *
 * Counting uses a signed-out connection: it sees what any visitor's search sees. Nothing about
 * the visitor is sent or kept.
 */
const sharetribeSdk = require('sharetribe-flex-sdk');

// A count is asked again at most once an hour
const CACHE_MS = 60 * 60 * 1000;
// About one search a second
const GAP_MS = 1100;
// Room for the counts: well over every menu link and suggestion together
const MAX_SAVED = 2000;
const MAX_WAITING = 600;
// One request may ask about this many searches
const MAX_ITEMS = 300;
const MAX_VALUE_LENGTH = 300;

const FIELD_PARAM = /^pub_[A-Za-z0-9_]{1,60}$/;
const PRICE_VALUE = /^\d{1,12},\d{1,12}$/;
const STOCK_MODES = ['strict', 'match-undefined'];

const textOf = value => {
  if (Array.isArray(value)) {
    const parts = value.filter(v => typeof v === 'string' && v.trim() !== '').map(v => v.trim());
    return parts.length > 0 && parts.length === value.length ? parts.join(',') : null;
  }
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
};

/**
 * A search as it is counted, or null when it asks for anything else: only listing field
 * filters (pub_...), keywords, a price range and the stock rule are allowed.
 *
 * @param {Object} query the search, as the browser sent it
 * @returns {Object|null}
 */
const cleanQuery = query => {
  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    return null;
  }
  const entries = Object.entries(query);
  if (entries.length === 0 || entries.length > 20) {
    return null;
  }
  const clean = {};
  for (const [name, value] of entries) {
    if (name === 'minStock') {
      if (!Number.isInteger(value) || value < 0 || value > 1000) {
        return null;
      }
      clean.minStock = value;
      continue;
    }
    const text = textOf(value);
    if (!text || text.length > MAX_VALUE_LENGTH) {
      return null;
    }
    if (name === 'stockMode') {
      if (!STOCK_MODES.includes(text)) {
        return null;
      }
      clean.stockMode = text;
    } else if (name === 'price') {
      if (!PRICE_VALUE.test(text)) {
        return null;
      }
      clean.price = text;
    } else if (name === 'keywords' || FIELD_PARAM.test(name)) {
      clean[name] = text;
    } else {
      return null;
    }
  }
  return clean;
};

// The same search written the same way, whatever the order of its parts
const keyOf = clean =>
  JSON.stringify(
    Object.keys(clean)
      .sort()
      .map(name => [name, clean[name]])
  );

const signedOutSdk = () =>
  sharetribeSdk.createInstance({
    clientId: process.env.REACT_APP_SHARETRIBE_SDK_CLIENT_ID,
    tokenStore: sharetribeSdk.tokenStore.memoryStore(),
    ...(process.env.REACT_APP_SHARETRIBE_SDK_BASE_URL
      ? { baseUrl: process.env.REACT_APP_SHARETRIBE_SDK_BASE_URL }
      : {}),
  });

/**
 * @param {Object?} options (for tests)
 * @param {Function?} options.getSdk gives the SDK used for counting
 * @param {Function?} options.now the time in milliseconds
 * @param {Function?} options.pause waits between two searches
 * @returns {{ countsFor: Function, drained: Function }}
 */
const createSearchCounts = (options = {}) => {
  const {
    getSdk = signedOutSdk,
    now = () => Date.now(),
    pause = ms => new Promise(resolve => setTimeout(resolve, ms)),
  } = options;
  let sdk = null;
  const saved = new Map();
  const waiting = [];
  const inLine = new Set();
  let running = null;

  const remember = (key, count) => {
    saved.delete(key);
    saved.set(key, { count, at: now() });
    while (saved.size > MAX_SAVED) {
      saved.delete(saved.keys().next().value);
    }
  };

  const countOne = async ({ key, query }) => {
    try {
      sdk = sdk || getSdk();
      const response = await sdk.listings.query({
        ...query,
        perPage: 1,
        'fields.listing': ['title'],
      });
      const total = response?.data?.meta?.totalItems;
      if (Number.isInteger(total) && total >= 0) {
        remember(key, total);
      }
    } catch (e) {
      // Not saved: asked again the next time someone wants it
    } finally {
      inLine.delete(key);
    }
  };

  const run = async () => {
    while (waiting.length > 0) {
      await countOne(waiting.shift());
      if (waiting.length > 0) {
        await pause(GAP_MS);
      }
    }
  };

  const start = () => {
    if (!running && waiting.length > 0) {
      running = run().finally(() => {
        running = null;
      });
    }
  };

  /**
   * What is known about these searches now. Unknown and hour-old ones are counted soon.
   *
   * @param {Array<{id: string, query: Object}>} items
   * @returns {Object} the count of each id, or null while it isn't known
   */
  const countsFor = items => {
    const counts = {};
    (items || []).slice(0, MAX_ITEMS).forEach(item => {
      const clean = cleanQuery(item?.query);
      if (typeof item?.id !== 'string' || !clean) {
        return;
      }
      const key = keyOf(clean);
      const hit = saved.get(key);
      counts[item.id] = hit ? hit.count : null;
      const old = !hit || now() - hit.at >= CACHE_MS;
      if (old && !inLine.has(key) && waiting.length < MAX_WAITING) {
        inLine.add(key);
        waiting.push({ key, query: clean });
      }
    });
    start();
    return counts;
  };

  // For tests: resolves once every search in line has been counted
  const drained = () => running || Promise.resolve();

  return { countsFor, drained };
};

let shared = null;
const searchCounts = () => {
  shared = shared || createSearchCounts();
  return shared;
};

module.exports = {
  createSearchCounts,
  searchCounts,
  cleanQuery,
  signedOutSdk,
  CACHE_MS,
  GAP_MS,
  MAX_ITEMS,
};
