/**
 * CapeSwap anti-scam layers: their routes. Each answers 404 while its layer is off
 * (src/config/configAntiScam.js, server/api-util/capeswapAntiScam/switches.js).
 *
 *   POST /api/capeswap/anti-scam/weight        { transactionId, side, weight }   layer 1
 *        side 'outbound': the seller's drop-off receipt weight (paid or shipped orders)
 *        side 'return': the buyer's drop-off receipt weight (a return to ship or on its way),
 *        or the seller's scale when the return arrived (on its way or arrived)
 *   POST /api/capeswap/anti-scam/return-label  { transactionId, parcel? }        layer 4
 *        The seller (or an admin) makes the CapeSwap return label of an approved return.
 *   POST /api/capeswap/anti-scam/check-payment { transactionId }                 layer 3
 *        The checkout page asks after the buyer's bank said yes and before the payment is
 *        taken: does the card (or the address, or the phone) belong to a banned buyer?
 *   POST /api/capeswap/anti-scam/id-check/start { returnPath }                  layer 5
 *        Starts the buyer's one-time ID check; answers Stripe's page.
 *   GET  /api/capeswap/admin/anti-scam                                         admins
 *        Which layers run, how many hashes the banned list holds, and stopped checkouts.
 */
const claimsCore = require('../../src/util/capeswapClaimsCore');
const scamCore = require('../../src/util/capeswapAntiScamCore');
const { PAID_STEPS } = require('../../src/util/capeswapOffersCore');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const orders = require('../api-util/capeswapClaims/orders');
const { isLayerOn, layersStatus } = require('../api-util/capeswapAntiScam/switches');
const weights = require('../api-util/capeswapAntiScam/weights');
const identifiers = require('../api-util/capeswapAntiScam/identifiers');
const { buyReturnLabel } = require('../api-util/capeswapAntiScam/returnLabels');
const antiScamCheckout = require('../api-util/capeswapAntiScam/checkout');
const guards = require('../api-util/capeswapProtection/orderGuards');
const {
  createUserLimit,
  isUuid,
  requireUser,
  send,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const weightLimit = createUserLimit({ perMinute: 10, perDay: 100 });
const labelLimit = createUserLimit({ perMinute: 3, perDay: 20 });
const paymentLimit = createUserLimit({ perMinute: 10, perDay: 100 });
const idLimit = createUserLimit({ perMinute: 3, perDay: 10 });
const adminLimit = createUserLimit({ perMinute: 30, perDay: 1000 });

const S = claimsCore.STATES;
// The seller marked it shipped, or the carrier said delivered
const SHIPPED_STEPS = ['transition/mark-delivered', 'transition/operator-mark-carrier-delivered'];
const making = new Set();

const conflict = (res, reason) =>
  send(res, 409, {
    ok: false,
    error: 'conflict',
    reason,
    statusText: `capeswapAntiScam/${reason}`,
  });

/**
 * The order (Integration API) and the signed-in person's part in it, or null after an answer.
 */
const loadFor = async (req, res, transactionId, limit) => {
  if (!isUuid(transactionId)) {
    sendError(res, 'bad-request');
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    sendError(res, 'setup-needed');
    return null;
  }
  const who = await requireUser(req, res);
  if (!who || !limit(res, who.userId)) {
    return null;
  }
  const order = await orders.loadOrder(client, transactionId);
  const role = order ? orders.roleOf(order, who) : null;
  if (!order || !role) {
    sendError(res, 'not-found');
    return null;
  }
  return { client, who, order, role };
};

// ------------------------------------------------------------------ layer 1: weights

const weight = async (req, res, { env = process.env } = {}) => {
  if (!isLayerOn('weightMatch', env)) {
    return sendError(res, 'not-found');
  }
  const { transactionId, side } = req.body || {};
  const oz = scamCore.parseWeightOz(req.body?.weight);
  if (!['outbound', 'return'].includes(side)) {
    return sendError(res, 'bad-request');
  }
  if (oz == null) {
    return sendError(res, 'bad-request', { reason: 'weight' });
  }
  try {
    const ready = await loadFor(req, res, `${transactionId || ''}`, weightLimit);
    if (!ready) {
      return null;
    }
    const { client, order, role } = ready;
    const { tx } = order;
    if (!orders.isClaimsOrderTx(tx, env)) {
      return conflict(res, 'not-claims-order');
    }
    const last = tx.attributes?.lastTransition;
    const state = claimsCore.claimStateAfter(last);
    let source = null;
    if (side === 'outbound' && role === claimsCore.PROVIDER) {
      source = PAID_STEPS.includes(last) || SHIPPED_STEPS.includes(last) ? 'seller-receipt' : null;
    } else if (side === 'return' && role === claimsCore.CUSTOMER) {
      source = [S.RETURN_REQUESTED, S.RETURN_SHIPPED].includes(state) ? 'buyer-receipt' : null;
    } else if (side === 'return' && role === claimsCore.PROVIDER) {
      source = [S.RETURN_SHIPPED, S.RETURN_DELIVERED].includes(state) ? 'seller-arrival' : null;
    } else {
      return sendError(res, 'not-allowed');
    }
    if (!source) {
      return conflict(res, 'not-open');
    }
    const saved = await weights.saveWeightReading({
      client,
      tx,
      reading: { side, source, oz, by: role },
      env,
    });
    const meta = { ...(tx.attributes?.metadata || {}), [weights.KEY]: saved };
    return sendOk(res, { weights: weights.weightsViewOf(meta, role) });
  } catch (e) {
    identifiers.log({ event: 'weight-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// ------------------------------------------------------------------ layer 4: return labels

const returnLabel = async (req, res, { env = process.env, transport } = {}) => {
  if (!isLayerOn('labelReturns', env)) {
    return sendError(res, 'not-found');
  }
  const { transactionId, parcel } = req.body || {};
  try {
    const ready = await loadFor(req, res, `${transactionId || ''}`, labelLimit);
    if (!ready) {
      return null;
    }
    const { client, order, role } = ready;
    const { tx } = order;
    if (role !== claimsCore.PROVIDER && role !== 'admin') {
      return sendError(res, 'not-allowed');
    }
    if (!orders.isClaimsOrderTx(tx, env)) {
      return conflict(res, 'not-claims-order');
    }
    if (claimsCore.claimStateAfter(tx.attributes?.lastTransition) !== S.RETURN_LABEL_DUE) {
      return conflict(res, 'not-open');
    }
    if (guards.isFrozen(tx)) {
      return conflict(res, 'bank-dispute');
    }
    // Protection suite 2.2: a return label waits for the buyer's photo of the factory stamp
    if (guards.returnStampMissing(tx, env)) {
      return conflict(res, 'stamp-needed');
    }
    if (orders.metadataOf(tx)?.capeswapReturnLabel?.capeswap) {
      return conflict(res, 'has-label');
    }
    if (making.has(transactionId)) {
      return conflict(res, 'in-progress');
    }
    making.add(transactionId);
    try {
      const result = await buyReturnLabel({
        client,
        order,
        by: role === 'admin' ? 'admin' : 'seller',
        typedParcel: parcel && typeof parcel === 'object' ? parcel : null,
        env,
        transport,
      });
      if (result.problem) {
        return sendError(res, 'bad-request', {
          reason: result.problem,
          ...(result.field ? { field: result.field } : {}),
        });
      }
      const meta = { ...orders.metadataOf(tx), capeswapReturnLabel: result.saved };
      const updated = { ...order, tx: { ...tx, attributes: { ...tx.attributes, metadata: meta } } };
      return sendOk(res, { evidence: await orders.fullEvidenceOf(updated, role, env) });
    } finally {
      making.delete(transactionId);
    }
  } catch (e) {
    identifiers.log({
      event: 'return-label-failed',
      reason: e?.code || null,
      status: e?.status || null,
    });
    return sendError(res, e?.code === 'no-key' ? 'setup-needed' : 'failed');
  }
};

// ------------------------------------------------------------------ layer 3: the payment check

const checkPayment = async (req, res, { env = process.env, transport } = {}) => {
  if (!identifiers.isMatchingOn(env)) {
    return sendOk(res, { checked: false });
  }
  try {
    const ready = await loadFor(req, res, `${req.body?.transactionId || ''}`, paymentLimit);
    if (!ready) {
      return null;
    }
    const { order, role, who } = ready;
    if (role !== claimsCore.CUSTOMER) {
      return sendError(res, 'not-allowed');
    }
    const kinds = await identifiers.orderMatches(order.tx, { env, transport });
    if (kinds.length) {
      await identifiers.flagForReview(
        {
          buyerId: who.userId,
          transactionId: req.body.transactionId,
          listingId: order.listing ? identifiers.idOf(order.listing.id) : null,
          kinds,
          stage: 'payment',
        },
        { env, transport }
      );
      return send(res, 403, {
        ok: false,
        error: 'review',
        statusText: antiScamCheckout.REVIEW_TEXT,
      });
    }
    return sendOk(res, { checked: true });
  } catch (e) {
    identifiers.log({ event: 'payment-check-failed', status: e?.status || null });
    // Never stops a payment because the check itself failed (logged)
    return sendOk(res, { checked: false });
  }
};

// ------------------------------------------------------------------ layer 5: the ID check

// Only a page of this site: the checkout page the buyer came from
const RETURN_PATH = /^\/l\/[A-Za-z0-9-]{1,200}\/[0-9a-f-]{36}\/checkout$/;

const idCheckStart = async (req, res, { env = process.env, transport } = {}) => {
  if (!isLayerOn('buyerIdCheck', env)) {
    return sendError(res, 'not-found');
  }
  const returnPath = `${req.body?.returnPath || ''}`;
  if (!RETURN_PATH.test(returnPath)) {
    return sendError(res, 'bad-request');
  }
  try {
    const who = await requireUser(req, res);
    if (!who || !idLimit(res, who.userId)) {
      return null;
    }
    const root = `${process.env.REACT_APP_MARKETPLACE_ROOT_URL || ''}`.replace(/\/$/, '');
    const result = await antiScamCheckout.startIdCheck({
      user: who.user,
      returnUrl: root ? `${root}${returnPath}` : null,
      env,
      transport,
    });
    return sendOk(res, result);
  } catch (e) {
    identifiers.log({ event: 'id-check-start-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// ------------------------------------------------------------------ admins

const adminStatus = async (req, res, { env = process.env, transport } = {}) => {
  try {
    const who = await requireUser(req, res, { admin: true });
    if (!who || !adminLimit(res, who.userId)) {
      return null;
    }
    const layers = layersStatus(env);
    let list = null;
    let reviews = [];
    if (layers.burnerBlock.on) {
      try {
        list = await identifiers.listCounts({ env, transport });
        reviews = await identifiers.readReviews({ env, transport });
      } catch (e) {
        identifiers.log({ event: 'admin-read-failed', status: e?.status || null });
      }
    }
    return sendOk(res, { layers, list, reviews });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = { weight, returnLabel, checkPayment, idCheckStart, adminStatus, RETURN_PATH };
