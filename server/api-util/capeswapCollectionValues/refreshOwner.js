/**
 * CapeSwap: bring one owner's collection values up to date, with the Integration API.
 *
 * 1. Read the owner (users/show): "Show values", "Keep all items updated" and the weekly
 *    snapshots, all from their own data.
 * 2. Read their collection items (listings/query with authorId), also removed ones: the chip
 *    keeps the price changes of items that left the collection.
 * 3. An item sold through CapeSwap ("Sell this", and the order completed) leaves the collection:
 *    it is marked sold and closed, and stops counting.
 * 4. Each item's CapeSwap value is looked up and saved as a suggestion. The item's value only
 *    changes when the owner asked to keep it updated. The owner's estimate is never changed.
 * 5. This week's snapshot (total and price-change part) is saved in the owner's private data,
 *    with missed weeks filled in.
 *
 * Every write is to that one owner's own data. Only keys that changed are written.
 */
const core = require('../../../src/util/capeswapValueCore');
const { isSuccessfulSale } = require('../../../src/util/capeswapSellerStatsCore');
const { lookupLicensedValue } = require('./licensedPriceGuide');
const { idOf } = require('./salesIndex');

const {
  COLLECTION_LISTING_TYPE,
  ITEM_PUBLIC_KEYS,
  ITEM_PRIVATE_KEYS,
  ITEM_STATE_SOLD,
  OWNER_KEYS,
} = core;

const PER_PAGE = 100;
// A safety stop: 20 pages of 100 listings
const MAX_PAGES = 20;

const isCollectionItem = listing =>
  listing?.attributes?.publicData?.listingType === COLLECTION_LISTING_TYPE;

/**
 * All the owner's collection items, also closed (removed or sold) ones.
 */
const fetchOwnerItems = async (client, userId) => {
  const items = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('listings/query', {
      authorId: userId,
      states: 'published,closed',
      perPage: PER_PAGE,
      page,
    });
    (res?.data || []).filter(isCollectionItem).forEach(item => items.push(item));
    const totalPages = res?.meta?.totalPages || 1;
    if (page >= Math.min(totalPages, res?.meta?.paginationLimit || totalPages)) {
      break;
    }
  }
  return items;
};

// Did the sale listing that "Sell this" made sell (an order completed and was not refunded)?
const saleCompleted = async (client, saleListingId) => {
  const res = await client.get('transactions/query', { listingId: saleListingId, perPage: 100 });
  return (res?.data || []).some(isSuccessfulSale);
};

// The item with a change applied, so the snapshot sees the new values
const withChange = (item, change) => ({
  ...item,
  attributes: {
    ...item.attributes,
    ...(change.state ? { state: change.state } : {}),
    publicData: { ...(item.attributes.publicData || {}), ...(change.publicData || {}) },
    privateData: { ...(item.attributes.privateData || {}), ...(change.privateData || {}) },
  },
});

const hasKeys = obj => !!obj && Object.keys(obj).length > 0;

/**
 * @param {Object} client from createIntegrationClient
 * @param {string} userId the owner
 * @param {Object} options
 * @param {Function} options.getSales () => Promise<Array>, the completed sales (salesIndex)
 * @param {Function?} options.now () => Date
 * @returns {Promise<Object>} counts only: { items, updated, sold, snapshot }
 */
const refreshOwner = async (client, userId, options = {}) => {
  const { getSales, now = () => new Date() } = options;
  const when = now();
  const userRes = await client.get('users/show', { id: userId });
  const user = userRes?.data;
  const { banned, deleted, profile } = user?.attributes || {};
  if (!user || banned || deleted) {
    return { items: 0, updated: 0, sold: 0, snapshot: false, skipped: true };
  }
  const publicData = profile?.publicData || {};
  const privateData = profile?.privateData || {};
  const showValues = publicData[OWNER_KEYS.showValues] === true;
  const keepAllUpdated = privateData[OWNER_KEYS.keepAllUpdated] === true;
  const history = privateData[OWNER_KEYS.history];

  const items = await fetchOwnerItems(client, userId);
  if (items.length === 0 && !Array.isArray(history)) {
    return { items: 0, updated: 0, sold: 0, snapshot: false };
  }

  const sales = items.some(core.isActiveItem) && getSales ? await getSales() : [];
  let updated = 0;
  let sold = 0;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (!core.isActiveItem(item)) {
      continue;
    }
    const id = idOf(item.id);

    // Sold through CapeSwap: leaves the collection
    const saleListingId = item.attributes?.publicData?.[ITEM_PUBLIC_KEYS.saleListingId];
    if (saleListingId && (await saleCompleted(client, saleListingId))) {
      const change = {
        publicData: {
          [ITEM_PUBLIC_KEYS.state]: ITEM_STATE_SOLD,
          [ITEM_PUBLIC_KEYS.shownValue]: null,
          [ITEM_PUBLIC_KEYS.shownValueSource]: null,
        },
        privateData: { [ITEM_PRIVATE_KEYS.soldAt]: core.toDay(when) },
      };
      await client.post('listings/update', { id, ...change });
      await client.post('listings/close', { id });
      items[i] = withChange(item, { ...change, state: 'closed' });
      sold += 1;
      continue;
    }

    // A licensed price guide would be asked here; today it never answers
    await lookupLicensedValue(item);

    const capeswapValue = core.capeswapValueFor(item, sales, when);
    const change = core.itemRefreshParams(item, {
      capeswapValue,
      keepAllUpdated,
      showValues,
      now: when,
    });
    if (change) {
      await client.post('listings/update', {
        id,
        privateData: change.privateData,
        ...(hasKeys(change.publicData) ? { publicData: change.publicData } : {}),
      });
      items[i] = withChange(item, change);
      updated += 1;
    }
  }

  // This week's snapshot
  const next = core.historyWithSnapshot(history, core.snapshotOf(items, when), when);
  if (next) {
    await client.post('users/update_profile', {
      id: userId,
      privateData: { [OWNER_KEYS.history]: next },
    });
  }
  return { items: items.filter(core.isActiveItem).length, updated, sold, snapshot: !!next };
};

/**
 * The owners who have a collection: authors of published collection items.
 *
 * @returns {Promise<Array<string>>} user IDs
 */
const fetchCollectionOwners = async client => {
  const owners = new Set();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('listings/query', {
      pub_listingType: COLLECTION_LISTING_TYPE,
      states: 'published',
      include: 'author',
      perPage: PER_PAGE,
      page,
    });
    (res?.data || []).filter(isCollectionItem).forEach(listing => {
      const author = idOf(listing?.relationships?.author?.data?.id);
      if (author) {
        owners.add(author);
      }
    });
    const totalPages = res?.meta?.totalPages || 1;
    if (page >= Math.min(totalPages, res?.meta?.paginationLimit || totalPages)) {
      break;
    }
  }
  return [...owners];
};

module.exports = { refreshOwner, fetchOwnerItems, fetchCollectionOwners, isCollectionItem };
