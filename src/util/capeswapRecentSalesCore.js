/**
 * CapeSwap trust rebuild (1-7): recent sale prices.
 *
 * - "What is this item?": the boxes a category asks on the sell form (configCapeSwapTrust.js,
 *   recentSales.itemDetails), and what is saved from them.
 * - The same item: the same top category and the same maker, line, item or set number and
 *   edition (identityKey in capeswapValueCore.js, shared with "CapeSwap value").
 * - A sale: an order that completed and was never cancelled or refunded (isSuccessfulSale), in
 *   the last 90 days, at the item's own price (no shipping, fees or discounts).
 * - The table needs 3 or more sales of the same item; "usually sells for" needs 3 or more in the
 *   listing's own condition (a graded item: the same score band).
 *
 * Nothing about who sold or bought shows: only the day, the condition, the box and the price.
 *
 * This file is read by the website and by the server. It is a plain CommonJS file, like
 * capeswapValueCore.js, so the server can read it without a build step.
 */
const settings = require('../config/configCapeSwapTrust');
const { isSuccessfulSale } = require('./capeswapSellerStatsCore');
const { gradeBandOf, isProfessionallyGraded } = require('./capeswapGradesCore');
const { MAKER_KEY, hasMaker, makerOf } = require('./capeswapSearchFieldsCore');
const {
  IDENTITY_KEYS,
  SALE_IDENTITY_KEY,
  ITEM_NUMBER_KEY,
  identityOf,
  identityKey,
  saleConditionKeyOf,
  completedAtOf,
  itemPriceOf,
  toDay,
} = require('./capeswapValueCore');

const DAY_MS = 24 * 60 * 60 * 1000;

const rules = () => settings.recentSales || {};
const windowDays = () => rules().windowDays || 90;
const minSales = () => rules().minSales || 3;

/**
 * True while the "recentSales" switch is on.
 */
const isRecentSalesOn = () => settings.switches?.recentSales === true;

const isText = v => typeof v === 'string' && v.trim() !== '';
const clean = (v, max) =>
  typeof v === 'string' || typeof v === 'number'
    ? `${v}`
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

// ================ What is this item? ================ //

/**
 * The boxes a top category asks, or null for a category that asks none.
 *
 * @param {string?} categoryId the top category (Console's category ID)
 * @returns {{ labels: string, ask: Array<string>, required: Array<string>, brand?: string }|null}
 */
const itemDetailsFor = categoryId => {
  const found = isText(categoryId) ? (rules().itemDetails || {})[categoryId] : null;
  if (!found || !Array.isArray(found.ask) || found.ask.length === 0) {
    return null;
  }
  const ask = found.ask.filter(k => IDENTITY_KEYS.includes(k));
  return {
    labels: found.labels || 'figures',
    ask,
    required: (found.required || []).filter(k => ask.includes(k)),
    ...(isText(found.brand) ? { brand: found.brand.trim() } : {}),
  };
};

// The form's own names for the boxes. The number is the Console field, so it keeps its name.
const FORM_NAMES = {
  brand: 'itemBrand',
  line: 'itemLine',
  itemNumber: `pub_${ITEM_NUMBER_KEY}`,
  edition: 'itemEdition',
};

/**
 * The form's starting values for the boxes, from what the listing saved.
 *
 * @param {Object?} publicData
 * @returns {Object}
 */
const itemDetailsInitialValues = publicData => {
  const saved = (publicData || {})[SALE_IDENTITY_KEY] || {};
  return ['brand', 'line', 'edition'].reduce(
    (acc, key) => (isText(saved[key]) ? { ...acc, [FORM_NAMES[key]]: saved[key] } : acc),
    {}
  );
};

/**
 * What the sell form saves in the listing's public data for the boxes: the answers as
 * { itemIdentity: { brand, line, edition }, itemNumber }, a fixed maker (LEGO) without asking.
 * With them goes "maker", the maker filter's own word for the brand (RR-12).
 * A category that asks nothing clears the answers. Nothing while the switch is off.
 *
 * @param {Object} values the form's values
 * @param {string?} categoryId the chosen top category
 * @returns {Object} public data to save
 */
