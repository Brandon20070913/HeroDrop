/**
 * CapeSwap: count one seller's numbers again from Sharetribe and save them in their metadata.
 *
 * 1. Read the seller (users/show). Banned or deleted sellers are left alone.
 * 2. Read every order they sold (transactions/query with providerId), with the reviews and the
 *    buyer on them, and the addresses their own purchases were sent to (customerId), so an
 *    order sent to the seller's own address doesn't count toward the Trusted Seller badge.
 * 3. Work out the numbers with the shared rules in src/util/capeswapSellerStatsCore.js.
 * 4. Trust rebuild 3-3 (switch "sellerBadges"): also the four numbers and the six seller badges
 *    (src/util/capeswapSellerBadgesCore.js), saved as metadata "sellerTrust". For "Secret
 *    Identity: Verified" it asks Stripe, when the job has a Stripe key (stripeIdentity.js).
 * 5. Trust rebuild 6-2 (switch "buyerBadges"): also the member's five buyer badges, from the
 *    orders they bought (src/util/capeswapBuyerBadgesCore.js), saved as metadata "buyerBadges":
 *    only true or false per badge, never a count or an amount.
 *    A member who has never sold (no Stripe, no sales, nothing saved as a seller) gets only the
 *    buyer key, so their profile doesn't show "0 sales".
 * 6. Trust rebuild 6-3 (switch "ranks"): the member's rank from the last 12 months, Rookie,
 *    Hero or Legend (src/util/capeswapRanksCore.js), saved as metadata "rank":
 *    { level, seller, buyer }, never a count, % or amount.
 * 7. Seller reliability, Build 1 (switch "lateShipping"): count the seller's late orders, email
 *    them, and pause their listings at 3 (capeswapSellerReliability/lateShipping.js). The count
 *    is saved with the four numbers, as sellerTrust.late90.
 * 8. Write only the metadata keys that changed (users/update_profile). Sharetribe merges
 *    metadata key by key, so the owner's own keys (premium, gold, ...) are never touched.
 */
const {
  sellerStatsFromOrders,
  metadataUpdate,
  addressKeyOf,
} = require('../../../src/util/capeswapSellerStatsCore');
const { sellerTrustOf, SELLER_TRUST_KEY } = require('../../../src/util/capeswapSellerBadgesCore');
const {
  buyerBadgesFromOrders,
  BUYER_BADGES_KEY,
} = require('../../../src/util/capeswapBuyerBadgesCore');
const { rankFromOrders, RANK_KEY } = require('../../../src/util/capeswapRanksCore');
const trust = require('../../../src/config/configCapeSwapTrust');
const { applyLateShipping } = require('../capeswapSellerReliability/lateShipping');
const { applySaleRecords } = require('../capeswapSellerReliability/saleRecords');

const badgesOn = () => trust.switches?.sellerBadges === true;
const buyerBadgesOn = () => trust.switches?.buyerBadges === true;
const ranksOn = () => trust.switches?.ranks === true;

// Metadata keys only a seller has
const SELLER_KEYS = [
  'successfulSales',
  'qualifyingSales',
  'sellerRating',
  'shipDays',
  SELLER_TRUST_KEY,
];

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
 * Every order the member bought.
 *
 * @param {Object} client from createIntegrationClient
 * @param {string} userId
 * @returns {Promise<Array<Object>>}
 */
const fetchBuyerOrders = async (client, userId) => {
  const txs = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('transactions/query', {
      customerId: userId,
      perPage: PER_PAGE,
      page,
    });
    (res?.data || []).forEach(tx => txs.push(tx));
    const totalPages = res?.meta?.totalPages || 1;
    const lastPage = res?.meta?.paginationLimit
      ? Math.min(totalPages, res.meta.paginationLimit)
      : totalPages;
    if (page >= lastPage) {
      break;
    }
  }
  return txs;
};

/**
 * The addresses the seller had their own purchases sent to, as comparable keys.
 *
 * @param {Array<Object>} buyerTxs the orders the seller bought
 * @returns {Array<string>}
 */
const ownAddressKeysOf = buyerTxs => {
  const keys = new Set();
  (buyerTxs || []).forEach(tx => {
    const key = addressKeyOf(tx?.attributes?.protectedData?.shippingDetails?.address);
    if (key) {
      keys.add(key);
    }
  });
  return [...keys];
};

/**
 * The addresses the seller had their own purchases sent to, as comparable keys.
 *
 * @param {Object} client from createIntegrationClient
 * @param {string} sellerId
 * @returns {Promise<Array<string>>}
 */
const fetchOwnAddressKeys = async (client, sellerId) =>
  ownAddressKeysOf(await fetchBuyerOrders(client, sellerId));

/**
 * Is the member a seller: Stripe connected, sold before, or already counted as one?
 */
const isSellerMember = (user, sellerTxs) => {
  const metadata = user?.attributes?.profile?.metadata || {};
  return (
    user?.attributes?.stripeConnected === true ||
    (sellerTxs || []).length > 0 ||
    SELLER_KEYS.some(key => metadata[key] != null)
  );
};

