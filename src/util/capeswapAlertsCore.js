/**
 * CapeSwap alerts (Build 7, switch ALERTS): the rules the website and the server share.
 *
 * A member's alerts live in the private part of their own account (privateData.capeswapAlerts),
 * which only the member and the marketplace's operator can read. Only this server writes it:
 *
 *   saved    the alerts the member made, 25 at most:
 *            { id, kind: 'search', label, query, at, paused }   "Tell me when one is listed"
 *            { id, kind: 'item', label, key, number, category, words, from, at, paused }
 *                                                               "Tell me when another one is listed"
 *   matches  what was found for the member, newest last, 40 at most:
 *            { k, l, r, t, p?, m? }  k: what it was found for ("a:<alert id>", "w:<wish id>",
 *            "h:<hearted listing id>"), l: the listing, r: why (REASONS), t: when, p: the new
 *            price in cents (price drops), m: 1 once an email told the member or none will
 *   mailed   { [k]: time } the last alert email for each k (one a day for each)
 *   sent     the times of the member's last alert emails (3 a day at most)
 *
 * Follow a seller (switch FOLLOW_SELLERS) adds one more k: "f:<seller id>", a new listing from
 * a seller the member follows. All of those share ONE "last email" note ("f"), so a member gets
 * at most one email a day about the sellers they follow, however many they follow.
 *
 * Hearts and the wishlist are not copied here: the server reads them where they already are
 * (privateData.favorites, privateData.wishlist).
 *
 * This file is read by the website and by the server: plain CommonJS, no React.
 */
const settings = require('../config/configCapeSwapBuying');
const searchFilters = require('../config/configSearchFilters');
const exactItem = require('./capeswapExactItemCore');
const { priceCheckKeyOf, topCategoryOf } = require('./capeswapPriceCheckCore');

const rules = () => settings.alerts || {};

const ALERTS_KEY = 'capeswapAlerts';
const KIND_SEARCH = 'search';
const KIND_ITEM = 'item';

// Why a listing was found
const REASON_NEW = 'new'; // a new listing fits a saved alert or a wish
const REASON_DROP = 'drop'; // a hearted listing's price went down 5% or more
const REASON_OFFER = 'offer'; // the seller sent a private price to the listing's hearts
const REASON_BACK = 'back'; // a hearted listing that was on hold can be bought again
const REASONS = [REASON_NEW, REASON_DROP, REASON_OFFER, REASON_BACK];

const DAY_MS = 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const maxAlerts = () => (Number.isInteger(rules().maxAlerts) ? rules().maxAlerts : 25);
const maxMatches = () => (Number.isInteger(rules().maxMatches) ? rules().maxMatches : 40);
const emailsPerDay = () => (Number.isInteger(rules().emailsPerDay) ? rules().emailsPerDay : 3);
const dropPercent = () =>
  Number.isFinite(rules().priceDropPercent) ? rules().priceDropPercent : 5;

const isText = value => typeof value === 'string' && value.trim().length > 0;
const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const timeOf = value => {
  const time = isText(value) ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : null;
};
const clean = (value, max) =>
  `${value == null ? '' : value}`
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

// ================ What an alert looks for ================ //

// The parts of a search address an alert keeps: the words, the price range, the "exact item"
// number and the filters (pub_...). Sorting, the page number and the map are left out.
const QUERY_KEY = /^(keywords|price|exact|pub_[A-Za-z][A-Za-z0-9_]{0,40})$/;
const MAX_QUERY_KEYS = 12;

/**
 * The search an alert keeps, cleaned, or null when nothing would be left to look for.
 *
 * @param {Object?} params the search page's address parts, e.g. { keywords, pub_categoryLevel1 }
 * @returns {Object|null}
 */
