/**
 * CapeSwap one-tap feature 20: Sold out? Closest matches. No AI.
 *
 * For a sold or closed listing, the closest live listings, in this order:
 *   1. the same item number (when the marketplace has the item number field)
 *   2. the same line or character, in the same universe and category: a line or character
 *      field when Console has one, otherwise the main words of the title
 *   3. a similar price (within 30%) in the same category
 * Only listings that are for sale and in stock; never a collection item, never the listing
 * itself.
 */
const exactItem = require('../../../src/util/capeswapExactItemCore');

const COLLECTION_LISTING_TYPE = 'capeswap-collection';
const MAX_MATCHES = 6;
const PER_QUERY = 12;
const PRICE_RANGE = 0.3;

// Words that say nothing about which item it is
const PLAIN_WORDS = new Set(
  [
    'a an and the of with in on for to from by new used sealed mint loose boxed box complete',
    'misb mib nib nrfb moc mosc rare vintage lot set figure figures statue comic comics card',
    'cards edition exclusive limited graded cgc cbcs pgx psa bgs sgc near fine very good',
    'excellent condition scale inch inches series wave version ver collectible collectibles',
  ]
    .join(' ')
    .split(' ')
);

/**
 * The words of a title that name the item: "Hot Toys Iron Man Mark 85 1/6 Scale" -> "hot toys
 * iron man mark". At most 5 words, no numbers.
 */
const titleWords = title =>
  `${title || ''}`
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 1 && !/\d/.test(w) && !PLAIN_WORDS.has(w))
    .slice(0, 5)
    .join(' ');

const categoryParams = publicData =>
  [1, 2, 3].reduce((all, level) => {
    const value = publicData[`categoryLevel${level}`];
    return value ? { ...all, [`pub_categoryLevel${level}`]: value } : all;
  }, {});

const lineField = setup =>
  (setup.fields || []).find(
    f => ['line', 'character'].includes(f.key) && ['enum', 'multi-enum'].includes(f.schemaType)
  );

const listingTypesFor = setup =>
  (setup.listingTypes || []).map(t => t.id).filter(id => id && id !== COLLECTION_LISTING_TYPE);

/**
 * Is the listing sold out or closed?
 */
const isSoldOrClosed = listing => {
  const stock = listing?.currentStock?.attributes?.quantity;
  return listing?.attributes?.state === 'closed' || stock === 0;
};

const findListings = async (sdk, params) => {
  try {
    const response = await sdk.listings.query({
      ...params,
      minStock: 1,
      perPage: PER_QUERY,
      'fields.listing': ['title', 'state', 'publicData.listingType'],
    });
    return response?.data?.data || [];
  } catch (e) {
    // A filter the marketplace can't search on yet: this step finds nothing
    return [];
  }
};

/**
 * The closest live listings to a sold or closed one.
 *
 * @param {Object} params
 * @param {Object} params.sdk a Marketplace API SDK (a visitor's is fine)
 * @param {Object} params.listing the sold or closed listing, with its currentStock
 * @param {Object} params.setup the marketplace setup (listing fields and types)
 * @returns {Promise<Array<{ id: string, why: 'itemNumber'|'line'|'price' }>>}
 */
const closestMatches = async ({ sdk, listing, setup }) => {
  const { title, publicData = {}, price } = listing.attributes || {};
  if (publicData.listingType === COLLECTION_LISTING_TYPE) {
    return [];
  }
  const ownId = listing.id.uuid;
  const types = listingTypesFor(setup);
  const base = types.length > 0 ? { pub_listingType: types.join(',') } : {};
  const category = categoryParams(publicData);
  const steps = [];

  // 1. The same item number
  const variants = exactItem.itemNumberVariants(publicData[exactItem.ITEM_NUMBER_FIELD]);
  if (variants.length > 0 && exactItem.hasItemNumberField(setup.fields)) {
    steps.push({
      why: 'itemNumber',
      params: { ...base, [`pub_${exactItem.ITEM_NUMBER_FIELD}`]: variants.join(',') },
    });
  }

  // 2. The same line or character, universe and category
  const sameKind = {
    ...base,
    ...category,
    ...(publicData.universe ? { pub_universe: publicData.universe } : {}),
  };
  const line = lineField(setup);
  const lineValue = line ? publicData[line.key] : null;
  const words = titleWords(title);
  if (lineValue && typeof lineValue === 'string') {
    steps.push({ why: 'line', params: { ...sameKind, [`pub_${line.key}`]: lineValue } });
  } else if (words) {
    steps.push({ why: 'line', params: { ...sameKind, keywords: words } });
  }

  // 3. A similar price in the same category
  if (price && price.amount > 0 && Object.keys(category).length > 0) {
    const low = Math.floor(price.amount * (1 - PRICE_RANGE));
    const high = Math.ceil(price.amount * (1 + PRICE_RANGE)) + 1;
    steps.push({ why: 'price', params: { ...base, ...category, price: `${low},${high}` } });
  }

  const found = [];
  const seen = new Set([ownId]);
  for (const step of steps) {
    if (found.length >= MAX_MATCHES) {
      break;
    }
    // One step after another: each step only fills what the one before left
    // eslint-disable-next-line no-await-in-loop
    const listings = await findListings(sdk, step.params);
    listings.forEach(l => {
      const id = l?.id?.uuid;
      const type = l?.attributes?.publicData?.listingType;
      if (id && !seen.has(id) && type !== COLLECTION_LISTING_TYPE && found.length < MAX_MATCHES) {
        seen.add(id);
        found.push({ id, why: step.why });
      }
    });
  }
  return found;
};

module.exports = { closestMatches, isSoldOrClosed, titleWords, MAX_MATCHES, PRICE_RANGE };