/**
 * Has Stripe verified the seller's identity? true or false from Stripe; null when the job has no
 * Stripe key. When Stripe can't be asked right now, what was saved before stays.
 *
 * @param {Object} userRes users/show with stripeAccount included
 * @param {Object?} stripeIdentity from createStripeIdentity, or null
 * @param {Object?} saved the seller's saved sellerTrust
 * @returns {Promise<boolean|null>}
 */
const idVerifiedOf = async (userRes, stripeIdentity, saved) => {
  if (!stripeIdentity) {
    return null;
  }
  const user = userRes?.data;
  const accountRef = user?.relationships?.stripeAccount?.data;
  const account = (userRes?.included || []).find(
    r => r?.type === 'stripeAccount' && (!accountRef || idOf(r.id) === idOf(accountRef.id))
  );
  const stripeAccountId = account?.attributes?.stripeAccountId;
  if (!user?.attributes?.stripeConnected || !stripeAccountId) {
    return false;
  }
  try {
    return await stripeIdentity.isVerified(stripeAccountId);
  } catch (e) {
    const before = saved?.badges?.['id-verified'];
    return before?.earned === true ? true : before?.note === 'not-verified' ? false : null;
  }
};

/**
 * @param {Object} client from createIntegrationClient
 * @param {string} sellerId the user ID
 * @param {Object?} options
 * @param {Function?} options.now () => Date, for tests
 * @param {Object?} options.stripeIdentity from createStripeIdentity, for the ID verified badge
 * @returns {Promise<Object>} what happened: { sellerId, skipped?, changed: [keys], stats }
 */
const recountSeller = async (client, sellerId, options = {}) => {
  const { now = () => new Date(), stripeIdentity = null } = options;
  const withBadges = badgesOn();
  const userRes = await client.get('users/show', {
    id: sellerId,
    ...(withBadges && stripeIdentity ? { include: 'stripeAccount' } : {}),
  });
  const user = userRes?.data;
  const { banned, deleted, profile } = user?.attributes || {};
  if (!user || banned || deleted) {
    return { sellerId, skipped: true, changed: [] };
  }

  const { txs, reviews } = await fetchSellerOrders(client, sellerId);
  const buyerTxs = await fetchBuyerOrders(client, sellerId);
  const sellerAddressKeys = ownAddressKeysOf(buyerTxs);
  const isSeller = isSellerMember(user, txs);
  const stats = isSeller
    ? sellerStatsFromOrders(txs, reviews, idOf(user.id) || sellerId, {
        sellerAddressKeys,
      })
    : {};
  if (isSeller && withBadges) {
    const saved = profile?.metadata?.[SELLER_TRUST_KEY];
    stats[SELLER_TRUST_KEY] = sellerTrustOf(txs, reviews, {
      sellerId: idOf(user.id) || sellerId,
      now: now().getTime(),
      idVerified: await idVerifiedOf(userRes, stripeIdentity, saved),
    });
  }
  if (buyerBadgesOn()) {
    // Only true or false per badge
    stats[BUYER_BADGES_KEY] = buyerBadgesFromOrders(buyerTxs, { now: now().getTime() });
  }
  if (ranksOn()) {
    stats[RANK_KEY] = rankFromOrders({
      soldTxs: txs,
      reviews,
      boughtTxs: buyerTxs,
      sellerId: idOf(user.id) || sellerId,
      now: now().getTime(),
    });
  }
  if (isSeller) {
    // Seller reliability, Build 1. A failure here never stops the seller's other numbers.
    try {
      const late = await applyLateShipping({ client, user, txs, now: now().getTime() });
      if (late && stats[SELLER_TRUST_KEY]) {
        stats[SELLER_TRUST_KEY] = { ...stats[SELLER_TRUST_KEY], late90: late.late90 };
      }
    } catch (e) {
      // eslint-disable-next-line no-console
      console.log(
        `[capeswap-late-shipping] ${JSON.stringify({ event: 'failed', status: e?.status || null })}`
      );
    }
  }
  if (isSeller) {
    // Seller reliability, Build 5: a record of what sold, on each order that just completed
    try {
      await applySaleRecords({ client, txs, now: now().getTime() });
    } catch (e) {
      // eslint-disable-next-line no-console
      console.log(
        `[capeswap-sale-records] ${JSON.stringify({ event: 'failed', status: e?.status || null })}`
      );
    }
  }
  const update = metadataUpdate(profile?.metadata, stats, now().toISOString());
  const changed = Object.keys(update);
  if (changed.length > 0) {
    await client.post('users/update_profile', { id: sellerId, metadata: update });
  }
  return { sellerId, changed, stats };
};

module.exports = {
  recountSeller,
  fetchSellerOrders,
  fetchBuyerOrders,
  fetchOwnAddressKeys,
  isSellerMember,
  idOf,
  idVerifiedOf,
};
