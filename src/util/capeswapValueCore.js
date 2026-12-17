/**
 * CapeSwap: what a collection is worth. The rules for the two value cards ("Your collection is
 * worth" and "Where the value is"), the weekly snapshots, and "CapeSwap value". One file, shared
 * by the website (which shows the numbers) and the server (which saves the weekly snapshots and
 * the CapeSwap values), so both always count the same way.
 *
 * Where each number comes from
 * - Every collection item has one current value, from one source:
 *   "Your estimate" (what the owner typed; the default), or
 *   "CapeSwap value" (the middle price of completed CapeSwap sales of the same item in the last
 *   90 days, at least 3 sales; only when the owner chose it).
 *   A licensed price guide can be added later as a third source (LICENSED_SOURCE); it is not
 *   used today. Prices are never taken from eBay or any other site.
 * - The owner's estimate is never overwritten: it is kept in its own key, and the source says
 *   which of the two is the current value.
 * - Values are kept in US dollars (cents). The page may show them converted.
 *
 * It is a plain "module.exports" file, like capeswapSellerStatsCore.js, so the server can read
 * it without a build step.
 */
const { COMPLETED_TRANSITIONS, isSuccessfulSale } = require('./capeswapSellerStatsCore');
const { isProfessionallyGraded, gradeBandOf } = require('./capeswapGradesCore');

const DAY_MS = 24 * 60 * 60 * 1000;

// ================ Settings ================ //

// The listing type of a collection item. Never add a listing type with this ID in Console.
const COLLECTION_LISTING_TYPE = 'capeswap-collection';

// The currency values are kept in
const VALUE_CURRENCY = 'USD';

// The sources of an item's current value
const ESTIMATE_SOURCE = 'estimate';
const CAPESWAP_SOURCE = 'capeswap';
// A licensed price guide, later (see server/api-util/capeswapCollectionValues/licensedPriceGuide.js)
const LICENSED_SOURCE = 'licensed';

// "CapeSwap value": completed CapeSwap sales of the same item in the last 90 days, at least 3
const CAPESWAP_VALUE_RULES = { windowDays: 90, minSales: 3 };

// A CapeSwap value is saved again at least this often, so "updated Dec 7" stays fresh
const CAPESWAP_VALUE_REFRESH_DAYS = 7;

// The owner's weekly totals: two years of weekly points
const MAX_HISTORY_POINTS = 105;
// An item's own value history (one point a day at most, only when the value changes)
const MAX_ITEM_VALUE_POINTS = 120;
// An item's CapeSwap value over time (for "+8% 1y")
const MAX_CAPESWAP_POINTS = 60;
// A trend like "+8% 1y" needs CapeSwap values at least this many days apart
const TREND_MIN_DAYS = 28;

// "Where the value is": the biggest categories by name, then "Other"
const TOP_CATEGORIES = 4;
const OTHER_CATEGORY = 'other';

// ================ Where things are stored ================ //

// A collection item is a listing. Its public data (anyone can read it):
const ITEM_PUBLIC_KEYS = {
  category: 'collectionCategory',
  condition: 'collectionCondition',
  grade: 'collectionGrade',
  // Only while the owner shows values: the current value and its source
  shownValue: 'shownValue',
  shownValueSource: 'shownValueSource',
  saleListingId: 'saleListingId',
  // 'sold' once the item sold through CapeSwap
  state: 'collectionState',
};

// Its private data (only the owner, and the marketplace's own server, can read it):
const ITEM_PRIVATE_KEYS = {
  paidPrice: 'paidPrice',
  estimatedValue: 'estimatedValue',
  // The current value over time, [{ d: 'YYYY-MM-DD', v: cents }]
  valueHistory: 'valueHistory',
  // 'estimate' or 'capeswap'
  valueSource: 'valueSource',
  // The latest CapeSwap value the server found: { amount, currency, sales, updatedAt }
  capeswapValue: 'capeswapValue',
  // The CapeSwap value the owner chose to use: same shape
  capeswapUsed: 'capeswapUsed',
  // CapeSwap values over time, [{ d, v }]
  capeswapHistory: 'capeswapHistory',
  // "Keep this item updated with CapeSwap value"
  keepCapeswapUpdated: 'keepCapeswapUpdated',
  // What the item is: { brand, line, itemNumber, edition }
  itemIdentity: 'itemIdentity',
  removedAt: 'removedAt',
  soldAt: 'soldAt',
};

const ITEM_STATE_SOLD = 'sold';

// The owner's own keys
const OWNER_KEYS = {
  // Public data: "Show values on my shared collection"
  showValues: 'showCollectionValues',
  // Private data: "Keep all items updated with CapeSwap value when available"
  keepAllUpdated: 'keepCapeswapValues',
  // Private data: the weekly snapshots, [{ d: Monday, v: total, c: price change, at, f }]
  history: 'collectionHistory',
};

