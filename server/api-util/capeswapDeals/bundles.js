/**
 * CapeSwap Bundle and save (22 features, 7): the server's checks on a bundle, and the stock
 * of its other items.
 *
 * A bundle is ONE order: the listing the order is for, plus other listings of the same
 * seller. The browser only says which listings (orderData.bundleListingIds). Everything else
 * is read by the server: that each listing is this seller's, is for sale, is in stock and
 * ships, what each costs, and the seller's own bundle settings.
 *
 * Sharetribe keeps the stock of the order's own listing by itself. The other items' stock is
 * kept here: taken when the order really starts (never for a price preview), and given back
 * by the order watcher when the payment runs out or the order is cancelled.
 */
const configFeatures22 = require('../../../src/config/configFeatures22');
const core = require('../../../src/util/capeswapDealsCore');
const { isUuid } = require('./creatorStore');
const {
  REASON_INVALID,
  REASON_NOT_OFFERED,
  REASON_UNAVAILABLE,
  createBundleError,
} = require('./errors');

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const log = entry => {
  console.log(`[capeswap-bundles] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * The other listings a browser asked to have in the order. [] when it asked for none.
 * Throws when the list makes no sense.
 *
 * @param {Object?} orderData what the browser sent
 * @param {string} mainListingId the listing the order is for
 * @param {Object?} settings defaults to src/config/configFeatures22.js
 * @returns {Array<string>} listing IDs
 */
const requestedBundleIds = (orderData, mainListingId, settings = configFeatures22) => {
  const ids = orderData ? orderData.bundleListingIds : null;
  if (ids == null || (Array.isArray(ids) && ids.length === 0)) {
    return [];
  }
  const isList = Array.isArray(ids) && ids.every(isUuid);
  const unique = isList ? [...new Set(ids.map(id => id.toLowerCase()))] : [];
  const fits = unique.length === (ids || []).length && unique.length + 1 <= settings.bundleMaxItems;
  if (!isList || !fits || unique.includes(`${mainListingId}`.toLowerCase())) {
    throw createBundleError(REASON_INVALID);
  }
  return unique;
};

const stockOfListing = (listing, included) => {
  const stockId = idOf(listing?.relationships?.currentStock?.data?.id);
  const stock = (included || []).find(i => i?.type === 'stock' && idOf(i.id) === stockId);
  return stock?.attributes?.quantity;
};

/**
 * Can this listing be one of a bundle's items? It must be the same seller's, published,
 * priced in the order's currency, a plain "item" listing that ships, and in stock.
 */
const isBundleItem = (listing, { sellerId, currency, stock }) => {
  const { state, deleted, price, publicData } = listing?.attributes || {};
  const fee = publicData?.shippingPriceInSubunitsOneItem;
  return (
    !deleted &&
    state === 'published' &&
    idOf(listing?.relationships?.author?.data?.id) === sellerId &&
    Number.isInteger(price?.amount) &&
    price.amount > 0 &&
    price.currency === currency &&
    publicData?.unitType === 'item' &&
    publicData?.shippingEnabled === true &&
    Number.isInteger(fee) &&
    fee >= 0 &&
    Number.isInteger(stock) &&
    stock >= 1
  );
};

/**
 * The bundle of an order, checked: { listings, percent, extraShippingCents, stock }, or null
 * when the order is for one listing only. Throws an answer for the buyer when the bundle
 * can't be bought as asked.
 *
 * @param {Object} params
 * @param {Object} params.sdk the buyer's own SDK (Marketplace API)
 * @param {Object} params.listing the listing the order is for
 * @param {Object|null} params.author its seller, with the public profile
 * @param {Object?} params.orderData what the browser sent
 * @param {boolean} params.hasWatcher the order watcher can give stock back (Integration keys)
 * @param {Object?} params.settings defaults to src/config/configFeatures22.js
 * @returns {Promise<Object|null>}
 */
const resolveBundle = async params => {
  const { sdk, listing, author, orderData, hasWatcher, settings = configFeatures22 } = params;
  const mainId = idOf(listing?.id);
  const ids = requestedBundleIds(orderData, mainId, settings);
  if (ids.length === 0) {
    return null;
  }
  const sellerId = idOf(author?.id);
  const bundle = core.readBundle(author?.attributes?.profile?.publicData, settings);
  const main = listing?.attributes || {};
  const isShippedSingle =
    orderData?.deliveryMethod === 'shipping' &&
    Number(orderData?.stockReservationQuantity) === 1 &&
    main.publicData?.unitType === 'item' &&
    main.publicData?.shippingEnabled === true;
  if (!bundle || !sellerId || !hasWatcher || !isShippedSingle) {
    throw createBundleError(REASON_NOT_OFFERED);
  }

  const response = await sdk.listings.query({
    ids,
    include: ['author', 'currentStock'],
    perPage: 100,
  });
  const found = response?.data?.data || [];
  const included = response?.data?.included || [];
  const stock = {};
  const listings = ids.map(id => {
    const item = found.find(l => `${idOf(l.id)}`.toLowerCase() === id);
    const itemStock = item ? stockOfListing(item, included) : null;
    const ok =
      item && isBundleItem(item, { sellerId, currency: main.price?.currency, stock: itemStock });
    if (!ok) {
      throw createBundleError(REASON_UNAVAILABLE);
    }
    stock[idOf(item.id)] = itemStock;
    return item;
  });
  return {
    listings,
    percent: bundle.percent,
    extraShippingCents: bundle.extraShippingCents,
    stock,
  };
};

/**
 * Give one item back to each listing's stock. A listing that can't be changed is logged and
 * skipped, so the others still get theirs.
 *
 * @param {Object} client the Integration API client
 * @param {Array<string>} listingIds
 * @returns {Promise<number>} how many were given back
 */
const restoreExtraStock = async (client, listingIds) => {
  let restored = 0;
  for (const listingId of listingIds || []) {
    try {
      await client.post('stock_adjustments/create', { listingId, quantity: 1 });
      restored += 1;
    } catch (e) {
      log({ event: 'restore-failed', listing: listingId, status: e?.status || null });
    }
  }
  return restored;
};

/**
 * Take one item out of the stock of each of the bundle's other listings, just before the
 * order starts. Each listing is changed only if its stock is still what the server just read
 * (compare and set), so two buyers can never both get the last one. If any listing can't be
 * taken, the ones already taken are given back and the buyer gets an answer.
 *
 * @param {Object|null} client the Integration API client
 * @param {Object} bundle from resolveBundle
 * @returns {Promise<Array<string>>} the listing IDs whose stock was taken
 */
const reserveExtraStock = async (client, bundle) => {
  if (!client) {
    throw createBundleError(REASON_NOT_OFFERED);
  }
  const taken = [];
  for (const listing of bundle.listings) {
    const listingId = idOf(listing.id);
    const oldTotal = bundle.stock[listingId];
    try {
      await client.post('stock/compare_and_set', {
        listingId,
        oldTotal,
        newTotal: oldTotal - 1,
      });
      taken.push(listingId);
    } catch (e) {
      log({ event: 'reserve-failed', listing: listingId, status: e?.status || null });
      await restoreExtraStock(client, taken);
      throw createBundleError(REASON_UNAVAILABLE);
    }
  }
  return taken;
};

module.exports = {
  REASON_NOT_OFFERED,
  createBundleError,
  requestedBundleIds,
  isBundleItem,
  resolveBundle,
  reserveExtraStock,
  restoreExtraStock,
};
