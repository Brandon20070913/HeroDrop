/**
 * CapeSwap home page sections: the rules behind Fresh Drops, Picked For You and the events and
 * news of "Join the CapeSwap Crew". Plain functions, so the tests can check every rule.
 *
 * The settings are in src/config/configHomeSections.js.
 */

// The listing fields and the category the picks compare. "Franchise" is the Universe field.
export const UNIVERSE_KEY = 'universe';
export const CATEGORY_KEY = 'categoryLevel1';

// Dates on the home page go by US Pacific time, like the grand opening offer, so the server and
// every visitor's browser agree on what "today" is.
export const HOME_TIME_ZONE = 'America/Los_Angeles';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

// ================ Links ================ //

/**
 * Is this a link to a page of this site, like "/s?sort=createdAt"? Outside addresses and
 * anything odd are not accepted, so a typing mistake in the settings never makes a bad link.
 *
 * @param {string?} link the part of the address after the site name
 * @returns {boolean} true for a link that starts with one "/"
 */
export const isSiteLink = link => typeof link === 'string' && /^\/(?![/\\])\S*$/.test(link.trim());

/**
 * Is this a full https address (the Discord invite)?
 *
 * @param {string?} link the address
 * @returns {boolean} true for an https address without spaces
 */
export const isWebLink = link => typeof link === 'string' && /^https:\/\/\S+$/i.test(link.trim());

/**
 * The page a tile or button of the settings opens: the price search when it has a `maxPrice`
 * (prices from $0 up to that many dollars, the search page's own address form), else its `link`
 * when that is a page of this site.
 *
 * @param {Object?} item a tile or button from configHomeSections.js
 * @returns {string|null} the link, or null when there is none to use
 */
export const linkOfItem = item => {
  const maxPrice = item?.maxPrice;
  if (typeof maxPrice === 'number' && Number.isFinite(maxPrice) && maxPrice > 0) {
    return `/s?price=0,${maxPrice}`;
  }
  return isSiteLink(item?.link) ? item.link.trim() : null;
};

// ================ Dates ================ //

/**
 * Today's date as 'YYYY-MM-DD' in US Pacific time.
 *
 * @param {Date?} now the moment. Defaults to this moment.
 * @returns {string} for example '2026-12-07'
 */
export const todayInHomeTimeZone = (now = new Date()) => {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: HOME_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const part = type => parts.find(p => p.type === type)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  } catch (e) {
    return now.toISOString().slice(0, 10);
  }
};

/**
 * The current year in US Pacific time, for "Build your collection in 2027".
 *
 * @param {Date?} now the moment. Defaults to this moment.
 * @returns {number} the year
 */
export const currentHomeYear = (now = new Date()) => Number(todayInHomeTimeZone(now).slice(0, 4));

/**
 * A date written as 'YYYY-MM-DD', or null when it is not a real date.
 *
 * @param {string?} text the date
 * @returns {{ year: number, month: number, day: number, text: string }|null} month is 1 to 12
 */
export const parseDay = text => {
  const match = typeof text === 'string' ? DATE_PATTERN.exec(text.trim()) : null;
  if (!match) {
    return null;
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const asDate = new Date(Date.UTC(year, month - 1, day));
  const isReal =
    asDate.getUTCFullYear() === year &&
    asDate.getUTCMonth() === month - 1 &&
    asDate.getUTCDate() === day;
  return isReal ? { year, month, day, text: text.trim() } : null;
};

// Days from one 'YYYY-MM-DD' to another
const daysBetween = (fromText, toText) => {
  const from = parseDay(fromText);
  const to = parseDay(toText);
  if (!from || !to) {
    return NaN;
  }
  const fromMs = Date.UTC(from.year, from.month - 1, from.day);
  const toMs = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toMs - fromMs) / DAY_MS);
};

/**
 * How long ago a listing was posted, in one unit: minutes under an hour, hours under a day,
 * days under two weeks, weeks under two months, then months.
 *
 * @param {Date|string?} createdAt when the listing was posted
 * @param {Date?} now the moment to compare with. Defaults to this moment.
 * @returns {{ unit: 'now'|'minute'|'hour'|'day'|'week'|'month', count: number }|null}
 *   null when the date is missing or in the future by more than a minute
 */
export const timeAgo = (createdAt, now = new Date()) => {
  if (!createdAt) {
    return null;
  }
  const created = createdAt instanceof Date ? createdAt : new Date(createdAt);
  const age = now.getTime() - created.getTime();
  if (Number.isNaN(age) || age < -MINUTE_MS) {
    return null;
  }
  if (age < MINUTE_MS) {
    return { unit: 'now', count: 0 };
  }
  if (age < HOUR_MS) {
    return { unit: 'minute', count: Math.floor(age / MINUTE_MS) };
  }
  if (age < DAY_MS) {
    return { unit: 'hour', count: Math.floor(age / HOUR_MS) };
  }
  if (age < 14 * DAY_MS) {
    return { unit: 'day', count: Math.floor(age / DAY_MS) };
  }
  if (age < 60 * DAY_MS) {
    return { unit: 'week', count: Math.floor(age / (7 * DAY_MS)) };
  }
  return { unit: 'month', count: Math.max(2, Math.floor(age / (30 * DAY_MS))) };
};