// What identifies an item, for matching CapeSwap sales
const IDENTITY_KEYS = ['brand', 'line', 'itemNumber', 'edition'];

// A sale listing's own "What is this item?" answers (recent sale prices, 1-7), in its public
// data: { brand, line, edition }. The number is the Console field "itemNumber".
const SALE_IDENTITY_KEY = 'itemIdentity';
const ITEM_NUMBER_KEY = 'itemNumber';

// ================ Small helpers ================ //

const isAmount = v =>
  !!v && typeof v === 'object' && Number.isInteger(v.amount) && v.amount >= 0 && !!v.currency;
const isUsd = v => isAmount(v) && v.currency === VALUE_CURRENCY;
const isDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const timeOf = date =>
  date instanceof Date ? date.getTime() : typeof date === 'number' ? date : Date.parse(date);
const toDay = date => new Date(timeOf(date)).toISOString().slice(0, 10);
const dayMs = day => Date.parse(`${day}T00:00:00Z`);
const addDays = (day, days) => toDay(dayMs(day) + days * DAY_MS);
const daysBetween = (fromDay, toDayValue) => (dayMs(toDayValue) - dayMs(fromDay)) / DAY_MS;

const attributesOf = item => item?.attributes || {};
const publicOf = item => attributesOf(item).publicData || {};
const privateOf = item => attributesOf(item).privateData || {};

/**
 * The Monday of the date's week, as YYYY-MM-DD (UTC).
 */
const weekStart = date => {
  const d = new Date(timeOf(date));
  const utc = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const weekday = (new Date(utc).getUTCDay() + 6) % 7; // Monday 0 ... Sunday 6
  return toDay(utc - weekday * DAY_MS);
};

/**
 * Points [{ d, v }] in date order, one per day (the last one wins), junk left out.
 */
const cleanValuePoints = points => {
  const byDay = (Array.isArray(points) ? points : [])
    .filter(p => isDay(p?.d) && Number.isInteger(p?.v) && p.v >= 0)
    .reduce((acc, p) => ({ ...acc, [p.d]: { d: p.d, v: p.v } }), {});
  return Object.values(byDay).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
};

/**
 * A history of daily values with a new value in it. Same day: replaced. Same value as the last
 * point: nothing new.
 */
const pointsWithValue = (points, amount, now, max) => {
  const clean = cleanValuePoints(points);
  const today = toDay(now);
  const before = clean.filter(p => p.d !== today);
  const last = before[before.length - 1];
  if (!Number.isInteger(amount) || amount < 0) {
    return clean;
  }
  if (last && last.v === amount) {
    return before.slice(-max);
  }
  return [...before, { d: today, v: amount }].slice(-max);
};

const itemHistoryWithValue = (points, amount, now = new Date()) =>
  pointsWithValue(points, amount, now, MAX_ITEM_VALUE_POINTS);

/**
 * The value on a day: the last point on or before it, or null.
 */
const valueOnDay = (points, day) => {
  const before = points.filter(p => p.d <= day);
  return before.length > 0 ? before[before.length - 1].v : null;
};

// ================ An item's value ================ //

const cleanCapeswap = v =>
  isUsd(v)
    ? {
        amount: v.amount,
        currency: v.currency,
        sales: Number.isInteger(v.sales) ? v.sales : null,
        updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : null,
      }
    : null;

/**
 * Which source the item's current value comes from: 'capeswap' only when the owner chose a
 * CapeSwap value and one is saved; otherwise the owner's estimate.
 */
const valueSourceOf = item => {
  const priv = privateOf(item);
  return priv[ITEM_PRIVATE_KEYS.valueSource] === CAPESWAP_SOURCE &&
    cleanCapeswap(priv[ITEM_PRIVATE_KEYS.capeswapUsed])
    ? CAPESWAP_SOURCE
    : ESTIMATE_SOURCE;
};

/**
 * The item's current value, for the owner, with its source. Null when there is none yet.
 *
 * @param {Object} item a collection item with its private data (the owner's own listing)
 * @returns {{amount, currency, source, sales?, updatedAt?}|null}
 */
const currentValueOf = item => {
  const priv = privateOf(item);
  if (valueSourceOf(item) === CAPESWAP_SOURCE) {
    return { ...cleanCapeswap(priv[ITEM_PRIVATE_KEYS.capeswapUsed]), source: CAPESWAP_SOURCE };
  }
  const estimate = priv[ITEM_PRIVATE_KEYS.estimatedValue];
  return isAmount(estimate)
    ? { amount: estimate.amount, currency: estimate.currency, source: ESTIMATE_SOURCE }
    : null;
};

/**
 * The CapeSwap value the server found for the item, shown as a suggestion. Null when none.
 */
const capeswapSuggestionOf = item =>
  cleanCapeswap(privateOf(item)[ITEM_PRIVATE_KEYS.capeswapValue]);

/**
 * A sold item (sold through CapeSwap from the collection).
 */
