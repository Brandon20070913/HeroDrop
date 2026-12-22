/**
 * CapeSwap launch basics, Build 5: POST /api/capeswap/order-tracking
 * { transactionId, carrier, number }
 *
 * The seller of a shipped order saves its tracking number before they mark it shipped (the
 * "Mark as shipped" window on the order page). It is saved in the order's metadata
 * (capeswapTracking), with the Integration API, so only this server can write it and both the
 * buyer and the seller can read it. The seller can correct it until the order is delivered.
 *
 * Protection suite (PROTECT_LABELS_ONLY): an order that ships on a CapeSwap label only takes that
 * label's number, never a typed one.
 *
 * Nothing else changes here: not the order's step and not the payout. 404 while Build 5 is off.
 */
const core = require('../../src/util/capeswapPayoutAfterDeliveryCore');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { idOf } = require('../api-util/capeswapFirsts/integration');
const { usableLabelOf } = require('../../src/util/capeswapLabelsCore');
const { shipsOnCapeswapLabel } = require('../api-util/capeswapProtection/orderGuards');
const { isLaunchBasicOn } = require('../api-util/capeswapLaunchBasics/switches');
const { isShippoTestKey } = require('../api-util/capeswapLaunchBasics/shippo');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const rateLimit = createUserLimit({ perMinute: 10, perDay: 100 });

// The order is paid and not delivered yet: the tracking can be saved or corrected
// (CapeSwap offers, Build 6: an accepted offer's payment is a paid step too)
const { PAID_STEPS } = require('../../src/util/capeswapOffersCore');
const OPEN_FOR_TRACKING = [...PAID_STEPS, ...core.SHIPPED];

const log = entry => {
  // What happened only. Never a person or a tracking number.
  console.log(`[capeswap-order-tracking] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const save = async (req, res, { now = Date.now(), env = process.env } = {}) => {
  if (!isLaunchBasicOn('payoutAfterDelivery', env)) {
    return sendError(res, 'not-found');
  }
  const { transactionId, carrier, number } = req.body || {};
  if (!isUuid(transactionId)) {
    return sendError(res, 'bad-request');
  }
  const checked = core.checkTracking({ carrier, number, allowTest: isShippoTestKey(env) });
  if (!checked.ok) {
    return sendError(res, 'bad-request', { reason: checked.reason });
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
    const shown = await client.get('transactions/show', { id: transactionId, include: 'provider' });
    const tx = shown?.data;
    if (!tx || idOf(tx.relationships?.provider?.data?.id) !== who.userId) {
      // The same answer as for an order that doesn't exist
      return sendError(res, 'not-found');
    }
    const { lastTransition, protectedData } = tx.attributes || {};
    if (
      protectedData?.deliveryMethod !== 'shipping' ||
      !OPEN_FOR_TRACKING.includes(lastTransition)
    ) {
      return sendError(res, 'conflict', { reason: 'not-open' });
    }
    if (
      shipsOnCapeswapLabel(tx, env) &&
      usableLabelOf(tx.attributes?.metadata)?.trackingNumber !== checked.number
    ) {
      return sendError(res, 'conflict', { reason: 'capeswap-label-only' });
    }
    const tracking = {
      carrier: checked.carrier,
      number: checked.number,
      savedAt: new Date(now).toISOString(),
    };
    await client.post('transactions/update_metadata', {
      id: transactionId,
      metadata: { [core.TRACKING_KEY]: tracking },
    });
    log({ event: 'saved', carrier: checked.carrier });
    return sendOk(res, { tracking });
  } catch (e) {
    log({ event: 'failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

module.exports = { save };