const itemDetailsUpdate = (values, categoryId) => {
  if (!isRecentSalesOn()) {
    return {};
  }
  const details = itemDetailsFor(categoryId);
  if (!details) {
    return { [SALE_IDENTITY_KEY]: null, [MAKER_KEY]: null };
  }
  const max = rules().maxLength || 80;
  const numberMax = rules().itemNumberMaxLength || 30;
  const v = values || {};
  const identity = ['brand', 'line', 'edition'].reduce((acc, key) => {
    const value =
      key === 'brand' && details.brand
        ? details.brand
        : details.ask.includes(key)
        ? clean(v[FORM_NAMES[key]], max)
        : '';
    return value ? { ...acc, [key]: value } : acc;
  }, {});
  const numberMaybe = details.ask.includes('itemNumber')
    ? { [ITEM_NUMBER_KEY]: clean(v[FORM_NAMES.itemNumber], numberMax) || null }
    : {};
  return {
    [SALE_IDENTITY_KEY]: identity,
    [MAKER_KEY]: makerOf(identity.brand, categoryId),
    ...numberMaybe,
  };
};

/**
 * Snap and list's reading of the item, for the boxes that are still empty: { values, notes }
 * as the AI fill uses them (notes: form name => { value, confidence }). Only what the AI was
 * fairly sure of, and the maker only when the photos clearly show it (RR-12).
 *
 * @param {Object?} identified the suggestion's "identified" ({ key: { value, confidence } })
 * @param {Object} currentValues
 * @param {string?} categoryId
 * @returns {{ values: Object, notes: Object }}
 */
const itemDetailsFromAi = (identified, currentValues, categoryId) => {
  const details = isRecentSalesOn() ? itemDetailsFor(categoryId) : null;
  const values = {};
  const notes = {};
  if (!details || !identified) {
    return { values, notes };
  }
  details.ask
    .filter(key => !(key === 'brand' && details.brand))
    .forEach(key => {
      const guess = identified[key];
      const name = FORM_NAMES[key];
      const value = clean(guess?.value, rules().maxLength || 80);
      const sure =
        guess?.confidence === 'high' ||
        (guess?.confidence === 'medium' && !(key === 'brand' && hasMaker(categoryId)));
      if (sure && value && !isText(`${currentValues?.[name] ?? ''}`)) {
        values[name] = value;
        notes[name] = { value, confidence: guess.confidence };
      }
    });
  return { values, notes };
};

// ================ Sales ================ //

const topCategoryOf = publicData => {
  const id = (publicData || {})[rules().categoryField || 'categoryLevel1'];
  return isText(id) ? id : null;
};

/**
 * The key two listings of the same item share: the top category and what the item is. Null
 * when the listing can't be matched: its category asks nothing, the seller never answered
 * "What is this item?" (a guess by Snap and list alone is not enough here), or there is no
 * maker or number.
 *
 * @param {Object} listing with attributes.publicData
 * @returns {string|null}
 */
const itemKeyOf = listing => {
  const publicData = listing?.attributes?.publicData || {};
  const category = topCategoryOf(publicData);
  const answered = publicData[SALE_IDENTITY_KEY];
  if (!itemDetailsFor(category) || !answered || typeof answered !== 'object') {
    return null;
  }
  const identity = identityKey(identityOf(listing));
  return identity ? `${category}#${identity}` : null;
};

// What a sale shows: facts about the item only
const FACT_KEYS = ['condition', 'box', 'gradingCompany', 'gradeScore', 'grade'];
const factsOf = publicData =>
  FACT_KEYS.reduce((acc, key) => {
    const v = (publicData || {})[key];
    return isText(v) || typeof v === 'number' ? { ...acc, [key]: `${v}`.slice(0, 40) } : acc;
  }, {});

/**
 * One completed sale, or null for an order that is not a successful sale, has no price in US
 * dollars, or sold an item that can't be matched.
 *
 * @param {Object} tx the order, with its steps and price lines
 * @param {Object} listing the listing it sold
 * @returns {{ item, condition, completedAt, amount, facts }|null}
 */
