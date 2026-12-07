/**
 * CapeSwap: the collection on a seller's profile. Items a fan owns, with photos, that are not
 * for sale.
 *
 * How a collection item is stored
 * - Each item is a Sharetribe listing with its own listing type, COLLECTION_LISTING_TYPE. That
 *   type is not one of the listing types in Console, so the sell form, checkout and search do
 *   not know it. Photos work exactly like on any listing.
 * - It never has a price, a stock count or an order process, so it cannot be bought and no
 *   order (and so no chat) can start on it. The server could not work out a price for it.
 * - Every listing search on the site asks only for the Console listing types
 *   (validListingTypeParams), so collection items never show in search, Browse, the home page
 *   shelves or "For sale". A listing card that is handed one anyway draws nothing.
 * - What the owner paid and what they think it is worth are in the listing's private data,
 *   which only the owner can read. A visitor sees an item's value only when the owner switched
 *   on "Show values on my shared collection": then the site copies the estimate into the
 *   item's public data as `shownValue`, and takes it out again when the switch goes off.
 *
 * The owner's total over time (for the 12-month chart) is a short list in their own private
 * data: one point per week.
 */
import { types as sdkTypes } from './sdkLoader';

const { Money } = sdkTypes;

// The listing type of a collection item. Never add a listing type with this ID in Console.
export const COLLECTION_LISTING_TYPE = 'capeswap-collection';

// Public data keys of a collection item
export const COLLECTION_KEYS = {
  category: 'collectionCategory',
  condition: 'collectionCondition',
  shownValue: 'shownValue',
  saleListingId: 'saleListingId',
};

// Private data keys of a collection item (only the owner can read them)
export const COLLECTION_PRIVATE_KEYS = {
  paidPrice: 'paidPrice',
  estimatedValue: 'estimatedValue',
  valueHistory: 'valueHistory',
};

// The owner's settings and history (user's public and private data)
export const SHOW_VALUES_KEY = 'showCollectionValues';
export const HISTORY_KEY = 'collectionHistory';

// Limits
export const MAX_COLLECTION_PHOTOS = 8;
export const MAX_HISTORY_POINTS = 60; // a bit more than a year of weekly points
export const MAX_ITEM_VALUE_POINTS = 24;

const DAY_MS = 24 * 60 * 60 * 1000;

// ================ Which listings are collection items ================ //

/**
 * @param {Object?} listing a listing as Sharetribe sends it
 * @returns {boolean} true for a collection item
 */
export const isCollectionItem = listing =>
  listing?.attributes?.publicData?.listingType === COLLECTION_LISTING_TYPE;

/**
 * The search filter that keeps every listing search to the listing types in Console, so
 * collection items never show up where things are for sale.
 *
 * @param {Array<Object>?} listingTypes config.listing.listingTypes
 * @returns {Object} { pub_listingType: [...] }, or {} when Console has no listing types
 */
export const validListingTypeParams = listingTypes => {
  const ids = (Array.isArray(listingTypes) ? listingTypes : [])
    .map(t => t?.listingType)
    .filter(id => typeof id === 'string' && id && id !== COLLECTION_LISTING_TYPE);
  return ids.length > 0 ? { pub_listingType: ids } : {};
};

// ================ Values ================ //

const isAmount = v =>
  Number.isInteger(v?.amount) && v.amount >= 0 && typeof v.currency === 'string';

/**
 * What the item is worth, for the owner. Today this is the owner's own estimate.
 *
 * PRICE GUIDE: once CapeSwap has a price guide, look the item up here and use what similar
 * items really sold for on CapeSwap (for example the middle of the last 10 sales), and keep the
 * owner's own estimate as the fallback. Everything else on the page (total, chart, "Where the
 * value is", trends) is worked out from this one function.
 *
 * @param {Object} item a collection item with its private data (the owner's own listing)
 * @returns {{amount: number, currency: string}|null}
 */
export const ownerValueOf = item => {
  const estimate = item?.attributes?.privateData?.[COLLECTION_PRIVATE_KEYS.estimatedValue];
  return isAmount(estimate) ? estimate : null;
};

/**
 * What a visitor may see: only the value the owner chose to show.
 *
 * @param {Object} item a collection item as anyone can read it
 * @returns {{amount: number, currency: string}|null}
 */
export const shownValueOf = item => {
  const shown = item?.attributes?.publicData?.[COLLECTION_KEYS.shownValue];
  return isAmount(shown) ? shown : null;
};

