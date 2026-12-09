/**
 * CapeSwap: count one seller's numbers again from Sharetribe and save them in their metadata.
 *
 * 1. Read the seller (users/show). Banned or deleted sellers are left alone.
 * 2. Read every order they sold (transactions/query with providerId), with the reviews and the
 *    buyer on them, and the addresses their own purchases were sent to (customerId), so an
 *    order sent to the seller's own address doesn't count toward the Trusted Seller badge.
 * 3. Work out the numbers with the shared rules in src/util/capeswapSellerStatsCore.js.
 * 4. Write only the metadata keys that changed (users/update_profile). Sharetribe merges
 *    metadata key by key, so the owner's own keys (premium, gold, ...) are never touched.
 */
const {
  sellerStatsFromOrders,
  metadataUpdate,
  addressKeyOf,
} = require('../../../src/util/capeswapSellerStatsCore');

const PER_PAGE = 100;
// A safety stop: 100 pages of 100 orders
const MAX_PAGES = 100;

// Sharetribe's JSON gives IDs as text; the SDK gives { uuid }
const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

/**
 * Every order the seller sold, and the reviews on those orders.
 *
 * @param {Object} client from createIntegrationClient
 * @param {string} sellerId
 * @returns {Promise<{ txs: Array<Object>, reviews: Array<Object> }>}
 */
const fetchSellerOrders = async (client, sellerId) => {
  const txs = [];
  const reviews = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('transactions/query', {
      providerId: sellerId,
      include: 'reviews,customer',
      perPage: PER_PAGE,
      page,
    });
    (res?.data || []).forEach(tx => txs.push(tx));
    (res?.included || []).filter(r => r?.type === 'review').forEach(r => reviews.push(r));
    const totalPages = res?.meta?.totalPages || 1;
    const lastPage = res?.meta?.paginationLimit
      ? Math.min(totalPages, res.meta.paginationLimit)
      : totalPages;
    if (page >= lastPage) {
      break;
    }
  }
  return { txs, reviews };
};

/**
 * The addresses the seller had their own purchases sent to, as comparable keys.
 *
 * @param {Object} client from createIntegrationClient
 * @param {string} sellerId
 * @returns {Promise<Array<string>>}
 */
const fetchOwnAddressKeys = async (client, sellerId) => {
  const keys = new Set();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('transactions/query', {
      customerId: sellerId,
      perPage: PER_PAGE,
      page,
    });
    (res?.data || []).forEach(tx => {
      const key = addressKeyOf(tx?.attributes?.protectedData?.shippingDetails?.address);
      if (key) {
        keys.add(key);
      }
    });
    const totalPages = res?.meta?.totalPages || 1;
    const lastPage = res?.meta?.paginationLimit
      ? Math.min(totalPages, res.meta.paginationLimit)
      : totalPages;
    if (page >= lastPage) {
      break;
    }
  }
  return [...keys];
};

/**
 * @param {Object} client from createIntegrationClient
 * @param {string} sellerId the user ID
 * @param {Object?} options
 * @param {Function?} options.now () => Date, for tests
 * @returns {Promise<Object>} what happened: { sellerId, skipped?, changed: [keys], stats }
 */
const recountSeller = async (client, sellerId, options = {}) => {
  const { now = () => new Date() } = options;
  const userRes = await client.get('users/show', { id: sellerId });
  const user = userRes?.data;
  const { banned, deleted, profile } = user?.attributes || {};
  if (!user || banned || deleted) {
    return { sellerId, skipped: true, changed: [] };
  }

  const { txs, reviews } = await fetchSellerOrders(client, sellerId);
  const sellerAddressKeys = await fetchOwnAddressKeys(client, sellerId);
  const stats = sellerStatsFromOrders(txs, reviews, idOf(user.id) || sellerId, {
    sellerAddressKeys,
  });
  const update = metadataUpdate(profile?.metadata, stats, now().toISOString());
  const changed = Object.keys(update);
  if (changed.length > 0) {
    await client.post('users/update_profile', { id: sellerId, metadata: update });
  }
  return { sellerId, changed, stats };
};

module.exports = { recountSeller, fetchSellerOrders, fetchOwnAddressKeys, idOf };