const cleanQuery = params => {
  if (!isPlainObject(params)) {
    return null;
  }
  const query = Object.keys(params)
    .filter(key => QUERY_KEY.test(key))
    .sort()
    .reduce((all, key) => {
      const raw = params[key];
      const value = clean(Array.isArray(raw) ? raw.join(',') : raw, key === 'keywords' ? 120 : 200);
      return value && Object.keys(all).length < MAX_QUERY_KEYS ? { ...all, [key]: value } : all;
    }, {});
  if (query.price && !/^\d{1,9}(\.\d{1,2})?,\d{1,9}(\.\d{1,2})?$/.test(query.price)) {
    delete query.price;
  }
  return Object.keys(query).length > 0 ? query : null;
};

/**
 * Two alerts for the same search are one alert.
 */
const queryKeyOf = query =>
  Object.keys(query || {})
    .sort()
    .map(key => `${key}=${`${query[key]}`.toLowerCase()}`)
    .join('&');

// Words for comparing: lower case, no accents, no punctuation
const plain = value =>
  `${value == null ? '' : value}`
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

// "Spider-Man #300" -> ["spider-man", "300"]: a word may keep the dash inside it
const wordsOf = value =>
  plain(value)
    .replace(/[^a-z0-9-]+/g, ' ')
    .split(' ')
    .map(word => word.replace(/^-+|-+$/g, ''))
    .filter(Boolean);

// Every way a word of a text can be found: "spider-man" also as "spiderman", "spider", "man"
const tokensOf = value => {
  const tokens = new Set();
  wordsOf(value).forEach(word => {
    tokens.add(word);
    if (word.includes('-')) {
      tokens.add(word.replace(/-/g, ''));
      word.split('-').forEach(part => part && tokens.add(part));
    }
  });
  return tokens;
};

// "figures" finds "figure" and the other way round
const hasWord = (tokens, word) =>
  tokens.has(word) ||
  tokens.has(`${word}s`) ||
  (word.length > 3 && word.endsWith('s') && tokens.has(word.slice(0, -1)));

/**
 * Is every word of the phrase in the text? "spider-man" is also found as "spiderman" and as
 * "spider man".
 */
const hasAllWords = (tokens, phrase) => {
  const wanted = wordsOf(phrase);
  return (
    wanted.length > 0 &&
    wanted.every(word => {
      if (hasWord(tokens, word) || hasWord(tokens, word.replace(/-/g, ''))) {
        return true;
      }
      const parts = word.split('-').filter(Boolean);
      return parts.length > 1 && parts.every(part => hasWord(tokens, part));
    })
  );
};

const publicOf = listing => listing?.attributes?.publicData || {};

// What a member's words are looked for in: the title, the description and the seller's
// answers on the sell form (never anything private)
const searchTextOf = listing => {
  const attributes = listing?.attributes || {};
  const answers = [];
  const add = value => {
    if (typeof value === 'string' || typeof value === 'number') {
      answers.push(`${value}`);
    } else if (Array.isArray(value)) {
      value.forEach(add);
    } else if (isPlainObject(value)) {
      Object.values(value).forEach(add);
    }
  };
  // RR-12: the grade filter's own number (98 for 9.8) is not something anyone reads or types
  const { [searchFilters.grade.key]: omitGradeNumber, ...readable } = publicOf(listing);
  add(readable);
  return [attributes.title, attributes.description, ...answers].filter(Boolean).join(' ');
};

const priceCentsOf = listing => {
  const amount = listing?.attributes?.price?.amount;
  return Number.isInteger(amount) && amount >= 0 ? amount : null;
};

// One filter of a search address against the listing's answer for that field
const filterFits = (wanted, answer) => {
  if (answer == null || answer === '') {
    return false;
  }
  const mode = /^has_(all|any):/.exec(wanted);
  const values = (mode ? wanted.slice(mode[0].length) : wanted)
    .split(',')
    .map(v => plain(v).trim())
    .filter(Boolean);
  if (values.length === 0) {
    return true;
  }
  if (Array.isArray(answer)) {
    const have = answer.map(v => plain(v).trim());
    return mode && mode[1] === 'any'
      ? values.some(v => have.includes(v))
      : values.every(v => have.includes(v));
  }
  if (typeof answer === 'number') {
    const numbers = values.map(Number);
    if (numbers.length === 2 && numbers.every(Number.isFinite)) {
      return answer >= numbers[0] && answer <= numbers[1];
    }
    return numbers.includes(answer);
  }
  return values.includes(plain(answer).trim());
};