/**
 * The value to draw on an item card.
 *
 * @param {Object} item
 * @param {Object} view from profileView()
 * @returns {{amount: number, currency: string}|null}
 */
export const valueForViewer = (item, view) => {
  if (view?.isOwner) {
    return ownerValueOf(item);
  }
  return view?.canSeeItemValues ? shownValueOf(item) : null;
};

export const toMoney = value => (isAmount(value) ? new Money(value.amount, value.currency) : null);

/**
 * The owner's total, in the marketplace currency. Items in another currency are left out.
 *
 * @param {Array<Object>} items the owner's collection items
 * @param {string} currency
 * @returns {number} in cents
 */
export const collectionTotal = (items, currency) =>
  (items || []).reduce((sum, item) => {
    const value = ownerValueOf(item);
    return value && value.currency === currency ? sum + value.amount : sum;
  }, 0);

/**
 * "Where the value is": the total of each category, biggest first.
 *
 * @param {Array<Object>} items the owner's collection items
 * @param {string} currency
 * @returns {Array<{category: string|null, amount: number}>}
 */
export const valueByCategory = (items, currency) => {
  const byCategory = (items || []).reduce((acc, item) => {
    const value = ownerValueOf(item);
    if (!value || value.currency !== currency || value.amount === 0) {
      return acc;
    }
    const category = item?.attributes?.publicData?.[COLLECTION_KEYS.category] || null;
    const key = category || '';
    return { ...acc, [key]: (acc[key] || 0) + value.amount };
  }, {});
  return Object.entries(byCategory)
    .map(([category, amount]) => ({ category: category || null, amount }))
    .sort((a, b) => b.amount - a.amount);
};

// ================ History: one point a week ================ //

const toDay = date => new Date(date).toISOString().slice(0, 10);

/**
 * The Monday of the date's week, as YYYY-MM-DD (UTC).
 */
export const weekStart = date => {
  const d = new Date(date);
  const utc = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const weekday = (new Date(utc).getUTCDay() + 6) % 7; // Monday 0 ... Sunday 6
  return toDay(utc - weekday * DAY_MS);
};

const cleanPoints = points =>
  (Array.isArray(points) ? points : [])
    .filter(p => typeof p?.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.d))
    .filter(p => Number.isInteger(p?.v) && p.v >= 0)
    .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));

/**
 * The owner's history with this week's total in it. A week has one point: a later total in
 * the same week replaces it. Returns null when nothing needs saving.
 *
 * @param {Array<Object>?} history [{ d: 'YYYY-MM-DD' (Monday), v: cents }]
 * @param {number} total cents
 * @param {Date} now
 * @returns {Array<Object>|null}
 */
export const historyWithThisWeek = (history, total, now = new Date()) => {
  const points = cleanPoints(history);
  const week = weekStart(now);
  const current = points.find(p => p.d === week);
  if (current && current.v === total) {
    return null;
  }
  const others = points.filter(p => p.d !== week);
  return [...others, { d: week, v: total }].slice(-MAX_HISTORY_POINTS);
};

/**
 * An item's own value history, with a new estimate in it (one point a day).
 */
export const itemHistoryWithValue = (valueHistory, amount, now = new Date()) => {
  const points = cleanPoints(valueHistory);
  const today = toDay(now);
  const last = points[points.length - 1];
  if (!Number.isInteger(amount) || amount < 0 || (last && last.v === amount)) {
    return points;
  }
  return [...points.filter(p => p.d !== today), { d: today, v: amount }].slice(
    -MAX_ITEM_VALUE_POINTS
  );
};

// A trend is shown only with at least this much history
export const MIN_TREND_DAYS = 28;

// The periods a trend can cover, longest first
const TREND_PERIODS = [
  { id: '1y', days: 365 },
  { id: '6m', days: 182 },
  { id: '3m', days: 91 },
  { id: '1m', days: 30 },
];

const ageInDays = (day, now) => (now.getTime() - Date.parse(`${day}T00:00:00Z`)) / DAY_MS;

/**
 * An item's trend, like "+8% 1y": the change since the value that period ago. Null when there
 * is not enough history (less than 4 weeks) or nothing to compare with.
 *
 * @param {Array<Object>?} valueHistory [{ d, v }]
 * @param {number?} currentAmount cents
 * @param {Date} now
 * @returns {{percent: number, period: string}|null}
 */
