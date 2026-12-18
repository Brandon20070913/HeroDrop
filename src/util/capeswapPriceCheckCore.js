/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the rules, with nothing that needs a browser, so
 * the website, the server and the tests share them.
 *
 * - The same item: a strict key from the seller's own answers to "What is this item?" and the
 *   item or set number (configCapeSwapBuying.js, priceCheck.keyParts). A graded item also needs
 *   the same grading company and the same score, and is never compared with an ungraded one.
 *   The title is never compared. A listing without the answers has no key and no comparisons.
 * - A sold record: what an order's metadata keeps once it completed: the key, the title, the
 *   category, the universe, the condition, the item's own price (no shipping), the day and one
 *   photo. Nothing about who sold or bought.
 * - The label: with 3 or more sales of the same item in the last 12 months, the price is
 *   "below", "in line with" (within 10% of the middle price) or "above" recent sales.
 * - A listing's price changes, and which of them show.
 *
 * Only real completed CapeSwap sales are ever counted as sales. Nothing here estimates.
 *
 * - The "Sold" list (pre-launch fix 2) also shows an item from the moment its buyer paid, with
 *   the price and the day it was paid for. It leaves the list when the order is cancelled or
 *   refunded. An order that is paid but not completed is only ever shown there: it has no key,
 *   it is never written into the order's metadata, and Price Check never counts it.
 *
 * This file is a plain CommonJS file, like capeswapRecentSalesCore.js, so the server can read it
 * without a build step. Money is always in whole US cents.
 */
const settings = require('../config/configCapeSwapBuying');
const { isSuccessfulSale, isPaidOrder, paidAtOf } = require('./capeswapSellerStatsCore');
const { gradedFactsOf, scoreNumberOf } = require('./capeswapGradesCore');
const { soldPriceCentsOf } = require('./capeswapSaleRecordCore');
const { priceRange } = require('./capeswapRecentSalesCore');
const {
  SALE_IDENTITY_KEY,
  ITEM_NUMBER_KEY,
  normaliseText,
  normaliseMaker,
  normaliseLine,
  completedAtOf,
  middlePrice,
} = require('./capeswapValueCore');
const { wallClock } = require('./capeswapFirstsCore');

const DAY_MS = 24 * 60 * 60 * 1000;
const FLAG_ID = 'buyerPriceCheck';
const RAW = 'raw';
const SOLD_VERSION = 1;

const rules = () => settings.priceCheck || {};

/**
 * The calendar day of a time, as "2026-12-16", in the marketplace's own time zone. A sale or a
 * price change at 6 PM in California is still "today" there, not tomorrow as in world time.
 *
 * @param {Date|string|number} time
 * @returns {string}
 */
const toDay = time => wallClock(new Date(time), rules().dayTimeZone).day;
const windowDays = () => rules().windowDays || 365;
const minSales = () => rules().minSales || 3;

const isText = v => typeof v === 'string' && v.trim() !== '';
const isCents = v => Number.isInteger(v) && v > 0;
const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const clean = (v, max) =>
  typeof v === 'string' || typeof v === 'number'
    ? `${v}`
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : '';
const timeOf = v => {
  const at = v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(at) ? at : NaN;
};
const publicOf = listing => listing?.attributes?.publicData || {};

// ================ The same item ================ //

const topCategoryOf = publicData => {
  const id = (publicData || {})[rules().categoryField || 'categoryLevel1'];
  return isText(id) ? id.trim() : null;
};

// "9.80" and "9.8" are the same score; AFA's "U85" keeps its letter and "80+" its plus
const scoreKeyOf = score => {
  const text = clean(score, 12)
    .toLowerCase()
    .replace(/\s+/g, '');
  const parts = /^([a-z]*)(\d+(?:\.\d+)?)(\+?)$/.exec(text);
  const number = scoreNumberOf(text);
  return parts && number !== null
    ? `${parts[1]}${number}${parts[3]}`
    : text.replace(/[^a-z0-9.+]/g, '');
};