/**
 * Does a listing fit a saved search? Every word must be in the listing, the price must be in
 * the range, and every filter must fit the seller's answer.
 *
 * @param {Object} query from cleanQuery
 * @param {Object} listing with attributes { title, description, price, publicData }
 * @returns {boolean}
 */
const searchFits = (query, listing) => {
  if (!isPlainObject(query) || Object.keys(query).length === 0) {
    return false;
  }
  const pub = publicOf(listing);
  return Object.keys(query).every(key => {
    const wanted = query[key];
    if (key === 'keywords') {
      return hasAllWords(tokensOf(searchTextOf(listing)), wanted);
    }
    if (key === 'price') {
      const [min, max] = `${wanted}`.split(',').map(Number);
      const cents = priceCentsOf(listing);
      return cents != null && cents >= Math.round(min * 100) && cents <= Math.round(max * 100);
    }
    if (key === 'exact') {
      return exactItem.isExactMatch(pub[exactItem.ITEM_NUMBER_FIELD], wanted);
    }
    if (key === `pub_${searchFilters.offers.key}`) {
      // RR-12 "Accepts offers": a listing without an answer accepts them
      return (pub[searchFilters.offers.key] === true) !== (wanted === searchFilters.offers.wanted);
    }
    return filterFits(`${wanted}`, pub[key.slice('pub_'.length)]);
  });
};

// Small words say nothing about which item it is
const SMALL_WORDS = ['a', 'an', 'and', 'the', 'of', 'for', 'in', 'on', 'with', 'to', 'by', 'new'];
const strongWordsOf = (title, max = 8) =>
  wordsOf(title)
    .filter(word => !SMALL_WORDS.includes(word) && (word.length > 1 || /\d/.test(word)))
    .filter((word, i, all) => all.indexOf(word) === i)
    .slice(0, max);

/**
 * What "another one of these" means for a listing: the same item key when the seller's answers
 * give one (the key Price Check compares with), else the same item number in the same
 * category, else every strong word of the title in the same category.
 *
 * @param {Object} listing
 * @returns {{ key, number, category, words }|null} null when there is nothing to look for
 */
const itemOf = listing => {
  const pub = publicOf(listing);
  const words = strongWordsOf(listing?.attributes?.title);
  const item = {
    key: priceCheckKeyOf(listing) || null,
    number: exactItem.normalizeItemNumber(pub[exactItem.ITEM_NUMBER_FIELD]) || null,
    category: topCategoryOf(pub),
    words: words.join(' '),
  };
  return item.key || item.number || words.length >= 2 ? item : null;
};

const sameCategory = (wanted, listing) => !wanted || topCategoryOf(publicOf(listing)) === wanted;

/**
 * Is this listing another one of the item?
 */
const itemFits = (item, listing) => {
  if (!isPlainObject(item)) {
    return false;
  }
  const key = priceCheckKeyOf(listing);
  if (item.key && key) {
    return item.key === key;
  }
  const pub = publicOf(listing);
  if (item.number && exactItem.isExactMatch(pub[exactItem.ITEM_NUMBER_FIELD], item.number)) {
    return sameCategory(item.category, listing);
  }
  if (item.key || item.number) {
    // The item is known exactly, and this listing does not say it is the same one. A title
    // that names the number still counts ("LEGO 10375 Toothless").
    return (
      !!item.number &&
      !pub[exactItem.ITEM_NUMBER_FIELD] &&
      sameCategory(item.category, listing) &&
      hasAllWords(tokensOf(listing?.attributes?.title), item.number.toLowerCase())
    );
  }
  return (
    isText(item.words) &&
    sameCategory(item.category, listing) &&
    hasAllWords(tokensOf(listing?.attributes?.title), item.words)
  );
};

