/**
 * CapeSwap report window (fix #19): POST /api/capeswap/order-arrived { transactionId }
 *
 * The buyer of a shipped order that is on its way says it arrived. The moment is saved once in
 * the order's metadata (capeswapArrivedAt), with the Integration API, and is never moved: a
 * second tap answers with the moment already saved. The order page counts the buyer's 3 days
 * to report a problem from it (src/util/capeswapReportWindowCore.js). Nothing else changes:
 * not the order's step, not the rule, not the payout.
 */
const core = require('../../src/util/capeswapReportWindowCore');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { idOf } = require('../api-util/capeswapFirsts/integration');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const rateLimit = createUserLimit({ perMinute: 10, perDay: 100 });

const log = entry => {
  // What happened only. Never a person.
  console.log(`[capeswap-report-window] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const arrived = async (req, res, { now = Date.now() } = {}) => {
  const { transactionId } = req.body || {};
  if (!isUuid(transactionId)) {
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
    const shown = await client.get('transactions/show', { id: transactionId, include: 'customer' });
    const tx = shown?.data;
    if (!tx || idOf(tx.relationships?.customer?.data?.id) !== who.userId) {
      // The same answer as for an order that doesn't exist
      return sendError(res, 'not-found');
    }
    const { lastTransition, protectedData, metadata } = tx.attributes || {};
    const before = core.reportWindowOf({
      lastTransition,
      deliveryMethod: protectedData?.deliveryMethod,
      metadata,
      now,
    });
    if (before.status === 'none') {
      return sendError(res, 'conflict', { reason: 'not-on-its-way' });
    }
    if (before.status !== 'waiting') {
      // Already saved: the moment never moves
      return sendOk(res, { arrivedAt: metadata[core.ARRIVED_KEY] });
    }
    const arrivedAt = new Date(now).toISOString();
    await client.post('transactions/update_metadata', {
      id: transactionId,
      metadata: { [core.ARRIVED_KEY]: arrivedAt },
    });
    log({ event: 'arrived' });
    return sendOk(res, { arrivedAt });
  } catch (e) {
    log({ event: 'failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

module.exports = { arrived };