const isSoldItem = item =>
  publicOf(item)[ITEM_PUBLIC_KEYS.state] === ITEM_STATE_SOLD ||
  typeof privateOf(item)[ITEM_PRIVATE_KEYS.soldAt] === 'string';

/**
 * Is the item in the collection now? Not sold, not removed (closed) and not deleted.
 */
const isActiveItem = item => {
  const { state, deleted } = attributesOf(item);
  return !deleted && (state == null || state === 'published') && !isSoldItem(item);
};

/**
 * The total: the current values of the items in the collection now, in cents (US dollars).
 * Sold and removed items, and items without a value, add nothing.
 */
const collectionTotal = items =>
  (items || []).filter(isActiveItem).reduce((sum, item) => {
    const value = currentValueOf(item);
    return value && value.currency === VALUE_CURRENCY ? sum + value.amount : sum;
  }, 0);

/**
 * How many items in the collection have no value yet ("3 items have no value yet").
 */
const itemsWithoutValue = items =>
  (items || []).filter(isActiveItem).filter(item => !currentValueOf(item)).length;

// ================ Where the value is ================ //

/**
 * Whole percents that add up to exactly 100 (largest remainder), or all 0 for a 0 total.
 */
const sharesOf = amounts => {
  const total = amounts.reduce((s, a) => s + a, 0);
  if (total <= 0) {
    return amounts.map(() => 0);
  }
  const exact = amounts.map(a => (a / total) * 100);
  const floors = exact.map(Math.floor);
  let left = 100 - floors.reduce((s, f) => s + f, 0);
  const order = exact
    .map((e, i) => ({ i, rest: e - Math.floor(e) }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  const shares = [...floors];
  for (let k = 0; left > 0 && k < order.length; k += 1, left -= 1) {
    shares[order[k].i] += 1;
  }
  return shares;
};

/**
 * "Where the value is": the value of each category, biggest first. The 4 biggest named
 * categories get a row each; everything else (and items without a category) is "Other".
 *
 * @param {Array<Object>} items the owner's items (with private data)
 * @param {Object?} options
 * @param {number?} options.top how many named categories get a row
 * @returns {Array<{category: string, amount: number, share: number, fraction: number}>}
 *   category is a category ID or OTHER_CATEGORY; share is a whole percent (all add up to 100);
 *   fraction is the exact part of the total (0 to 1), for the bar
 */
const valueByCategory = (items, options = {}) => {
  const { top = TOP_CATEGORIES } = options;
  const sums = {};
  let uncategorised = 0;
  (items || []).filter(isActiveItem).forEach(item => {
    const value = currentValueOf(item);
    if (!value || value.currency !== VALUE_CURRENCY || value.amount === 0) {
      return;
    }
    const category = publicOf(item)[ITEM_PUBLIC_KEYS.category];
    if (typeof category === 'string' && category && category !== OTHER_CATEGORY) {
      sums[category] = (sums[category] || 0) + value.amount;
    } else {
      uncategorised += value.amount;
    }
  });
  const named = Object.entries(sums)
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount || (a.category < b.category ? -1 : 1));
  const shown = named.slice(0, top);
  const otherAmount = named.slice(top).reduce((s, r) => s + r.amount, 0) + uncategorised;
  const rows =
    otherAmount > 0 ? [...shown, { category: OTHER_CATEGORY, amount: otherAmount }] : shown;
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const shares = sharesOf(rows.map(r => r.amount));
  return rows.map((r, i) => ({
    ...r,
    share: shares[i],
    fraction: total > 0 ? r.amount / total : 0,
  }));
};

// ================ The chip: price changes only ================ //

const itemValuePoints = item => cleanValuePoints(privateOf(item)[ITEM_PRIVATE_KEYS.valueHistory]);

/**
 * The price-change part: how much the items' values changed since each was added, up to the
 * end of the day. Every item ever in the collection counts, also sold and removed ones (their
 * values stop changing when they leave), so adding or removing an item never moves it.
 *
 * @param {Array<Object>} items all the owner's items, also closed ones (with private data)
 * @param {string} day YYYY-MM-DD
 * @returns {number} cents, can be below 0
 */
const priceChangeOnDay = (items, day) =>
  (items || []).reduce((sum, item) => {
    if (attributesOf(item).deleted) {
      return sum;
    }
    const points = itemValuePoints(item);
    if (points.length === 0 || points[0].d > day) {
      return sum;
    }
    return sum + (valueOnDay(points, day) - points[0].v);
  }, 0);

/**
 * The owner's weekly snapshots, in date order. Old points without the price-change part keep
 * `c: null`.
 */
const cleanHistory = history => {
  const byWeek = (Array.isArray(history) ? history : [])
    .filter(p => isDay(p?.d) && Number.isInteger(p?.v) && p.v >= 0)
    .reduce(
      (acc, p) => ({
        ...acc,
        [p.d]: {
          d: p.d,
          v: p.v,
          c: Number.isInteger(p.c) ? p.c : null,
          ...(isDay(p.at) ? { at: p.at } : {}),
          ...(p.f ? { f: 1 } : {}),
        },
      }),
      {}
    );
  return Object.values(byWeek).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
};

// The day a collection started: its first snapshot, or its first item
const startDayOf = (items, history) => {
  const days = [
    ...cleanHistory(history).map(p => p.at || p.d),
    ...(items || []).flatMap(item => {
      const points = itemValuePoints(item);
      const created = attributesOf(item).createdAt;
      return [
        ...(points.length > 0 ? [points[0].d] : []),
        ...(created && !Number.isNaN(timeOf(created)) ? [toDay(created)] : []),
      ];
    }),
  ].sort();
  return days[0] || null;
};

/**
 * The chip, "Up $730 this year": how much the values of the items changed in the last 12
 * months (or since each item was added, when that is later). Only price changes: adding or
 * removing an item never moves it.
 *
 * - A collection younger than 12 months: the change since the start ("since you started").
 * - Otherwise: the price-change part now, less the one from the weekly snapshot saved closest
 *   to 12 months ago (within 10 days), or worked out from the items' own histories.
 *
 * @param {Object} params
 * @param {Array<Object>} params.items all the owner's items, also sold and removed ones
 * @param {Array<Object>?} params.history the weekly snapshots
 * @param {Date?} params.now
 * @returns {{change: number, isYear: boolean}|null} null when there is no collection yet
 */
const chipChange = ({ items, history, now = new Date() }) => {
  const start = startDayOf(items, history);
  if (!start) {
    return null;
  }
  const today = toDay(now);
  const yearAgo = toDay(timeOf(now) - 365 * DAY_MS);
  const changeNow = priceChangeOnDay(items, today);
  if (start > yearAgo) {
    return { change: changeNow, isYear: false };
  }
  const nearYearAgo = cleanHistory(history)
    .filter(p => p.c != null && Math.abs(daysBetween(p.at || p.d, yearAgo)) <= 10)
    .sort(
      (a, b) =>
        Math.abs(daysBetween(a.at || a.d, yearAgo)) - Math.abs(daysBetween(b.at || b.d, yearAgo))
    )[0];
  const changeThen = nearYearAgo ? nearYearAgo.c : priceChangeOnDay(items, yearAgo);
  return { change: changeNow - changeThen, isYear: true };
};

// ================ Weekly snapshots ================ //

/**
 * This week's snapshot: the total and the price-change part.
 *
 * @param {Array<Object>} items all the owner's items, also sold and removed ones
 * @param {Date?} now
 * @returns {{total: number, change: number}}
 */
const snapshotOf = (items, now = new Date()) => ({
  total: collectionTotal(items),
  change: priceChangeOnDay(items, toDay(now)),
});

/**
 * The owner's history with this week's snapshot in it. A week has one point: a later
 * snapshot in the same week replaces it. Weeks nobody saved (nobody visited, the server was
 * asleep) are filled with the last known point carried forward, so the chart never has gaps.
 * Two years of weeks are kept.
 *
 * @param {Array<Object>?} history
 * @param {{total: number, change: number}} snapshot
 * @param {Date?} now
 * @returns {Array<Object>|null} the new history, or null when nothing changed
 */
const historyWithSnapshot = (history, snapshot, now = new Date()) => {
  const { total, change } = snapshot || {};
  if (!Number.isInteger(total) || total < 0 || !Number.isInteger(change)) {
    return null;
  }
  const points = cleanHistory(history);
  const week = weekStart(now);
  const today = toDay(now);
  const current = points.find(p => p.d === week);
  if (current && current.v === total && current.c === change && !current.f) {
    return null;
  }
  const before = points.filter(p => p.d < week);
  const filled = [...before];
  const last = before[before.length - 1];
  if (last) {
    // Never more than two years of filled weeks
    const earliest = addDays(week, -7 * MAX_HISTORY_POINTS);
    let next = addDays(weekStart(dayMs(last.d)), 7);
    if (next < earliest) {
      next = earliest;
    }
    while (next < week) {
      filled.push({ d: next, v: last.v, c: last.c, f: 1 });
      next = addDays(next, 7);
    }
  }
  return [...filled, { d: week, v: total, c: change, at: today }].slice(-MAX_HISTORY_POINTS);
};

// ================ The 12-month chart ================ //

/**
 * The line of the 12-month chart: the weekly totals of the last year and today's total, as
 * x (0 to width) and y (top to bottom). With fewer than 2 points the line is flat ("Your chart
 * fills in week by week").
 *
 * @param {Array<Object>?} history the weekly snapshots
 * @param {number} currentTotal cents
 * @param {Date?} now
 * @param {{width: number, top: number, bottom: number}} box
 * @returns {{points: Array<{x, y}>, flat: boolean, fullYear: boolean, from: string}}
 */
const chartLine = (
  history,
  currentTotal,
  now = new Date(),
  box = { width: 800, top: 40, bottom: 168 }
) => {
  const today = toDay(now);
  const yearAgo = toDay(timeOf(now) - 365 * DAY_MS);
  const thisWeek = weekStart(now);
  const series = [
    ...cleanHistory(history).filter(p => p.d >= yearAgo && p.d < thisWeek),
    { d: today, v: Number.isInteger(currentTotal) ? currentTotal : 0 },
  ];
  const middle = Math.round(((box.top + box.bottom) / 2) * 10) / 10;
  if (series.length < 2) {
    return {
      points: [{ x: 0, y: middle }, { x: box.width, y: middle }],
      flat: true,
      fullYear: false,
      from: today,
    };
  }
  const first = series[0];
  const fullYear = daysBetween(first.d, today) >= 330;
  const startTime = fullYear ? timeOf(now) - 365 * DAY_MS : dayMs(first.d);
  const span = Math.max(1, timeOf(now) - startTime);
  const values = series.map(p => p.v);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min;
  const points = series.map(p => {
    const t = p.d === today ? timeOf(now) : dayMs(p.d);
    const x = Math.max(0, Math.min(box.width, ((t - startTime) / span) * box.width));
    const y = range === 0 ? middle : box.bottom - ((p.v - min) / range) * (box.bottom - box.top);
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  });
  return { points, flat: false, fullYear, from: first.d };
};

// ================ CapeSwap value ================ //

// Words compared without case, accents, spaces or punctuation
const normaliseText = text =>
  typeof text === 'string'
    ? text
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '')
    : '';