export const itemTrend = (valueHistory, currentAmount, now = new Date()) => {
  const points = cleanPoints(valueHistory);
  if (!Number.isInteger(currentAmount) || points.length === 0) {
    return null;
  }
  // The longest period that the history covers (90% of it is enough)
  const period = TREND_PERIODS.find(p =>
    points.some(point => ageInDays(point.d, now) >= p.days * 0.9)
  );
  if (!period) {
    return null;
  }
  // The point closest to the start of that period, on or before it if there is one
  const startAge = period.days;
  const before = points.filter(p => ageInDays(p.d, now) >= startAge * 0.9);
  const base = before[before.length - 1];
  if (!base || base.v === 0) {
    return null;
  }
  const percent = Math.round(((currentAmount - base.v) / base.v) * 100);
  return { percent, period: period.id };
};

/**
 * The change of the owner's total, for the chip "Up $730 this year". Compared with the point
 * from a year ago, or with the oldest point when the history is shorter. Null with less than
 * 4 weeks of history.
 *
 * @param {Array<Object>?} history [{ d, v }]
 * @param {number} currentTotal cents
 * @param {Date} now
 * @returns {{change: number, isYear: boolean, since: string}|null}
 */
export const totalTrend = (history, currentTotal, now = new Date()) => {
  const points = cleanPoints(history).filter(p => ageInDays(p.d, now) <= 400);
  const old = points.filter(p => ageInDays(p.d, now) >= MIN_TREND_DAYS);
  if (old.length === 0 || !Number.isInteger(currentTotal)) {
    return null;
  }
  const yearAgo = old.filter(p => ageInDays(p.d, now) >= 365 * 0.9);
  // The weekly point closest to exactly a year ago
  const closestToYear = (best, p) =>
    Math.abs(ageInDays(p.d, now) - 365) < Math.abs(ageInDays(best.d, now) - 365) ? p : best;
  const base = yearAgo.length > 0 ? yearAgo.reduce(closestToYear) : old[0];
  return { change: currentTotal - base.v, isYear: yearAgo.length > 0, since: base.d };
};

/**
 * The line of the 12-month chart: the weekly points of the last year and today's total, as
 * x (0 to width) and y (top to bottom). Null with fewer than 3 points or less than 3 weeks.
 *
 * @param {Array<Object>?} history [{ d, v }]
 * @param {number} currentTotal cents
 * @param {Date} now
 * @param {{width: number, top: number, bottom: number}} box
 * @returns {{points: Array<{x: number, y: number}>, fullYear: boolean, from: string}|null}
 */
export const chartLine = (
  history,
  currentTotal,
  now = new Date(),
  box = { width: 800, top: 40, bottom: 168 }
) => {
  const inYear = cleanPoints(history).filter(p => ageInDays(p.d, now) <= 366);
  const today = toDay(now);
  const series = [
    ...inYear.filter(p => p.d !== weekStart(now) && p.d < today),
    { d: today, v: currentTotal },
  ];
  const first = series[0];
  if (series.length < 3 || ageInDays(first.d, now) < 21) {
    return null;
  }
  const fullYear = ageInDays(first.d, now) >= 330;
  const startTime = fullYear ? now.getTime() - 365 * DAY_MS : Date.parse(`${first.d}T00:00:00Z`);
  const span = now.getTime() - startTime;
  const values = series.map(p => p.v);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min;
  const points = series.map(p => {
    const t = p.d === today ? now.getTime() : Date.parse(`${p.d}T00:00:00Z`);
    const x = Math.max(0, Math.min(box.width, ((t - startTime) / span) * box.width));
    const y =
      range === 0
        ? (box.top + box.bottom) / 2
        : box.bottom - ((p.v - min) / range) * (box.bottom - box.top);
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  });
  return { points, fullYear, from: first.d };
};

// ================ Stickers ================ //

// The mockup's HOT and PRICE DROP stickers need data CapeSwap does not have (views, price
// history of sale listings), so they are not used: no made-up labels.
export const STICKER_FOR_SALE = 'forSale';
export const STICKER_WANTED = 'wanted';

/**
 * The sticker on a collection item: FOR SALE when the owner listed it and the listing is open.
 *
 * @param {Object} item
 * @param {Array<string>} openSaleListingIds IDs of the owner's listings that are for sale now
 * @returns {string|null}
 */
export const collectionItemSticker = (item, openSaleListingIds = []) => {
  const saleId = item?.attributes?.publicData?.[COLLECTION_KEYS.saleListingId];
  return saleId && openSaleListingIds.includes(saleId) ? STICKER_FOR_SALE : null;
};

// ================ Writing ================ //

const amountOrNull = (amount, currency) =>
  Number.isInteger(amount) && amount >= 0 ? { amount, currency } : null;