// ================ Events ================ //

/**
 * The events to show, in order: upcoming events first (the soonest at the top), then past
 * events (the most recent first). An event is upcoming until its last day is over. A past event
 * drops off the list once its last day is more than keepPastDays ago.
 *
 * @param {Array<Object>?} events the events from the settings: { name, start, end? }
 * @param {Object} options
 * @param {string} options.today today as 'YYYY-MM-DD'
 * @param {number?} options.max the most to show (3)
 * @param {number?} options.keepPastDays days a past event stays (60)
 * @returns {Array<{ name, start, end, isUpcoming }>} start and end are parsed days
 */
export const eventsToShow = (events, { today, max = 3, keepPastDays = 60 }) => {
  const list = (Array.isArray(events) ? events : [])
    .map(event => {
      const name = typeof event?.name === 'string' ? event.name.trim() : '';
      const start = parseDay(event?.start);
      const end = parseDay(event?.end) || start;
      if (!name || !start || !end || daysBetween(start.text, end.text) < 0) {
        return null;
      }
      const daysSinceEnd = daysBetween(end.text, today);
      return { name, start, end, isUpcoming: daysSinceEnd <= 0, daysSinceEnd };
    })
    .filter(event => event && (event.isUpcoming || event.daysSinceEnd <= keepPastDays));

  const upcoming = list
    .filter(e => e.isUpcoming)
    .sort((a, b) => a.start.text.localeCompare(b.start.text));
  const past = list.filter(e => !e.isUpcoming).sort((a, b) => b.end.text.localeCompare(a.end.text));

  return [...upcoming, ...past]
    .slice(0, Math.max(0, max))
    .map(({ name, start, end, isUpcoming }) => ({ name, start, end, isUpcoming }));
};

// ================ News ================ //

/**
 * The news cards to show: complete items only, newest first, at most `max`.
 * An item with needs: 'premium' shows only while Premium is switched on, since its link is
 * the Premium page.
 *
 * @param {Array<Object>?} news the news items from the settings
 * @param {Object} options
 * @param {boolean} options.premiumOn is Premium switched on
 * @param {number?} options.max the most to show (2)
 * @returns {Array<Object>} the items, each with a parsed `day`
 */
export const newsToShow = (news, { premiumOn, max = 2 }) =>
  (Array.isArray(news) ? news : [])
    .map(item => ({ ...item, day: parseDay(item?.date) }))
    .filter(
      item =>
        typeof item.title === 'string' &&
        item.title.trim() &&
        item.day &&
        isSiteLink(item.link) &&
        (item.needs !== 'premium' || premiumOn)
    )
    .sort((a, b) => b.day.text.localeCompare(a.day.text))
    .slice(0, Math.max(0, max));

// ================ Recently viewed ================ //

// The key in the browser's local storage. Only listing IDs are kept there, on the visitor's
// own device.
export const RECENTLY_VIEWED_STORAGE_KEY = 'capeswap.recentlyViewed';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const cleanIds = (list, max) =>
  (Array.isArray(list) ? list : [])
    .filter(id => typeof id === 'string' && UUID_PATTERN.test(id))
    .filter((id, i, all) => all.indexOf(id) === i)
    .slice(0, max);

const storageOf = () => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch (e) {
    // A browser that blocks storage throws on the first touch
    return null;
  }
};

/**
 * The listings this browser looked at last, newest first.
 *
 * @param {number?} max the most to return (20)
 * @returns {Array<string>} listing IDs. Empty when storage is blocked or empty.
 */
export const readRecentlyViewed = (max = 20) => {
  try {
    const storage = storageOf();
    const raw = storage ? storage.getItem(RECENTLY_VIEWED_STORAGE_KEY) : null;
    return raw ? cleanIds(JSON.parse(raw), max) : [];
  } catch (e) {
    return [];
  }
};

/**
 * Remember that this browser looked at a listing. It goes to the front of the list, and the list
 * keeps the newest `max`.
 *
 * @param {string} listingId the listing's ID
 * @param {number?} max how many to keep (20)
 */