/**
 * The graded part of the key: "raw" for an ungraded item, "graded:cgc:9.8" for a graded one, or
 * null for a graded item that can't be compared: no known grading company, a company that is
 * not one company ("other"), or no score. A listing that names a grading company, a score or a
 * certificate number is never treated as ungraded, also when the company is new to the site.
 *
 * @param {Object?} publicData
 * @returns {string|null}
 */
const gradedPartOf = publicData => {
  const pub = publicData || {};
  const facts = gradedFactsOf(pub);
  const saysGraded =
    !!facts || [pub.gradingCompany, pub.gradeScore, pub.certNumber].some(v => clean(v, 40) !== '');
  if (!saysGraded) {
    return RAW;
  }
  const company = facts?.company || null;
  const score = facts?.score ? scoreKeyOf(facts.score) : '';
  if (!company || (rules().noCompareCompanies || []).includes(company) || !score) {
    return null;
  }
  return `graded:${company}:${score}`;
};

// The words people put before a number: "No. 300", "Issue #300", "Set 75192"
const NUMBER_WORDS = /^(?:(?:set|item|issue|card|no\.?|number|num\.?|#)\s*)+/;
// Letters and digits, in parts joined by one ".", "/" or "-". A "-" may come first ("-1").
const NUMBER_SHAPE = /^-?[a-z0-9]+(?:[./-][a-z0-9]+)*$/;
const LEGO_CATEGORY = 'lego-sets';

/**
 * One number written one way, without ever making two numbers one.
 *
 * The same: "#0300", "No. 300", "Issue 300" and "300"; a card's "001/165" and "1/165".
 * Different: "1.1", "1/2", "-1", "11", "12" and "1". The marks ".", "/" and "-" stay, because
 * they tell two numbers apart (a comic's issue -1, a card's 12/100).
 * LEGO prints a set number as "75192-1": that ending is dropped, for LEGO sets only.
 * A number with anything else in it (brackets, commas), or with no digit at all, gives no key:
 * no comparisons.
 *
 * @param {string|number} value what the seller typed
 * @param {string?} category the listing's top category
 * @returns {string} '' when there is no usable number
 */
const numberKeyOf = (value, category) => {
  let text = clean(value, 40)
    .toLowerCase()
    .replace(NUMBER_WORDS, '')
    .replace(/\s+/g, '');
  // A number has a digit in it: "see title" is not one
  if (!NUMBER_SHAPE.test(text) || !/\d/.test(text)) {
    return '';
  }
  if (category === LEGO_CATEGORY && /^\d{4,7}-1$/.test(text)) {
    text = text.slice(0, -2);
  }
  // "0300" is "300" and "001/165" is "1/165". Not after a ".": "1.05" is not "1.5".
  return text.replace(/(^-?|[/-])0+(?=\d)/g, '$1');
};

/**
 * The seller's own answers that the key is built from, cleaned up for comparing. Only what the
 * seller answered on the sell form counts: never the title, and never a guess by the AI.
 *
 * @param {Object?} publicData
 * @returns {{ brand: string, line: string, itemNumber: string, edition: string }}
 */
const keyAnswersOf = publicData => {
  const pub = publicData || {};
  const said = isPlainObject(pub[SALE_IDENTITY_KEY]) ? pub[SALE_IDENTITY_KEY] : {};
  return {
    brand: normaliseMaker(clean(said.brand, 80)),
    line: normaliseLine(clean(said.line, 80)),
    itemNumber: numberKeyOf(pub[ITEM_NUMBER_KEY], topCategoryOf(pub)),
    edition: normaliseText(clean(said.edition, 80)),
  };
};

/**
 * The key two listings of the same item share, or null when the listing can't be compared: its
 * category has no key, an answer the key needs is missing, or it is graded in a way that can't
 * be compared (gradedPartOf).
 *
 * @param {Object} listing with attributes.publicData
 * @returns {string|null} e.g. "comics#amazingspiderman1963|300|#graded:cgc:9.8"
 */
const priceCheckKeyOf = listing => {
  const pub = publicOf(listing);
  const category = topCategoryOf(pub);
  const parts = category ? (rules().keyParts || {})[category] : null;
  if (!parts || !Array.isArray(parts.use) || parts.use.length === 0) {
    return null;
  }
  const answers = keyAnswersOf(pub);
  if ((parts.required || []).some(part => !answers[part])) {
    return null;
  }
  const graded = gradedPartOf(pub);
  if (!graded) {
    return null;
  }
  return `${category}#${parts.use.map(part => answers[part] || '').join('|')}#${graded}`;
};

/**
 * Is the item of this key a graded one?
 */
const isGradedKey = key => isText(key) && key.split('#')[2] !== RAW;

// ================ Sold records ================ //

// What a sold record says about the item itself
const FACT_KEYS = ['condition', 'box', 'gradingCompany', 'gradeScore', 'grade'];
const factsOf = source =>
  FACT_KEYS.reduce((acc, key) => {
    const v = (source || {})[key];
    return isText(v) || typeof v === 'number' ? { ...acc, [key]: `${v}`.trim().slice(0, 40) } : acc;
  }, {});

const photoOf = photo =>
  isPlainObject(photo) && isText(photo.url) && /^https:\/\//.test(photo.url.trim())
    ? {
        ...(isText(photo.id) ? { id: photo.id.trim().slice(0, 60) } : {}),
        url: photo.url.trim().slice(0, 600),
      }
    : null;

/**
 * The sold record of a completed order, or null when the order is not a successful sale
 * (cancelled, refunded, not completed), has no item price in US dollars, or is a bundle.
 *
 * @param {Object} tx the order, with its steps and price lines
 * @param {Object} listing the listing it sold (title and publicData)
 * @param {Object?} options
 * @param {Object?} options.photo { id, url } of one photo of the listing
 * @param {number|Date?} options.now when the record is written
 * @returns {Object|null} { v, key, title, category, universe, facts, priceCents, soldAt, photo,
 *   savedAt }. key is null for an item that can't be compared; it still shows under "Sold".
 */
const soldRecordOf = (tx, listing, { photo = null, now = Date.now() } = {}) => {
  if (!isSuccessfulSale(tx)) {
    return null;
  }
  const priceCents = soldPriceCentsOf(tx);
  const soldAt = completedAtOf(tx);
  const title = clean(listing?.attributes?.title, 120);
  if (!isCents(priceCents) || !soldAt || !title) {
    return null;
  }
  const pub = publicOf(listing);
  return {
    v: SOLD_VERSION,
    key: priceCheckKeyOf(listing),
    title,
    category: topCategoryOf(pub),
    universe: isText(pub.universe) ? pub.universe.trim().slice(0, 40) : null,
    facts: factsOf(pub),
    priceCents,
    soldAt,
    photo: photoOf(photo),
    savedAt: new Date(timeOf(now)).toISOString(),
  };
};

/**
 * What the "Sold" list shows for an order whose buyer paid and that has not completed yet
 * (pre-launch fix 2): the title, the category, the universe, the condition, the item's own
 * price and the moment it was paid for. Null when the order is not paid, was cancelled or
 * refunded, has no item price in US dollars, or is a bundle.
 *
 * It has no key on purpose: Price Check compares completed sales only.
 *
 * @param {Object} tx the order, with its steps and price lines
 * @param {Object} listing the listing it sold (title and publicData)
 * @param {Object?} options { photo }
 * @returns {Object|null} { key: null, title, category, universe, facts, priceCents, soldAt,
 *   paidAt, photo }; soldAt and paidAt are both the moment the buyer paid
 */
const paidRecordOf = (tx, listing, { photo = null } = {}) => {
  if (!isPaidOrder(tx)) {
    return null;
  }
  const priceCents = soldPriceCentsOf(tx);
  const paidAt = paidAtOf(tx);
  const title = clean(listing?.attributes?.title, 120);
  if (!isCents(priceCents) || !paidAt || !title) {
    return null;
  }
  const pub = publicOf(listing);
  return {
    key: null,
    title,
    category: topCategoryOf(pub),
    universe: isText(pub.universe) ? pub.universe.trim().slice(0, 40) : null,
    facts: factsOf(pub),
    priceCents,
    soldAt: paidAt,
    paidAt,
    photo: photoOf(photo),
  };
};

/**
 * The sold record kept in an order's metadata, checked, or null when there is none (or it is
 * not one this code wrote).
 *
 * @param {Object?} metadata the order's metadata
 * @returns {Object|null}
 */
const soldRecordIn = metadata => {
  const saved = (metadata || {})[rules().soldKey || 'capeswapSold'];
  if (!isPlainObject(saved) || saved.v !== SOLD_VERSION) {
    return null;
  }
  const soldAt = timeOf(saved.soldAt);
  const title = clean(saved.title, 120);
  if (!isCents(saved.priceCents) || Number.isNaN(soldAt) || !title) {
    return null;
  }
  return {
    v: SOLD_VERSION,
    key: isText(saved.key) ? saved.key : null,
    title,
    category: isText(saved.category) ? saved.category : null,
    universe: isText(saved.universe) ? saved.universe : null,
    facts: factsOf(saved.facts),
    priceCents: saved.priceCents,
    soldAt: new Date(soldAt).toISOString(),
    photo: photoOf(saved.photo),
    savedAt: isText(saved.savedAt) ? saved.savedAt : null,
  };
};

/**
 * Does this order's metadata hold anything under the sold record's name?
 */
const hasSoldRecord = metadata => (metadata || {})[rules().soldKey || 'capeswapSold'] != null;

/**
 * What the server's list of sales holds for one order (server/api-util/capeswapPriceCheck/):
 *
 *   - a successful sale: its sold record, the kept one when the order has one (saved: true),
 *     otherwise one made from the listing as it is now (saved: false, to be written);
 *   - an order that is not a successful sale but still has a record: { remove: true };
 *   - an order whose buyer paid and that has not completed yet (never cancelled or refunded):
 *     what the "Sold" list shows for it, marked paidOnly: true. It is never written into the
 *     order and never counted by Price Check (pre-launch fix 2);
 *   - anything else: null.
 *
 * A successful sale also carries paidAt, the moment its buyer paid, when the order's steps say
 * it: the "Sold" list shows that day, so an item's day does not change when its order completes.
 *
 * @param {Object} tx the order, with metadata, steps and price lines
 * @param {Object?} listing the listing it sold
 * @param {Object?} options { photo, now }
 * @returns {Object|null}
 */
const soldEntryOf = (tx, listing, options = {}) => {
  const txId = tx?.id?.uuid || tx?.id || null;
  if (typeof txId !== 'string') {
    return null;
  }
  const metadata = tx?.attributes?.metadata;
  if (!isSuccessfulSale(tx)) {
    if (hasSoldRecord(metadata)) {
      return { txId, remove: true };
    }
    const paid = listing ? paidRecordOf(tx, listing, options) : null;
    return paid ? { ...paid, txId, paidOnly: true } : null;
  }
  const paidAt = paidAtOf(tx);
  const withPaidAt = entry => (paidAt ? { ...entry, paidAt } : entry);
  const kept = soldRecordIn(metadata);
  if (kept) {
    return withPaidAt({ ...kept, txId, saved: true });
  }
  const made = listing ? soldRecordOf(tx, listing, options) : null;
  return made ? withPaidAt({ ...made, txId, saved: false }) : null;
};

// ================ Comparing ================ //

const inWindow = (entry, now) => {
  const at = timeOf(entry?.soldAt);
  const end = timeOf(now);
  return at <= end && at >= end - windowDays() * DAY_MS;
};

/**
 * The completed sales of one item in the last 12 months, newest first. An order that is paid
 * but not completed is never one of them.
 *
 * @param {string?} key from priceCheckKeyOf
 * @param {Array<Object>} entries sold records
 * @param {Date|number?} now
 * @returns {Array<Object>}
 */
const salesOfKey = (key, entries, now = Date.now()) =>
  isText(key)
    ? (entries || [])
        .filter(
          e =>
            e &&
            !e.remove &&
            !e.paidOnly &&
            e.key === key &&
            isCents(e.priceCents) &&
            inWindow(e, now)
        )
        .sort((a, b) => timeOf(b.soldAt) - timeOf(a.soldAt))
    : [];

/**
 * The numbers behind the label, or null with fewer than 3 sales: how many sales, the middle
 * price, the lowest and the highest, and the first and last day a sale completed.
 *
 * @param {Array<Object>} sales from salesOfKey
 * @returns {{ count, middle, low, high, from, to }|null}
 */
const compareStatsOf = sales => {
  const list = sales || [];
  if (list.length < minSales()) {
    return null;
  }
  const amounts = list.map(s => s.priceCents).sort((a, b) => a - b);
  const times = list.map(s => timeOf(s.soldAt));
  return {
    count: list.length,
    middle: middlePrice(amounts),
    low: amounts[0],
    high: amounts[amounts.length - 1],
    from: toDay(Math.min(...times)),
    to: toDay(Math.max(...times)),
  };
};

/**
 * The label for a price against the middle price of recent sales: "inLine" within 10% either
 * way, otherwise "below" or "above". Null without both.
 *
 * @param {number} priceCents the price a buyer pays for the item now
 * @param {number} middleCents the middle price of recent sales
 * @returns {'below'|'inLine'|'above'|null}
 */
const priceLabelOf = (priceCents, middleCents) => {
  if (!isCents(priceCents) || !isCents(middleCents)) {
    return null;
  }
  const room = (middleCents * (rules().inLinePercent || 10)) / 100;
  if (priceCents < middleCents - room) {
    return 'below';
  }
  return priceCents > middleCents + room ? 'above' : 'inLine';
};

/**
 * "Last sold on CapeSwap": the newest sales, at most 5.
 *
 * @param {Array<Object>} sales from salesOfKey
 * @returns {Array<{ soldOn: string, amount: number, facts: Object }>}
 */
const lastSoldOf = sales =>
  (sales || []).slice(0, rules().lastSoldRows || 5).map(s => ({
    soldOn: toDay(s.soldAt),
    amount: s.priceCents,
    facts: s.facts || {},
  }));

/**
 * The price range the sell form suggests, or null with fewer than 5 sales: the lowest to the
 * highest sold price, without the single lowest and the single highest (priceRange, the rule
 * "usually sells for" already uses).
 *
 * @param {Array<Object>} sales from salesOfKey
 * @returns {{ low: number, high: number, count: number }|null}
 */
const suggestedRangeOf = sales => {
  const list = sales || [];
  if (list.length < (rules().suggestMinSales || 5)) {
    return null;
  }
  const range = priceRange(list.map(s => s.priceCents));
  return range ? { ...range, count: list.length } : null;
};

/**
 * "Others for sale now": the live listings of the same item, without this one.
 *
 * @param {Object} listing the listing being looked at
 * @param {Array<Object>} others live listings, each { id, key, priceCents, inStock }
 * @returns {{ count: number, lowest: number }|null} null when there are none
 */
const activeStatsOf = (listing, others) => {
  const key = priceCheckKeyOf(listing);
  const ownId = listing?.id?.uuid || listing?.id || null;
  const same = key
    ? (others || []).filter(
        o => o && o.key === key && o.id !== ownId && o.inStock !== false && isCents(o.priceCents)
      )
    : [];
  return same.length > 0
    ? { count: same.length, lowest: Math.min(...same.map(o => o.priceCents)) }
    : null;
};

/**
 * "N collectors hearted this": the count, or null under 3.
 */
const shownHeartsOf = count =>
  Number.isInteger(count) && count >= (rules().heartsMin || 3) ? count : null;

// ================ Price changes ================ //

const cleanChange = change => {
  const at = timeOf(change?.at);
  return !Number.isNaN(at) &&
    isCents(change.from) &&
    isCents(change.to) &&
    change.from !== change.to
    ? { at: new Date(at).toISOString(), from: change.from, to: change.to }
    : null;
};

/**
 * The price changes kept in a listing's metadata, oldest first.
 *
 * @param {Object?} metadata the listing's metadata
 * @returns {Array<{ at: string, from: number, to: number }>}
 */
const priceHistoryIn = metadata => {
  const saved = (metadata || {})[rules().historyKey || 'capeswapPriceHistory'];
  return (Array.isArray(saved) ? saved : [])
    .map(cleanChange)
    .filter(Boolean)
    .sort((a, b) => timeOf(a.at) - timeOf(b.at));
};

/**
 * The kept changes with one more, or null when there is nothing to add: not a change, or one
 * that is already kept (the same moment). Only the newest ones are kept (priceCheck.historyMax).
 *
 * @param {Array<Object>} history from priceHistoryIn
 * @param {{ at, from, to }} change
 * @returns {Array<Object>|null}
 */
const priceHistoryWith = (history, change) => {
  const next = cleanChange(change);
  const kept = (history || []).map(cleanChange).filter(Boolean);
  if (!next || kept.some(c => c.at === next.at)) {
    return null;
  }
  return [...kept, next]
    .sort((a, b) => timeOf(a.at) - timeOf(b.at))
    .slice(-(rules().historyMax || 24));
};

/**
 * The price changes a listing shows, newest first: the day and the price before and after.
 *
 * A raise followed by a drop within 7 days is not shown as a drop: the two count as one change
 * from the price before the raise. So a price put up and taken down again shows nothing, and
 * a drop below the old price shows only the real drop. The same holds for a raise made in
 * several steps: the drop takes back every step that began in the 7 days before it.
 *
 * @param {Array<Object>} history from priceHistoryIn
 * @returns {Array<{ on: string, from: number, to: number }>}
 */
const shownPriceChangesOf = history => {
  const windowMs = (rules().raiseThenDropDays || 7) * DAY_MS;
  const isRaise = c => c.to > c.from;
  const shown = [];
  (history || [])
    .map(cleanChange)
    .filter(Boolean)
    .sort((a, b) => timeOf(a.at) - timeOf(b.at))
    .forEach(change => {
      let next = { ...change, raisedAt: timeOf(change.at) };
      // A drop takes back the raises before it, newest first, for as long as it is still a
      // drop and the raise began within the 7 days before it
      while (next && next.to < next.from) {
        const last = shown[shown.length - 1];
        const takesBack = last && isRaise(last) && timeOf(next.at) - last.raisedAt <= windowMs;
        if (!takesBack) {
          break;
        }
        shown.pop();
        // Back at the old price: nothing happened. Otherwise one change from the old price,
        // which goes on counting from the day the raise began if it is still a raise.
        next =
          next.to === last.from
            ? null
            : { at: next.at, from: last.from, to: next.to, raisedAt: last.raisedAt };
      }
      if (next) {
        shown.push(next);
      }
    });
  return shown.reverse().map(c => ({ on: toDay(c.at), from: c.from, to: c.to }));
};

// ================ The "Sold" switch ================ //

const wordsOf = text =>
  clean(text, 120)
    .split(' ')
    .map(normaliseText)
    .filter(Boolean)
    .slice(0, 8);

// The moment an item sold, as the "Sold" list shows it: when its buyer paid. A sale read
// without its paid step falls back to the moment the order completed.
const shownAtOf = entry => {
  const paid = timeOf(entry?.paidAt);
  return Number.isNaN(paid) ? timeOf(entry?.soldAt) : paid;
};
const shownInWindow = (entry, now) => {
  const at = shownAtOf(entry);
  const end = timeOf(now);
  return at <= end && at >= end - windowDays() * DAY_MS;
};

// The most listing IDs one ask may leave out (the home shelf has fewer than 4 for sale when it
// asks)
const MAX_SKIPPED_LISTINGS = 12;
const LISTING_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const listingIdsOf = value =>
  (typeof value === 'string' ? value.split(',') : [])
    .map(v => v.trim().toLowerCase())
    .filter(v => LISTING_ID_PATTERN.test(v))
    .slice(0, MAX_SKIPPED_LISTINGS);
const isYes = value => value === true || value === '1' || value === 'true';

/**
 * One page of sold items for the "Sold" switch on search: the items bought in the last 12
 * months, newest first, with the search's own category, universe, condition and words.
 *
 * An item is here from the moment its buyer paid (pre-launch fix 2), with the price and the day
 * it was paid for, and it is gone once the order is cancelled or refunded (soldEntryOf).
 *
 * The home shelf (round 2, fix 3) also leaves out the listings it shows as for sale
 * (skipListings), so a live listing is never also a SOLD tile, and shows each listing once
 * (onePerListing). The listing IDs only come in; none is ever sent out.
 *
 * @param {Array<Object>} entries sold records
 * @param {Object} filters { category, universe, condition, keywords, page, limit,
 *   skipListings, onePerListing }. limit: a smaller page, for the home shelf and the empty
 *   search (1 up to priceCheck.soldPerPage). skipListings: listing IDs joined by commas, at
 *   most 12. onePerListing: '1' keeps only the newest sale of each listing.
 * @param {Date|number?} now
 * @returns {{ items: Array<Object>, page: number, pages: number, total: number }}
 *   items: { title, category, universe, facts, amount, soldOn, photoUrl }
 */
const soldPageOf = (entries, filters = {}, now = Date.now()) => {
  const fullPage = rules().soldPerPage || 24;
  const askedLimit = Number.parseInt(filters.limit, 10);
  const perPage =
    Number.isInteger(askedLimit) && askedLimit >= 1 ? Math.min(askedLimit, fullPage) : fullPage;
  const listOf = value =>
    clean(value, 200)
      .split(',')
      .map(v => v.trim())
      .filter(Boolean);
  const categories = listOf(filters.category);
  const universes = listOf(filters.universe);
  const conditions = listOf(filters.condition);
  const words = wordsOf(filters.keywords);
  const skipped = listingIdsOf(filters.skipListings);
  const sorted = (entries || [])
    .filter(e => e && !e.remove && isCents(e.priceCents) && shownInWindow(e, now))
    .filter(e => !(e.listingId && skipped.includes(e.listingId)))
    .filter(e => categories.length === 0 || categories.includes(e.category))
    .filter(e => universes.length === 0 || universes.includes(e.universe))
    .filter(e => conditions.length === 0 || conditions.includes(e.facts?.condition))
    .filter(e => {
      const title = normaliseText(e.title);
      return words.every(word => title.includes(word));
    })
    .sort((a, b) => shownAtOf(b) - shownAtOf(a));
  // Newest first, so the sale kept for a listing is its newest one
  const matching = isYes(filters.onePerListing)
    ? sorted.filter(
        (e, i) => !e.listingId || sorted.findIndex(o => o.listingId === e.listingId) === i
      )
    : sorted;
  const pages = Math.max(1, Math.ceil(matching.length / perPage));
  const asked = Number.parseInt(filters.page, 10);
  const page = Number.isInteger(asked) && asked >= 1 ? Math.min(asked, pages) : 1;
  return {
    items: matching.slice((page - 1) * perPage, page * perPage).map(e => ({
      title: e.title,
      category: e.category,
      universe: e.universe,
      facts: e.facts || {},
      amount: e.priceCents,
      soldOn: toDay(shownAtOf(e)),
      photoUrl: e.photo?.url || null,
    })),
    page,
    pages,
    total: matching.length,
  };
};

/**
 * Can a listing in this category ever have a key? Clothing, cosplay props and bundles cannot:
 * the site has no item or set number for them.
 *
 * @param {Object} listing { attributes: { publicData } }
 * @returns {boolean}
 */
const canHaveKey = listing => {
  const category = topCategoryOf(listing?.attributes?.publicData);
  const parts = category ? (rules().keyParts || {})[category] : null;
  return !!parts && Array.isArray(parts.use) && parts.use.length > 0;
};

module.exports = {
  FLAG_ID,
  canHaveKey,
  RAW,
  SOLD_VERSION,
  topCategoryOf,
  gradedPartOf,
  keyAnswersOf,
  priceCheckKeyOf,
  isGradedKey,
  soldRecordOf,
  paidRecordOf,
  soldRecordIn,
  hasSoldRecord,
  soldEntryOf,
  salesOfKey,
  compareStatsOf,
  priceLabelOf,
  lastSoldOf,
  suggestedRangeOf,
  activeStatsOf,
  shownHeartsOf,
  priceHistoryIn,
  priceHistoryWith,
  shownPriceChangesOf,
  soldPageOf,
};