// "#001", "No. 1" and "1" are the same number
const normaliseNumber = text =>
  normaliseText(
    typeof text === 'string' ? text.replace(/^\s*(#|no\.?|number)\s*/i, '') : ''
  ).replace(/^0+(?=\d)/, '');

// "Image Comics" and "Image", "BOOM! Studios" and "BOOM!" are the same maker
const MAKER_ENDINGS = /(\s+(comics?|publishing|publications|entertainment|toys|studios?|inc\.?|ltd\.?|llc|co\.?))+\s*$/i;
const normaliseMaker = text =>
  normaliseText(typeof text === 'string' ? text.replace(MAKER_ENDINGS, '') : '') ||
  normaliseText(text);

// "The Amazing Spider-Man" and "Amazing Spider-Man" are the same series
const normaliseLine = text =>
  normaliseText(typeof text === 'string' ? text.replace(/^\s*the\s+/i, '') : '');

const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * What identifies an item, from what is saved on a listing: the owner's or seller's own item
 * details, Snap and list's item details, or listing fields with the same keys in Console.
 *
 * A sale listing with the seller's own "What is this item?" answers (1-7) uses only those and
 * its item number: an empty box means there is nothing there (a regular cover, no exclusive),
 * never Snap and list's guess.
 *
 * @param {Object} listing a collection item or a sale listing (with private data)
 * @returns {{brand, line, itemNumber, edition}} each a string, maybe empty
 */
const identityOf = listing => {
  const priv = privateOf(listing);
  const pub = publicOf(listing);
  const sellerSaid = pub[SALE_IDENTITY_KEY];
  const itemNumber = pub[ITEM_NUMBER_KEY];
  const sources = isPlainObject(sellerSaid)
    ? [
        {
          ...sellerSaid,
          itemNumber: typeof itemNumber === 'number' ? `${itemNumber}` : itemNumber,
        },
      ]
    : [priv[ITEM_PRIVATE_KEYS.itemIdentity], priv.capeswapAi?.identity, pub];
  return IDENTITY_KEYS.reduce((acc, key) => {
    const found = sources.map(s => s?.[key]).find(v => typeof v === 'string' && v.trim());
    return { ...acc, [key]: found ? found.trim() : '' };
  }, {});
};

/**
 * The identity as one key: brand, line, item or set number and edition. Needs at least the
 * brand and the number; otherwise the item cannot be matched (null).
 */
const identityKey = identity => {
  const brand = normaliseMaker(identity?.brand);
  const number = normaliseNumber(identity?.itemNumber);
  if (!brand || !number) {
    return null;
  }
  return [brand, normaliseLine(identity?.line), number, normaliseText(identity?.edition)].join('|');
};

/**
 * Similar condition: the same Console condition; a graded item also the same grade band.
 */
const conditionKey = (condition, grade) => {
  if (typeof condition !== 'string' || !condition) {
    return null;
  }
  if (condition === 'graded') {
    return typeof grade === 'string' && grade ? `graded:${grade}` : null;
  }
  return condition;
};

/**
 * The key a collection item is matched on, or null when it cannot be matched.
 */
const itemMatchKey = item => {
  const pub = publicOf(item);
  const identity = identityKey(identityOf(item));
  const condition = conditionKey(pub[ITEM_PUBLIC_KEYS.condition], pub[ITEM_PUBLIC_KEYS.grade]);
  return identity && condition ? `${identity}#${condition}` : null;
};

/**
 * A sale listing's similar-condition key: its condition, or for a professionally graded item
 * "graded" and its score band (from the grading company's score, or the old "grade" field).
 */
const saleConditionKeyOf = publicData => {
  const pub = publicData || {};
  return isProfessionallyGraded(pub)
    ? conditionKey('graded', gradeBandOf(pub))
    : conditionKey(pub.condition, pub.grade);
};

/**
 * The key a sale listing is matched on: what it is and its condition (saleConditionKeyOf).
 */
const saleListingMatchKey = listing => {
  const identity = identityKey(identityOf(listing));
  const condition = saleConditionKeyOf(publicOf(listing));
  return identity && condition ? `${identity}#${condition}` : null;
};

// When the order completed: the time of its "completed" step
const completedAtOf = tx => {
  const steps = Array.isArray(tx?.attributes?.transitions) ? tx.attributes.transitions : [];
  const step = steps.find(s => COMPLETED_TRANSITIONS.includes(s?.transition));
  const at = step?.createdAt;
  return at && !Number.isNaN(timeOf(at)) ? new Date(timeOf(at)).toISOString() : null;
};

// The price of the item itself: no shipping, no fees, no discount
const itemPriceOf = tx => {
  const lines = Array.isArray(tx?.attributes?.lineItems) ? tx.attributes.lineItems : [];
  const line = lines.find(l => l?.code === 'line-item/item' && !l.reversal);
  const price = line?.unitPrice;
  return isUsd(price) ? price.amount : null;
};

/**
 * One completed CapeSwap sale, as used for "CapeSwap value". Null for an order that is not a
 * successful sale (cancelled, refunded, not completed), not in US dollars, or of an item that
 * cannot be identified.
 *
 * @param {Object} tx the order, with attributes.transitions and attributes.lineItems
 * @param {Object} listing the listing it sold (with private data)
 * @returns {{key: string, amount: number, completedAt: string, listingId: string}|null}
 */
const saleOf = (tx, listing) => {
  if (!isSuccessfulSale(tx)) {
    return null;
  }
  const completedAt = completedAtOf(tx);
  const amount = itemPriceOf(tx);
  const key = saleListingMatchKey(listing);
  const listingId = listing?.id?.uuid || listing?.id || null;
  if (!completedAt || amount == null || !key) {
    return null;
  }
  return { key, amount, completedAt, listingId: typeof listingId === 'string' ? listingId : null };
};

/**
 * The middle price: the middle one, or the average of the two in the middle.
 */
const middlePrice = amounts => {
  const sorted = [...amounts].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[half] : Math.round((sorted[half - 1] + sorted[half]) / 2);
};

/**
 * "CapeSwap value" of an item: the middle price of completed CapeSwap sales of the same item in
 * similar condition in the last 90 days. Needs at least 3 sales; otherwise null.
 *
 * @param {Object} item a collection item (with private data)
 * @param {Array<Object>} sales from saleOf
 * @param {Date?} now
 * @returns {{amount, currency, sales, updatedAt}|null}
 */
const capeswapValueFor = (item, sales, now = new Date()) => {
  const key = itemMatchKey(item);
  if (!key) {
    return null;
  }
  const end = timeOf(now);
  const start = end - CAPESWAP_VALUE_RULES.windowDays * DAY_MS;
  const matching = (sales || []).filter(s => {
    const at = timeOf(s?.completedAt);
    return s?.key === key && Number.isInteger(s.amount) && at >= start && at <= end;
  });
  if (matching.length < CAPESWAP_VALUE_RULES.minSales) {
    return null;
  }
  return {
    amount: middlePrice(matching.map(s => s.amount)),
    currency: VALUE_CURRENCY,
    sales: matching.length,
    updatedAt: toDay(now),
  };
};

// ================ Item trends ================ //

const TREND_PERIODS = [
  { id: '1y', days: 365 },
  { id: '6m', days: 182 },
  { id: '3m', days: 91 },
  { id: '1m', days: 30 },
];

/**
 * An item's trend, like "+8% 1y". Only for items valued by CapeSwap value, with at least 2
 * CapeSwap values a few weeks (28 days) apart. Items on "Your estimate" get no trend.
 *
 * @param {Object} item (with private data)
 * @param {Date?} now
 * @returns {{percent: number, period: string}|null}
 */
const itemTrend = (item, now = new Date()) => {
  if (valueSourceOf(item) !== CAPESWAP_SOURCE) {
    return null;
  }
  const points = cleanValuePoints(privateOf(item)[ITEM_PRIVATE_KEYS.capeswapHistory]);
  const current = currentValueOf(item)?.amount;
  if (points.length < 2 || !Number.isInteger(current)) {
    return null;
  }
  if (daysBetween(points[0].d, points[points.length - 1].d) < TREND_MIN_DAYS) {
    return null;
  }
  const today = toDay(now);
  const age = p => daysBetween(p.d, today);
  const period = TREND_PERIODS.find(pd => points.some(p => age(p) >= pd.days * 0.9));
  if (!period) {
    return null;
  }
  const before = points.filter(p => age(p) >= period.days * 0.9);
  const base = before[before.length - 1];
  if (!base || base.v === 0) {
    return null;
  }
  return { percent: Math.round(((current - base.v) / base.v) * 100), period: period.id };
};

/**
 * Gain or loss against what the owner paid (owner only).
 *
 * @returns {{amount: number, percent: number|null}|null}
 */
const gainVsPaid = item => {
  const paid = privateOf(item)[ITEM_PRIVATE_KEYS.paidPrice];
  const value = currentValueOf(item);
  if (!isAmount(paid) || !value || paid.currency !== value.currency) {
    return null;
  }
  const amount = value.amount - paid.amount;
  return {
    amount,
    percent: paid.amount > 0 ? Math.round((amount / paid.amount) * 100) : null,
  };
};

// ================ Changing values ================ //

const amountOrNull = amount =>
  Number.isInteger(amount) && amount >= 0 ? { amount, currency: VALUE_CURRENCY } : null;

/**
 * What visitors may see of one item: its current value and source, only while the owner
 * shows values. Never what was paid.
 */
const shownValueParams = (value, showValues) =>
  showValues && value
    ? {
        [ITEM_PUBLIC_KEYS.shownValue]: { amount: value.amount, currency: value.currency },
        [ITEM_PUBLIC_KEYS.shownValueSource]: value.source || ESTIMATE_SOURCE,
      }
    : { [ITEM_PUBLIC_KEYS.shownValue]: null, [ITEM_PUBLIC_KEYS.shownValueSource]: null };

/**
 * The change to save when the owner sets an item's value: a new estimate, "Use this value",
 * "Use my estimate", or the "Keep this item updated" switch. The estimate is only changed when
 * a new one is given. The value history gets a point when the current value changes.
 *
 * @param {Object} item (with private data)
 * @param {Object} choice
 * @param {number|null?} choice.estimate a new estimate in cents (null clears it); left out keeps it
 * @param {string?} choice.source 'estimate' or 'capeswap'; left out keeps the current one
 * @param {boolean?} choice.keepUpdated left out keeps the current setting
 * @param {Object?} options
 * @param {boolean?} options.showValues the owner's "Show values" switch
 * @param {Date?} options.now
 * @returns {{privateData: Object, publicData: Object}}
 */
const itemValueParams = (item, choice = {}, options = {}) => {
  const { showValues = false, now = new Date() } = options;
  const priv = privateOf(item);
  const oldEstimate = isAmount(priv[ITEM_PRIVATE_KEYS.estimatedValue])
    ? priv[ITEM_PRIVATE_KEYS.estimatedValue]
    : null;
  const estimate = Object.prototype.hasOwnProperty.call(choice, 'estimate')
    ? amountOrNull(choice.estimate)
    : oldEstimate;
  const suggestion = capeswapSuggestionOf(item);
  const used = cleanCapeswap(priv[ITEM_PRIVATE_KEYS.capeswapUsed]);
  const wanted = choice.source || valueSourceOf(item);
  // "Use this value" takes the latest suggestion; without one, a value used before stays
  const nextUsed = wanted === CAPESWAP_SOURCE ? (choice.source ? suggestion || used : used) : used;
  const source = wanted === CAPESWAP_SOURCE && nextUsed ? CAPESWAP_SOURCE : ESTIMATE_SOURCE;
  const current =
    source === CAPESWAP_SOURCE
      ? { ...nextUsed, source }
      : estimate
      ? { amount: estimate.amount, currency: estimate.currency, source }
      : null;
  const keepUpdated =
    typeof choice.keepUpdated === 'boolean'
      ? choice.keepUpdated
      : priv[ITEM_PRIVATE_KEYS.keepCapeswapUpdated] === true;
  return {
    privateData: {
      [ITEM_PRIVATE_KEYS.estimatedValue]: estimate,
      [ITEM_PRIVATE_KEYS.valueSource]: source,
      [ITEM_PRIVATE_KEYS.capeswapUsed]: nextUsed || null,
      [ITEM_PRIVATE_KEYS.keepCapeswapUpdated]: keepUpdated,
      [ITEM_PRIVATE_KEYS.valueHistory]: current
        ? itemHistoryWithValue(priv[ITEM_PRIVATE_KEYS.valueHistory], current.amount, now)
        : cleanValuePoints(priv[ITEM_PRIVATE_KEYS.valueHistory]),
    },
    publicData: shownValueParams(current, showValues),
  };
};

const sameCapeswap = (a, b) =>
  (!a && !b) || (!!a && !!b && a.amount === b.amount && a.sales === b.sales);

const isStale = (value, now) =>
  !value?.updatedAt ||
  !isDay(value.updatedAt.slice(0, 10)) ||
  daysBetween(value.updatedAt.slice(0, 10), toDay(now)) >= CAPESWAP_VALUE_REFRESH_DAYS;

/**
 * What the server saves on an item after looking up its CapeSwap value: the new suggestion,
 * and, when the owner asked to keep the item updated (for this item, or for all items), the
 * item's current value. The owner's estimate is never changed. Null when nothing changed.
 *
 * @param {Object} item (with private data)
 * @param {Object} params
 * @param {Object|null} params.capeswapValue from capeswapValueFor
 * @param {boolean} params.keepAllUpdated the owner's "Keep all items updated" setting
 * @param {boolean} params.showValues the owner's "Show values" switch
 * @param {Date?} params.now
 * @returns {{privateData: Object, publicData: Object}|null}
 */
const itemRefreshParams = (item, params) => {
  const { capeswapValue, keepAllUpdated = false, showValues = false, now = new Date() } = params;
  const priv = privateOf(item);
  const oldSuggestion = capeswapSuggestionOf(item);
  const privateData = {};
  let publicData = {};

  if (
    !sameCapeswap(oldSuggestion, capeswapValue) ||
    (capeswapValue && isStale(oldSuggestion, now))
  ) {
    privateData[ITEM_PRIVATE_KEYS.capeswapValue] = capeswapValue || null;
    if (capeswapValue) {
      privateData[ITEM_PRIVATE_KEYS.capeswapHistory] = pointsWithValue(
        priv[ITEM_PRIVATE_KEYS.capeswapHistory],
        capeswapValue.amount,
        now,
        MAX_CAPESWAP_POINTS
      );
    }
  }

  const follows = keepAllUpdated || priv[ITEM_PRIVATE_KEYS.keepCapeswapUpdated] === true;
  const used = cleanCapeswap(priv[ITEM_PRIVATE_KEYS.capeswapUsed]);
  const needsUse =
    follows &&
    capeswapValue &&
    (valueSourceOf(item) !== CAPESWAP_SOURCE ||
      !sameCapeswap(used, capeswapValue) ||
      isStale(used, now));
  if (needsUse) {
    const withSuggestion = {
      ...item,
      attributes: {
        ...attributesOf(item),
        privateData: { ...priv, [ITEM_PRIVATE_KEYS.capeswapValue]: capeswapValue },
      },
    };
    const change = itemValueParams(
      withSuggestion,
      { source: CAPESWAP_SOURCE },
      { showValues, now }
    );
    Object.assign(privateData, {
      [ITEM_PRIVATE_KEYS.valueSource]: change.privateData[ITEM_PRIVATE_KEYS.valueSource],
      [ITEM_PRIVATE_KEYS.capeswapUsed]: change.privateData[ITEM_PRIVATE_KEYS.capeswapUsed],
      [ITEM_PRIVATE_KEYS.valueHistory]: change.privateData[ITEM_PRIVATE_KEYS.valueHistory],
    });
    publicData = change.publicData;
  }

  return Object.keys(privateData).length > 0 ? { privateData, publicData } : null;
};

module.exports = {
  COLLECTION_LISTING_TYPE,
  VALUE_CURRENCY,
  ESTIMATE_SOURCE,
  CAPESWAP_SOURCE,
  LICENSED_SOURCE,
  CAPESWAP_VALUE_RULES,
  MAX_HISTORY_POINTS,
  MAX_ITEM_VALUE_POINTS,
  MAX_CAPESWAP_POINTS,
  TREND_MIN_DAYS,
  TOP_CATEGORIES,
  OTHER_CATEGORY,
  ITEM_PUBLIC_KEYS,
  ITEM_PRIVATE_KEYS,
  ITEM_STATE_SOLD,
  OWNER_KEYS,
  IDENTITY_KEYS,
  SALE_IDENTITY_KEY,
  ITEM_NUMBER_KEY,
  toDay,
  weekStart,
  cleanValuePoints,
  cleanHistory,
  itemHistoryWithValue,
  valueSourceOf,
  currentValueOf,
  capeswapSuggestionOf,
  isSoldItem,
  isActiveItem,
  collectionTotal,
  itemsWithoutValue,
  sharesOf,
  valueByCategory,
  priceChangeOnDay,
  chipChange,
  snapshotOf,
  historyWithSnapshot,
  chartLine,
  identityOf,
  identityKey,
  normaliseText,
  normaliseMaker,
  normaliseLine,
  normaliseNumber,
  conditionKey,
  itemMatchKey,
  saleConditionKeyOf,
  saleListingMatchKey,
  completedAtOf,
  itemPriceOf,
  saleOf,
  middlePrice,
  capeswapValueFor,
  itemTrend,
  gainVsPaid,
  shownValueParams,
  itemValueParams,
  itemRefreshParams,
};