export const rememberViewed = (listingId, max = 20) => {
  if (typeof listingId !== 'string' || !UUID_PATTERN.test(listingId)) {
    return;
  }
  try {
    const storage = storageOf();
    if (!storage) {
      return;
    }
    const list = cleanIds([listingId, ...readRecentlyViewed(max)], max);
    storage.setItem(RECENTLY_VIEWED_STORAGE_KEY, JSON.stringify(list));
  } catch (e) {
    // Full or blocked storage: the picks fall back to "Trending with collectors"
  }
};

// ================ Picks ================ //

const valueOf = (listing, key) => {
  const value = listing?.attributes?.publicData?.[key];
  return typeof value === 'string' && value ? value : null;
};

const idOf = listing => listing?.id?.uuid || null;

/**
 * What a listing is, for finding similar ones: its universe (franchise) and its category
 * (item type). A listing with neither tells us nothing.
 *
 * @param {Object} listing a listing
 * @returns {{ universe: string|null, category: string|null, key: string }|null}
 */
export const seedOf = listing => {
  const universe = valueOf(listing, UNIVERSE_KEY);
  const category = valueOf(listing, CATEGORY_KEY);
  if (!universe && !category) {
    return null;
  }
  return { universe, category, key: `${universe || '*'}|${category || '*'}` };
};

/**
 * The different seeds of some listings, in the order of the listings, at most `max`.
 * Each seed keeps the title of the first listing it came from ("Because you hearted ...").
 *
 * @param {Array<Object>} listings the hearted or viewed listings, the most recent first
 * @param {number?} max the most seeds (3)
 * @returns {Array<{ universe, category, key, title }>}
 */
export const seedsOf = (listings, max = 3) => {
  const seeds = [];
  (listings || []).forEach(listing => {
    const seed = seedOf(listing);
    if (seed && !seeds.some(s => s.key === seed.key) && seeds.length < max) {
      seeds.push({ ...seed, title: listing?.attributes?.title || '' });
    }
  });
  return seeds;
};

/**
 * The search for listings like a seed: the same universe and the same category.
 *
 * @param {Object} seed from seedOf
 * @returns {Object} for example { pub_universe: 'marvel', pub_categoryLevel1: 'statues' }
 */
export const seedSearch = seed => ({
  ...(seed.universe ? { [`pub_${UNIVERSE_KEY}`]: seed.universe } : {}),
  ...(seed.category ? { [`pub_${CATEGORY_KEY}`]: seed.category } : {}),
});

/**
 * Does a listing match a seed? Both parts the seed has must be the same.
 */
export const matchesSeed = (listing, seed) =>
  (!seed.universe || valueOf(listing, UNIVERSE_KEY) === seed.universe) &&
  (!seed.category || valueOf(listing, CATEGORY_KEY) === seed.category);

/**
 * Pick from search results: no listing twice, none of the excluded ones (already hearted or
 * already viewed), none of the visitor's own, at most `count`.
 *
 * @param {Array<Object>} listings the search results, best first
 * @param {Object} options
 * @param {Array<string>?} options.excludeIds listing IDs to leave out
 * @param {string?} options.ownUserId the visitor's user ID: their own listings are left out
 * @param {number?} options.count the most to pick (12)
 * @returns {Array<Object>} the picked listings
 */
export const pickListings = (listings, { excludeIds = [], ownUserId = null, count = 12 }) => {
  const picked = [];
  (listings || []).forEach(listing => {
    const id = idOf(listing);
    const isOwn = ownUserId && listing?.author?.id?.uuid === ownUserId;
    const isTaken = picked.some(l => idOf(l) === id);
    if (id && !isOwn && !isTaken && !excludeIds.includes(id) && picked.length < count) {
      picked.push(listing);
    }
  });
  return picked;
};

/**
 * "Trending with collectors": the newest listings mixed across universes, at most
 * `perUniverse` from one universe. The universes take turns, so the row is mixed from the
 * start. Listings without a universe count as one group of their own.
 *
 * @param {Array<Object>} listings the newest listings, newest first
 * @param {Object} options
 * @param {number?} options.perUniverse the most from one universe (2)
 * @param {number?} options.count the most to pick (12)
 * @param {string?} options.ownUserId the visitor's user ID: their own listings are left out
 * @returns {Array<Object>} the picked listings
 */
export const pickTrending = (listings, { perUniverse = 2, count = 12, ownUserId = null }) => {
  const groups = [];
  pickListings(listings, { ownUserId, count: Infinity }).forEach(listing => {
    const universe = valueOf(listing, UNIVERSE_KEY) || '';
    const group = groups.find(g => g.universe === universe);
    if (!group) {
      groups.push({ universe, listings: [listing] });
    } else if (group.listings.length < perUniverse) {
      group.listings.push(listing);
    }
  });

  const mixed = [];
  for (let round = 0; round < perUniverse; round++) {
    groups.forEach(group => {
      if (group.listings[round]) {
        mixed.push(group.listings[round]);
      }
    });
  }
  return mixed.slice(0, count);
};
