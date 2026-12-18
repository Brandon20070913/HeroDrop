/**
 * CapeSwap Price Check (Build 5): every place a price can come from, behind one interface.
 *
 * A PriceSource is { id, kind, read }:
 *
 *   id    its name
 *   kind  'sold'      completed CapeSwap sales (the only kind that is ever shown as a sale)
 *         'active'    CapeSwap listings for sale now
 *         'retail'    the retail price the seller gave (Retail Check)
 *         'estimate'  a worked-out number, never a sale (the collection's "CapeSwap value")
 *   read  async ({ listing, now }) => what the source knows about this listing's item, or null
 *
 * The four sources below are all CapeSwap's own. No outside source is added. A later one (a
 * price service with its own public API) would be one more object of the same shape, with its own
 * kind, so it could never be mistaken for a CapeSwap sale.
 */
const settings = require('../../../src/config/configCapeSwapBuying');
const core = require('../../../src/util/capeswapPriceCheckCore');
const {
  CAPESWAP_VALUE_RULES,
  ITEM_NUMBER_KEY,
  saleListingMatchKey,
  middlePrice,
} = require('../../../src/util/capeswapValueCore');
const {
  normalizeItemNumber,
  itemNumberVariants,
} = require('../../../src/util/capeswapExactItemCore');

const DAY_MS = 24 * 60 * 60 * 1000;
const KINDS = ['sold', 'active', 'retail', 'estimate'];
// The most live listings with the same number that are looked at
const ACTIVE_PER_PAGE = 100;

const rules = () => settings.priceCheck || {};
const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;
const publicOf = listing => listing?.attributes?.publicData || {};
const centsOf = price =>
  price && price.currency === 'USD' && Number.isInteger(price.amount) && price.amount > 0
    ? price.amount
    : null;

/**
 * CapeSwap sales: completed orders of the same item in the last 12 months.
 *
 * @param {Object} options
 * @param {Function} options.entries async () => the sold records (capeswapPriceCheck/index.js)
 */
const createSalesSource = ({ entries }) => ({
  id: 'capeswap-sales',
  kind: 'sold',
  read: async ({ listing, now = Date.now() }) => {
    const key = core.priceCheckKeyOf(listing);
    const all = key ? await entries() : null;
    if (!all) {
      return null;
    }
    const sales = core.salesOfKey(key, all, now);
    return {
      count: sales.length,
      stats: core.compareStatsOf(sales),
      lastSold: core.lastSoldOf(sales),
      suggested: core.suggestedRangeOf(sales),
    };
  },
});

/**
 * The search a shopper is sent to for "Others for sale now": the same top category and the
 * same item or set number (and the same grading company for a graded item). The search can't
 * filter on the series or the maker, so it may show a few more listings than were counted.
 *
 * @param {Object} listing
 * @returns {Object|null} the search page's own filters
 */
const activeSearchOf = listing => {
  const pub = publicOf(listing);
  const category = core.topCategoryOf(pub);
  const number = normalizeItemNumber(pub[ITEM_NUMBER_KEY]);
  if (!category || !number) {
    return null;
  }
  const graded = core.gradedPartOf(pub);
  const company = graded && graded !== core.RAW ? graded.split(':')[1] : null;
  return {
    [`pub_${rules().categoryField || 'categoryLevel1'}`]: category,
    [`pub_${ITEM_NUMBER_KEY}`]: itemNumberVariants(number).join(','),
    ...(company ? { pub_gradingCompany: company } : {}),
  };
};

/**
 * CapeSwap active listings: the same item, for sale now, in stock, without this listing.
 *
 * @param {Object} options
 * @param {Function} options.queryListings async params => listings (the Marketplace API's
 *   listing search, which only answers with live listings)
 */