/**
 * What to send to Sharetribe for a new or changed collection item.
 *
 * @param {Object} values from the form: title, category, condition, paidAmount, valueAmount
 *   (cents)
 * @param {Object} options
 * @param {string} options.currency the marketplace currency
 * @param {boolean} options.showValues the owner's "Show values" switch
 * @param {Object?} options.existing the item before the change
 * @param {Date?} options.now
 * @returns {Object} title, publicData, privateData
 */
export const collectionItemParams = (values, options) => {
  const { currency, showValues = false, existing = null, now = new Date() } = options;
  const { title, category, condition, paidAmount, valueAmount } = values || {};
  const estimate = amountOrNull(valueAmount, currency);
  const oldHistory = existing?.attributes?.privateData?.[COLLECTION_PRIVATE_KEYS.valueHistory];
  return {
    title: (title || '').trim(),
    publicData: {
      listingType: COLLECTION_LISTING_TYPE,
      [COLLECTION_KEYS.category]: category || null,
      [COLLECTION_KEYS.condition]: condition || null,
      [COLLECTION_KEYS.shownValue]: showValues && estimate ? estimate : null,
    },
    privateData: {
      [COLLECTION_PRIVATE_KEYS.paidPrice]: amountOrNull(paidAmount, currency),
      [COLLECTION_PRIVATE_KEYS.estimatedValue]: estimate,
      [COLLECTION_PRIVATE_KEYS.valueHistory]: estimate
        ? itemHistoryWithValue(oldHistory, estimate.amount, now)
        : cleanPoints(oldHistory),
    },
  };
};

/**
 * Which items need their public `shownValue` changed so it matches the owner's switch:
 * on, every estimate is shown; off, none is.
 *
 * @param {Array<Object>} items the owner's collection items (with private data)
 * @param {boolean} showValues
 * @returns {Array<{id: Object, shownValue: Object|null}>}
 */
export const shownValueChanges = (items, showValues) =>
  (items || [])
    .map(item => {
      const wanted = showValues ? ownerValueOf(item) : null;
      const now = shownValueOf(item);
      const same = JSON.stringify(wanted) === JSON.stringify(now);
      return same ? null : { id: item.id, shownValue: wanted };
    })
    .filter(Boolean);

/**
 * The listing draft that "Sell this" starts: the same title, category and condition.
 * Price, description and the rest are filled in by the seller (or by Snap and list).
 *
 * @param {Object} item the collection item
 * @param {Object} listingType the first listing type in Console (config.listing.listingTypes[0])
 * @returns {Object} params for sdk.ownListings.createDraft
 */
export const saleDraftParams = (item, listingType) => {
  const { title, publicData = {} } = item?.attributes || {};
  const { listingType: typeId, transactionType = {} } = listingType || {};
  const category = publicData[COLLECTION_KEYS.category];
  const condition = publicData[COLLECTION_KEYS.condition];
  return {
    title,
    publicData: {
      listingType: typeId,
      transactionProcessAlias: transactionType.alias,
      unitType: transactionType.unitType,
      ...(category ? { categoryLevel1: category } : {}),
      ...(condition ? { condition } : {}),
    },
    privateData: { capeswapFromCollectionItem: item?.id?.uuid || null },
  };
};

// ================ Money typed into a form ================ //

// The most a value can be: $10,000,000
const MAX_AMOUNT = 1000000000;

/**
 * Read an amount typed by the owner: "1,250", "$1250.50" or "1250". Empty is "no amount".
 *
 * @param {string?} text
 * @returns {{cents: number|null, valid: boolean}}
 */
export const parseAmount = text => {
  const cleaned = (text || '').replace(/[\s$,]/g, '');
  if (cleaned === '') {
    return { cents: null, valid: true };
  }
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return { cents: null, valid: false };
  }
  const [whole, part = ''] = cleaned.split('.');
  const cents = Number(whole) * 100 + Number(part.padEnd(2, '0'));
  return cents <= MAX_AMOUNT ? { cents, valid: true } : { cents: null, valid: false };
};

/**
 * An amount in cents as the owner would type it: 125050 -> "1250.50", 125000 -> "1250".
 */
export const amountToText = amount => {
  if (!Number.isInteger(amount?.amount)) {
    return '';
  }
  const whole = Math.floor(amount.amount / 100);
  const cents = amount.amount % 100;
  return cents === 0 ? `${whole}` : `${whole}.${String(cents).padStart(2, '0')}`;
};