const recentSaleOf = (tx, listing) => {
  if (!isSuccessfulSale(tx)) {
    return null;
  }
  const item = itemKeyOf(listing);
  const completedAt = completedAtOf(tx);
  const amount = itemPriceOf(tx);
  if (!item || !completedAt || !Number.isInteger(amount) || amount <= 0) {
    return null;
  }
  const publicData = listing?.attributes?.publicData || {};
  return {
    item,
    condition: saleConditionKeyOf(publicData),
    completedAt,
    amount,
    facts: factsOf(publicData),
  };
};

/**
 * "Usually sells for": the lowest to the highest price, without the single lowest and highest
 * once there are enough sales (recentSales.rangeTrimFrom).
 *
 * @param {Array<number>} amounts
 * @returns {{ low: number, high: number }|null}
 */
const priceRange = amounts => {
  const sorted = (amounts || []).filter(a => Number.isInteger(a)).sort((a, b) => a - b);
  if (sorted.length === 0) {
    return null;
  }
  const trimFrom = rules().rangeTrimFrom;
  const kept =
    Number.isInteger(trimFrom) && trimFrom >= 3 && sorted.length >= trimFrom
      ? sorted.slice(1, -1)
      : sorted;
  return { low: kept[0], high: kept[kept.length - 1] };
};

// The listing's own condition, as the range describes it: a grade, or a graded score band
const rangeConditionOf = publicData => {
  const pub = publicData || {};
  if (isProfessionallyGraded(pub)) {
    const band = gradeBandOf(pub);
    return band ? { condition: 'graded', band } : null;
  }
  return isText(pub.condition) ? { condition: pub.condition } : null;
};

/**
 * Recent sales of a listing's item.
 *
 * @param {Object} listing the listing being looked at
 * @param {Array<Object>} sales from recentSaleOf
 * @param {Date?} now
 * @returns {{ count: number, sales: Array<Object>, range: Object|null, days: number }}
 *   sales: newest first, { soldOn: 'YYYY-MM-DD', amount, facts }, only with enough sales;
 *   range: { low, high, count, condition, band? } only with enough sales in the same condition
 */
const recentSalesFor = (listing, sales, now = new Date()) => {
  const days = windowDays();
  const none = { count: 0, sales: [], range: null, days };
  const key = itemKeyOf(listing);
  if (!key) {
    return none;
  }
  const end = new Date(now).getTime();
  const start = end - days * DAY_MS;
  const matching = (sales || [])
    .filter(s => {
      const at = Date.parse(s?.completedAt);
      return s?.item === key && Number.isInteger(s.amount) && at >= start && at <= end;
    })
    .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
  if (matching.length < minSales()) {
    return none;
  }
  const publicData = listing?.attributes?.publicData || {};
  const own = saleConditionKeyOf(publicData);
  const same = own ? matching.filter(s => s.condition === own) : [];
  const described = rangeConditionOf(publicData);
  const found = same.length >= minSales() && described ? priceRange(same.map(s => s.amount)) : null;
  return {
    count: matching.length,
    sales: matching.slice(0, rules().tableRows || 10).map(s => ({
      soldOn: toDay(s.completedAt),
      amount: s.amount,
      facts: s.facts || {},
    })),
    range: found ? { ...found, count: same.length, ...described } : null,
    days,
  };
};

/**
 * What the listing page says the sales were matched on: the seller's own answers.
 *
 * @param {Object?} publicData
 * @returns {Array<string>} e.g. ['Marvel', 'Amazing Spider-Man (1963)', '#300']
 */
const matchedOnOf = publicData => {
  const pub = publicData || {};
  const saved = pub[SALE_IDENTITY_KEY] || {};
  const number = clean(pub[ITEM_NUMBER_KEY], rules().itemNumberMaxLength || 30);
  return [
    clean(saved.brand, 80),
    clean(saved.line, 80),
    number ? `#${number.replace(/^#/, '')}` : '',
    clean(saved.edition, 80),
  ].filter(Boolean);
};

module.exports = {
  FORM_NAMES,
  isRecentSalesOn,
  itemDetailsFor,
  itemDetailsInitialValues,
  itemDetailsUpdate,
  itemDetailsFromAi,
  itemKeyOf,
  recentSaleOf,
  priceRange,
  recentSalesFor,
  matchedOnOf,
};