/**
 * Does a new listing fit a wish? Every word of the wish is in the listing's title, it is in
 * the wish's category, and it costs no more than the wish's top price.
 *
 * @param {Object} wish { id, title, category, maxPrice: { amount, currency }|null }
 */
const wishFits = (wish, listing) => {
  if (!isPlainObject(wish) || !isText(wish.title)) {
    return false;
  }
  const words = strongWordsOf(wish.title, 12);
  const price = listing?.attributes?.price;
  const max = wish.maxPrice;
  const priceOk =
    !isPlainObject(max) ||
    !Number.isInteger(max.amount) ||
    (Number.isInteger(price?.amount) &&
      price.currency === max.currency &&
      price.amount <= max.amount);
  return (
    words.length > 0 &&
    priceOk &&
    sameCategory(isText(wish.category) ? wish.category : null, listing) &&
    hasAllWords(tokensOf(listing?.attributes?.title), words.join(' '))
  );
};

/**
 * How many percent a price went down, when that is 5% or more. null otherwise.
 */
const priceDropOf = (beforeCents, nowCents) => {
  if (!Number.isInteger(beforeCents) || !Number.isInteger(nowCents) || beforeCents <= 0) {
    return null;
  }
  const percent = ((beforeCents - nowCents) / beforeCents) * 100;
  return nowCents < beforeCents && percent >= dropPercent() ? Math.floor(percent) : null;
};

// ================ What a member's account keeps ================ //

const ID_SHAPE = /^[a-z0-9]{6,24}$/;
const KEY_SHAPE = /^(a:[a-z0-9]{6,24}|w:[A-Za-z0-9-]{1,64}|h:[0-9a-f-]{36}|f:[0-9a-f-]{36})$/;
// Follow a seller: every "f:<seller id>" find shares this one "last email" note
const FOLLOW_MAIL_KEY = 'f';
const isFollowKey = key => `${key}`.startsWith('f:');
// The name a find's "last email" note is kept under
const mailKeyOf = key => (isFollowKey(key) ? FOLLOW_MAIL_KEY : key);
const isMailKey = key => key === FOLLOW_MAIL_KEY || KEY_SHAPE.test(key);

const cleanSaved = raw => {
  if (!isPlainObject(raw) || !ID_SHAPE.test(`${raw.id}`) || timeOf(raw.at) == null) {
    return null;
  }
  const base = {
    id: raw.id,
    label: clean(raw.label, 120),
    at: raw.at,
    paused: raw.paused === true,
  };
  if (raw.kind === KIND_SEARCH) {
    const query = cleanQuery(raw.query);
    return query ? { ...base, kind: KIND_SEARCH, query } : null;
  }
  if (raw.kind === KIND_ITEM) {
    const item = {
      key: isText(raw.key) ? clean(raw.key, 200) : null,
      number: isText(raw.number) ? clean(raw.number, 12) : null,
      category: isText(raw.category) ? clean(raw.category, 60) : null,
      words: clean(raw.words, 160),
    };
    return item.key || item.number || item.words
      ? {
          ...base,
          kind: KIND_ITEM,
          ...item,
          from: UUID.test(`${raw.from}`) ? `${raw.from}`.toLowerCase() : null,
        }
      : null;
  }
  return null;
};

const cleanMatch = raw => {
  if (
    !isPlainObject(raw) ||
    !KEY_SHAPE.test(`${raw.k}`) ||
    !UUID.test(`${raw.l}`) ||
    !REASONS.includes(raw.r) ||
    timeOf(raw.t) == null
  ) {
    return null;
  }
  return {
    k: raw.k,
    l: `${raw.l}`.toLowerCase(),
    r: raw.r,
    t: raw.t,
    ...(Number.isInteger(raw.p) && raw.p >= 0 ? { p: raw.p } : {}),
    ...(raw.m === 1 ? { m: 1 } : {}),
  };
};

