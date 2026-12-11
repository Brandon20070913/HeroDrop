/**
 * CapeSwap trust rebuild (3-3): once a day, count again every seller, not only the ones whose
 * orders changed. Badges with a time window ("5 sales in the last 30 days", "claims in the last
 * 90 days") must drop off when the days pass, even with no new order.
 *
 * Who is counted: every user who has connected Stripe (they can sell, and may be ID verified),
 * has sold before, or already has saved badges. Trust rebuild 6-2: with buyer badges on, every
 * member (a buyer's "5 orders in the last 30 days" drops off with no new order too). The
 * same with ranks on (6-3): a rank from the last 12 months can drop with no new order.
 * Banned and deleted members never.
 */
const { SELLER_TRUST_KEY } = require('../../../src/util/capeswapSellerBadgesCore');
const trust = require('../../../src/config/configCapeSwapTrust');
const { idOf } = require('./recountSeller');

const PER_PAGE = 100;
// A safety stop: 1000 pages of 100 users
const MAX_PAGES = 1000;

/**
 * @param {Object} user from users/query
 * @returns {boolean}
 */
const isSellerToCount = user => {
  const a = user?.attributes || {};
  if (a.banned || a.deleted) {
    return false;
  }
  const metadata = a.profile?.metadata || {};
  return (
    a.stripeConnected === true ||
    metadata[SELLER_TRUST_KEY] != null ||
    (Number.isFinite(metadata.successfulSales) && metadata.successfulSales > 0)
  );
};

/**
 * Who the daily pass counts: sellers, and with buyer badges on, every member.
 *
 * @param {Object} user from users/query
 * @returns {boolean}
 */
const isMemberToCount = user => {
  const a = user?.attributes || {};
  if (a.banned || a.deleted) {
    return false;
  }
  const countsBuyers = trust.switches?.buyerBadges === true || trust.switches?.ranks === true;
  return countsBuyers || isSellerToCount(user);
};

/**
 * @param {Object} options
 * @param {Object} options.client from createIntegrationClient
 * @param {Function} options.recount (sellerId) => Promise, counts one seller again
 * @param {Function?} options.log (entry) => void
 * @returns {{ runOnce: Function }}
 */
const createDailyPass = options => {
  const { client, recount, log = () => {} } = options;
  let running = false;

  /**
   * @returns {Promise<Object>} { users, sellers, updated, failed } counts, or { busy: true }
   */
  const runOnce = async () => {
    if (running) {
      return { busy: true };
    }
    running = true;
    let users = 0;
    let sellers = 0;
    let updated = 0;
    let failed = 0;
    try {
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const res = await client.get('users/query', { perPage: PER_PAGE, page });
        const pageUsers = res?.data || [];
        users += pageUsers.length;
        for (const user of pageUsers.filter(isMemberToCount)) {
          const sellerId = idOf(user.id);
          if (!sellerId) {
            continue;
          }
          sellers += 1;
          try {
            const result = await recount(sellerId);
            updated += result?.changed?.length > 0 ? 1 : 0;
          } catch (e) {
            failed += 1;
          }
        }
        if (page >= (res?.meta?.totalPages || 1)) {
          break;
        }
      }
      log({ event: 'daily', users, sellers, updated, failed });
      return { users, sellers, updated, failed };
    } catch (e) {
      log({ event: 'daily-failed', status: e?.status || null });
      return { users, sellers, updated, failed: failed + 1 };
    } finally {
      running = false;
    }
  };

  return { runOnce };
};

module.exports = { createDailyPass, isSellerToCount, isMemberToCount };
