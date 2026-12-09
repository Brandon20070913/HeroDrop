/**
 * CapeSwap 20 Firsts: Packing Score (15).
 *
 *   POST /api/firsts/packing   { transactionId, score: 1..5, chips?: ['double-boxed', ...] }
 *
 * The buyer of a shipped order rates the packing once the order is received (or 2 days after it
 * was marked delivered), and can change it for 7 days (src/util/capeswapPackingScoreCore.js). The
 * rating goes in the order's metadata.packingScore. Then the seller's average is counted again
 * from all their orders and saved in their profile metadata.packingScore { avg, count }, which
 * the profile and listing pages show from 3 ratings.
 *
 * Answers "not found" while the feature is switched off, and for anyone but the order's buyer.
 */
const core = require('../../../src/util/capeswapPackingScoreCore');
const { isFirstOn } = require('../../api-util/capeswapFirsts/switches');
const { getIntegrationClient } = require('../../api-util/capeswapIntegration');
const { idOf } = require('../../api-util/capeswapFirsts/integration');
const { fetchSellerOrders } = require('../../api-util/capeswapSellerStats/recountSeller');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../../api-util/capeswapFirsts/routeHelpers');

const FEATURE = 'packingScore';
const rateLimit = createUserLimit({ perMinute: 10, perDay: 100 });

const log = entry => {
  // What happened only. Never a person.
  console.log(`[capeswap-firsts-packing] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * Counts the seller's packing average again from all their orders and saves it when it changed.
 *
 * @param {Object} client
 * @param {string} sellerId
 * @returns {Promise<Object|null>} the new { avg, count }, or null without ratings
 */
const recountPacking = async (client, sellerId) => {
  const [{ txs }, shown] = await Promise.all([
    fetchSellerOrders(client, sellerId),
    client.get('users/show', { id: sellerId }),
  ]);
  const average = core.packingAverageOf(txs.map(tx => tx?.attributes?.metadata?.packingScore));
  const before = shown?.data?.attributes?.profile?.metadata?.packingScore || null;
  const same =
    (average === null && before === null) ||
    (average && before && average.avg === before.avg && average.count === before.count);
  if (!same) {
    await client.post('users/update_profile', {
      id: sellerId,
      metadata: { packingScore: average },
    });
  }
  return average;
};

const rate = async (req, res, { now = Date.now() } = {}) => {
  const { transactionId, score } = req.body || {};
  if (!isFirstOn(FEATURE)) {
    return sendError(res, 'not-found');
  }
  const chips = core.cleanChips(req.body?.chips);
  if (!isUuid(transactionId) || !Number.isInteger(score) || score < 1 || score > 5 || !chips) {
    return sendError(res, 'bad-request');
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  try {
    const who = await requireUser(req, res);
    if (!who) {
      return null;
    }
    if (!rateLimit(res, who.userId)) {
      return null;
    }
    const shown = await client.get('transactions/show', {
      id: transactionId,
      include: 'customer,provider',
    });
    const tx = shown?.data;
    if (!tx || idOf(tx.relationships?.customer?.data?.id) !== who.userId) {
      // The same answer as for an order that doesn't exist
      return sendError(res, 'not-found');
    }
    const { lastTransition, transitions, protectedData, metadata } = tx.attributes || {};
    const state = core.packingStateOf({
      lastTransition,
      transitions,
      deliveryMethod: protectedData?.deliveryMethod,
      saved: metadata?.packingScore,
      now,
    });
    if (state.status !== 'open') {
      return sendError(res, 'conflict', { reason: state.status });
    }
    const nowIso = new Date(now).toISOString();
    const packingScore = {
      score,
      chips,
      ratedAt: state.saved?.ratedAt || nowIso,
      changedAt: nowIso,
    };
    await client.post('transactions/update_metadata', {
      id: transactionId,
      metadata: { packingScore },
    });
    log({ event: state.saved ? 'changed' : 'rated', score });

    // The seller's average. A failure here leaves the rating saved; the next one counts it.
    const sellerId = idOf(tx.relationships?.provider?.data?.id);
    if (sellerId) {
      await recountPacking(client, sellerId).catch(e => {
        log({ event: 'recount-failed', status: e?.status || null });
      });
    }
    const after = core.packingStateOf({
      lastTransition,
      transitions,
      deliveryMethod: protectedData?.deliveryMethod,
      saved: packingScore,
      now,
    });
    return sendOk(res, { packingScore, changeUntil: after.changeUntil });
  } catch (e) {
    log({ event: 'failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

module.exports = { rate, recountPacking };
