/**
 * CapeSwap: every few minutes, read Sharetribe's order events and count again the sellers whose
 * orders changed in a way that matters (completed, reviewed, marked shipped).
 *
 * Where it starts: the first look reads back the last few days of events (settings.js,
 * lookback), so orders that finished while the server was asleep or being deployed are counted.
 * After that it carries on from the last event it saw. Counting a seller again is always safe:
 * it reads all their orders and writes the same numbers.
 */
const {
  COMPLETED_TRANSITIONS,
  SHIPPED_TRANSITIONS,
  PAID_TRANSITIONS,
  CANCEL_OR_REFUND_TRANSITIONS,
} = require('../../../src/util/capeswapSellerStatsCore');
const { CLAIM_TRANSITIONS } = require('../../../src/util/capeswapSellerBadgesCore');
const {
  FAILED_DEAL_TRANSITIONS,
  RECEIVED_TRANSITIONS,
  CLAIM_DENIED_TRANSITIONS,
} = require('../../../src/util/capeswapBuyerBadgesCore');
const trust = require('../../../src/config/configCapeSwapTrust');
const { idOf } = require('./recountSeller');

// Order steps after which a seller's numbers can change
const REVIEW_STEP = /^transition\/(review-|expire-.*review-period)/;
// With seller badges on, also a new paid order (On Patrol), a claim (Truth Teller, claims in 90
// days) and a cancel or refund
const mattersForBadges = lastTransition =>
  (trust.switches?.sellerBadges === true || trust.switches?.ranks === true) &&
  (PAID_TRANSITIONS.includes(lastTransition) ||
    CLAIM_TRANSITIONS.includes(lastTransition) ||
    CANCEL_OR_REFUND_TRANSITIONS.includes(lastTransition));
const mattersForStats = lastTransition =>
  !lastTransition ||
  COMPLETED_TRANSITIONS.includes(lastTransition) ||
  SHIPPED_TRANSITIONS.includes(lastTransition) ||
  REVIEW_STEP.test(lastTransition) ||
  mattersForBadges(lastTransition);

// Trust rebuild 6-2: with buyer badges on, the buyer of the order is counted again too, after
// the steps their badges read (paid, received, reviewed, a claim and its end, a failed deal)
// (and 6-3, the buyer's rank)
const buyerBadgesOn = () => trust.switches?.buyerBadges === true || trust.switches?.ranks === true;
const mattersForBuyer = lastTransition =>
  buyerBadgesOn() &&
  (!lastTransition ||
    mattersForStats(lastTransition) ||
    PAID_TRANSITIONS.includes(lastTransition) ||
    RECEIVED_TRANSITIONS.includes(lastTransition) ||
    CLAIM_TRANSITIONS.includes(lastTransition) ||
    CLAIM_DENIED_TRANSITIONS.includes(lastTransition) ||
    FAILED_DEAL_TRANSITIONS.includes(lastTransition) ||
    CANCEL_OR_REFUND_TRANSITIONS.includes(lastTransition));

const PER_PAGE = 100;
// A safety stop for one look: 20 pages of 100 events
const MAX_PAGES_PER_POLL = 20;

const providerIdOfEvent = event => {
  const resource = event?.attributes?.resource;
  return idOf(resource?.relationships?.provider?.data?.id) || null;
};
const customerIdOfEvent = event => {
  const resource = event?.attributes?.resource;
  return idOf(resource?.relationships?.customer?.data?.id) || null;
};

/**
 * @param {Object} options
 * @param {Object} options.client from createIntegrationClient
 * @param {Function} options.recount (sellerId) => Promise, counts one seller again
 * @param {number} options.lookbackMs how far back the first look reads
 * @param {Function?} options.now () => milliseconds, for tests
 * @param {Function?} options.log (entry) => void
 * @returns {{ pollOnce: Function, state: Function }}
 */
const createEventPoller = options => {
  const { client, recount, lookbackMs, now = Date.now, log = () => {} } = options;
  let lastSequenceId = null;
  let running = false;

  const readEvents = async () => {
    // Everyone to count again, and which of them were the seller of an order
    const sellers = new Set();
    const asSeller = new Set();
    const ordersWithoutSeller = new Set();
    for (let page = 0; page < MAX_PAGES_PER_POLL; page += 1) {
      const where =
        lastSequenceId != null
          ? { startAfterSequenceId: lastSequenceId }
          : { createdAtStart: new Date(now() - lookbackMs).toISOString() };
      const res = await client.get('events/query', {
        ...where,
        eventTypes: 'transaction/transitioned',
        perPage: PER_PAGE,
      });
      const events = res?.data || [];
      events.forEach(event => {
        const { sequenceId, resource, resourceId } = event?.attributes || {};
        if (Number.isFinite(sequenceId)) {
          lastSequenceId = Math.max(lastSequenceId ?? sequenceId, sequenceId);
        }
        const lastTransition = resource?.attributes?.lastTransition;
        const forSeller = mattersForStats(lastTransition);
        const forBuyer = mattersForBuyer(lastTransition);
        if (!forSeller && !forBuyer) {
          return;
        }
        const sellerId = forSeller ? providerIdOfEvent(event) : null;
        const buyerId = forBuyer ? customerIdOfEvent(event) : null;
        if (sellerId) {
          sellers.add(sellerId);
          asSeller.add(sellerId);
        }
        if (buyerId) {
          sellers.add(buyerId);
        }
        if (((forSeller && !sellerId) || (forBuyer && !buyerId)) && idOf(resourceId)) {
          ordersWithoutSeller.add(idOf(resourceId));
        }
      });
      if (events.length < PER_PAGE) {
        break;
      }
    }

    // An event that did not say who the seller (or buyer) is: ask for the order
    for (const txId of ordersWithoutSeller) {
      const res = await client.get('transactions/show', {
        id: txId,
        include: buyerBadgesOn() ? 'provider,customer' : 'provider',
      });
      const sellerId = idOf(res?.data?.relationships?.provider?.data?.id);
      const buyerId = buyerBadgesOn() ? idOf(res?.data?.relationships?.customer?.data?.id) : null;
      if (sellerId) {
        sellers.add(sellerId);
        asSeller.add(sellerId);
      }
      if (buyerId) {
        sellers.add(buyerId);
      }
    }
    return { sellers, asSeller };
  };

  /**
   * One look: read new events, then count each seller in them again (one at a time). With buyer
   * badges on, each buyer too. recount(id, { asSeller }) says whether the member sold one of
   * the orders (the collection values only follow sellers).
   *
   * @returns {Promise<Object>} { sellers, updated, failed } counts, or { busy: true }
   */
  const pollOnce = async () => {
    if (running) {
      return { busy: true };
    }
    running = true;
    let sellers = new Set();
    let updated = 0;
    let failed = 0;
    try {
      const found = await readEvents();
      sellers = found.sellers;
      for (const sellerId of sellers) {
        try {
          const result = await recount(sellerId, { asSeller: found.asSeller.has(sellerId) });
          updated += result?.changed?.length > 0 ? 1 : 0;
        } catch (e) {
          failed += 1;
        }
      }
      if (sellers.size > 0 || failed > 0) {
        log({ event: 'poll', sellers: sellers.size, updated, failed });
      }
      return { sellers: sellers.size, updated, failed };
    } catch (e) {
      log({ event: 'poll-failed', status: e?.status || null });
      return { sellers: sellers.size, updated, failed: failed + 1 };
    } finally {
      running = false;
    }
  };

  return { pollOnce, state: () => ({ lastSequenceId }) };
};

module.exports = { createEventPoller, mattersForStats };