/**
 * A member's alerts in one shape, whatever was saved.
 *
 * @param {Object?} privateData the member's own private data
 * @returns {{ saved: Array, matches: Array, mailed: Object, sent: Array<string> }}
 */
const alertsOf = privateData => {
  const raw = isPlainObject(privateData?.[ALERTS_KEY]) ? privateData[ALERTS_KEY] : {};
  const saved = (Array.isArray(raw.saved) ? raw.saved : [])
    .map(cleanSaved)
    .filter(Boolean)
    .slice(0, maxAlerts());
  const matches = (Array.isArray(raw.matches) ? raw.matches : [])
    .map(cleanMatch)
    .filter(Boolean)
    .slice(-maxMatches());
  const mailed = Object.keys(isPlainObject(raw.mailed) ? raw.mailed : {}).reduce(
    (all, key) =>
      isMailKey(key) && timeOf(raw.mailed[key]) != null ? { ...all, [key]: raw.mailed[key] } : all,
    {}
  );
  const sent = (Array.isArray(raw.sent) ? raw.sent : [])
    .filter(t => timeOf(t) != null)
    .slice(-emailsPerDay());
  return { saved, matches, mailed, sent };
};

const sourceKeyOf = {
  alert: id => `a:${id}`,
  wish: id => `w:${id}`,
  heart: listingId => `h:${`${listingId}`.toLowerCase()}`,
  follow: sellerId => `f:${`${sellerId}`.toLowerCase()}`,
};

/**
 * The seller a "new listing from a seller you follow" find is about, or null for any other find.
 */
const followedSellerOf = key => (isFollowKey(key) ? `${key}`.slice(2) : null);

const newId = (random = Math.random) =>
  Array.from(
    { length: 10 },
    () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(random() * 36)]
  )
    .join('')
    .slice(0, 10);

/**
 * The alerts with one more. { state } or { problem: 'limit' | 'nothing' }; an alert for the
 * same search or the same item is not made twice ({ state, id, existed: true }).
 *
 * @param {Object} state from alertsOf
 * @param {Object} alert { kind: 'search', query, label } | { kind: 'item', item, label, from }
 * @param {Object} options { now, id }
 */
const withAlert = (state, alert, { now = Date.now(), id = newId() } = {}) => {
  const at = new Date(now).toISOString();
  const made = cleanSaved(
    alert?.kind === KIND_ITEM
      ? { id, kind: KIND_ITEM, label: alert.label, ...alert.item, from: alert.from, at }
      : { id, kind: KIND_SEARCH, label: alert?.label, query: alert?.query, at }
  );
  if (!made) {
    return { problem: 'nothing' };
  }
  const same = state.saved.find(a =>
    made.kind === KIND_SEARCH
      ? a.kind === KIND_SEARCH && queryKeyOf(a.query) === queryKeyOf(made.query)
      : a.kind === KIND_ITEM &&
        a.key === made.key &&
        a.number === made.number &&
        a.category === made.category &&
        a.words === made.words
  );
  if (same) {
    return { state, id: same.id, existed: true };
  }
  if (state.saved.length >= maxAlerts()) {
    return { problem: 'limit' };
  }
  return { state: { ...state, saved: [...state.saved, made] }, id: made.id, existed: false };
};

/**
 * The alerts without one, and without what was found for it.
 */
const withoutAlert = (state, id) => {
  const key = sourceKeyOf.alert(id);
  const { [key]: dropped, ...mailed } = state.mailed;
  return {
    ...state,
    saved: state.saved.filter(a => a.id !== id),
    matches: state.matches.filter(m => m.k !== key),
    mailed,
  };
};

const withPaused = (state, id, paused) => ({
  ...state,
  saved: state.saved.map(a => (a.id === id ? { ...a, paused: paused === true } : a)),
});

// The same find, told twice (the same event read again), is one find
const sameMatch = (a, b) =>
  a.k === b.k && a.l === b.l && a.r === b.r && (a.r === REASON_NEW || a.t === b.t);