const createActiveSource = ({ queryListings }) => ({
  id: 'capeswap-active',
  kind: 'active',
  read: async ({ listing }) => {
    const search = core.priceCheckKeyOf(listing) ? activeSearchOf(listing) : null;
    if (!search) {
      return null;
    }
    // The grading company is left out of the question on purpose: the key decides
    const { pub_gradingCompany, ...asked } = search; // eslint-disable-line no-unused-vars
    const found = await queryListings({
      ...asked,
      minStock: 1,
      stockMode: 'match-undefined',
      perPage: ACTIVE_PER_PAGE,
      'fields.listing': ['title', 'price', 'state', 'publicData'],
    });
    const others = (found || []).map(other => ({
      id: idOf(other?.id),
      key: core.priceCheckKeyOf(other),
      priceCents: centsOf(other?.attributes?.price),
      inStock: other?.attributes?.state === 'published',
    }));
    const stats = core.activeStatsOf({ ...listing, id: idOf(listing?.id) }, others);
    return stats ? { ...stats, search } : null;
  },
});

/**
 * Retail: the retail price and release year the seller gave on the sell form. The listing page
 * shows them with the existing Retail Check line; nothing is looked up.
 */
const createRetailSource = () => ({
  id: 'retail',
  kind: 'retail',
  read: async ({ listing }) => {
    const pub = publicOf(listing);
    const retailCents =
      Number.isInteger(pub.retailPrice) && pub.retailPrice > 0 ? pub.retailPrice : null;
    const year = /^\d{4}$/.test(`${pub.releaseYear ?? ''}`.trim())
      ? `${pub.releaseYear}`.trim()
      : null;
    return retailCents ? { retailCents, releaseYear: year } : null;
  },
});

/**
 * The collection estimator ("CapeSwap value"): the middle price of 3 or more completed sales of
 * the same item in similar condition in the last 90 days, by the collection's own rule
 * (capeswapValueCore.js). It is an estimate, so Price Check never shows it as a sale.
 *
 * @param {Object} options
 * @param {Function} options.entries async () => the sold records, each with its valueKey
 */
const createEstimateSource = ({ entries }) => ({
  id: 'capeswap-collection-value',
  kind: 'estimate',
  read: async ({ listing, now = Date.now() }) => {
    const key = saleListingMatchKey(listing);
    const all = key ? await entries() : null;
    if (!all) {
      return null;
    }
    const end = new Date(now).getTime();
    const start = end - CAPESWAP_VALUE_RULES.windowDays * DAY_MS;
    const amounts = all
      .filter(e => e && !e.remove && !e.paidOnly && e.valueKey === key)
      .filter(e => Date.parse(e.soldAt) >= start && Date.parse(e.soldAt) <= end)
      .map(e => e.priceCents);
    return amounts.length >= CAPESWAP_VALUE_RULES.minSales
      ? {
          amount: middlePrice(amounts),
          sales: amounts.length,
          days: CAPESWAP_VALUE_RULES.windowDays,
        }
      : null;
  },
});

/**
 * The four sources.
 *
 * @param {Object} options { entries, queryListings }
 * @returns {Array<Object>} PriceSource objects
 */
const createPriceSources = ({ entries, queryListings }) => [
  createSalesSource({ entries }),
  createActiveSource({ queryListings }),
  createRetailSource(),
  createEstimateSource({ entries }),
];

/**
 * Asks the sources of the wanted kinds. A source that fails answers null; the others still
 * answer.
 *
 * @param {Array<Object>} sources
 * @param {Object} about { listing, now }
 * @param {Array<string>?} kinds which kinds to ask; all of them by default
 * @returns {Promise<Object>} { sold, active, retail, estimate }, each the source's answer or null
 */
const readPriceSources = async (sources, about, kinds = KINDS) => {
  const wanted = (sources || []).filter(s => s && KINDS.includes(s.kind) && kinds.includes(s.kind));
  const answers = await Promise.all(
    wanted.map(source =>
      Promise.resolve()
        .then(() => source.read(about))
        .catch(() => null)
    )
  );
  return wanted.reduce((all, source, i) => ({ ...all, [source.kind]: answers[i] || null }), {});
};

module.exports = {
  KINDS,
  activeSearchOf,
  createSalesSource,
  createActiveSource,
  createRetailSource,
  createEstimateSource,
  createPriceSources,
  readPriceSources,
};