/**
 * The alerts with what was just found. Finds that are already there are left out, so reading
 * the same event twice changes nothing.
 *
 * @param {Object} state from alertsOf
 * @param {Array<Object>} found [{ k, l, r, t, p? }]
 * @returns {{ state: Object, added: number }}
 */
const withMatches = (state, found) => {
  const fresh = (found || [])
    .map(cleanMatch)
    .filter(Boolean)
    .filter((match, i, all) => all.findIndex(other => sameMatch(other, match)) === i)
    .filter(match => !state.matches.some(old => sameMatch(old, match)));
  if (fresh.length === 0) {
    return { state, added: 0 };
  }
  return {
    state: { ...state, matches: [...state.matches, ...fresh].slice(-maxMatches()) },
    added: fresh.length,
  };
};

const hasUnmailed = state => state.matches.some(m => m.m !== 1);

/**
 * Which finds may go into an email now: the first find for an alert goes out right away, then
 * one email a day for each alert, and 3 alert emails a day for the member. Everything that is
 * due goes into one email. New listings from followed sellers count as ONE alert together: at
 * most one email a day names any of them.
 *
 * @param {Object} state from alertsOf
 * @param {number} now
 * @returns {{ matches: Array<Object>, keys: Array<string> }|null} null: nothing to send now
 */
const dueFor = (state, now = Date.now()) => {
  const sentToday = state.sent.filter(t => now - timeOf(t) < DAY_MS).length;
  if (sentToday >= emailsPerDay()) {
    return null;
  }
  const waiting = state.matches.filter(m => m.m !== 1);
  const keys = waiting
    .map(m => m.k)
    .filter((key, i, all) => all.indexOf(key) === i)
    .filter(key => {
      const last = timeOf(state.mailed[mailKeyOf(key)]);
      return last == null || now - last >= DAY_MS;
    });
  return keys.length > 0 ? { matches: waiting.filter(m => keys.includes(m.k)), keys } : null;
};

/**
 * The alerts after an email went out with these finds (or after it was decided that none
 * will: emails switched off, or no email service).
 *
 * @param {Object} state from alertsOf
 * @param {Array<Object>} matches the finds that were handled
 * @param {Object} options { now, emailed: true when an email really went out }
 */
const afterEmail = (state, matches, { now = Date.now(), emailed = true } = {}) => {
  const handled = matches || [];
  const at = new Date(now).toISOString();
  const keys = handled.map(m => mailKeyOf(m.k)).filter((key, i, all) => all.indexOf(key) === i);
  // Old "last email" notes are dropped once they no longer hold anything back
  const kept = Object.keys(state.mailed).reduce(
    (all, key) =>
      now - timeOf(state.mailed[key]) < DAY_MS ? { ...all, [key]: state.mailed[key] } : all,
    {}
  );
  return {
    ...state,
    matches: state.matches.map(m => (handled.some(h => sameMatch(h, m)) ? { ...m, m: 1 } : m)),
    mailed: emailed ? keys.reduce((all, key) => ({ ...all, [key]: at }), kept) : kept,
    sent: emailed ? [...state.sent, at].slice(-emailsPerDay()) : state.sent,
  };
};

module.exports = {
  ALERTS_KEY,
  KIND_SEARCH,
  KIND_ITEM,
  REASON_NEW,
  REASON_DROP,
  REASON_OFFER,
  REASON_BACK,
  REASONS,
  maxAlerts,
  maxMatches,
  emailsPerDay,
  dropPercent,
  cleanQuery,
  queryKeyOf,
  wordsOf,
  tokensOf,
  hasAllWords,
  searchFits,
  strongWordsOf,
  itemOf,
  itemFits,
  wishFits,
  priceDropOf,
  alertsOf,
  sourceKeyOf,
  followedSellerOf,
  FOLLOW_MAIL_KEY,
  newId,
  withAlert,
  withoutAlert,
  withPaused,
  withMatches,
  hasUnmailed,
  dueFor,
  afterEmail,
};
