/**
 * CapeSwap seller reliability, Build 1: the owner's late-shipping tools on /admin.
 *
 * GET  /api/capeswap/admin/late-shipping?q=<an order or shop link, or its ID>
 *      The seller's late orders, their cancelled orders, and their pause.
 * POST /api/capeswap/admin/late-shipping/order { transactionId, action }
 *      action: 'remove'        take one late mark away by hand (a mistake or a real emergency)
 *              'restore'       count it again
 *              'seller-cancel' the order was cancelled because the seller asked: it counts late
 *              'undo-seller-cancel'
 * POST /api/capeswap/admin/late-shipping/lift { sellerId }
 *      ends a pause now and opens the listings it closed
 *
 * Only for admins (ADMIN_USER_IDS / ADMIN_EMAILS). 404 while Build 1 is off. After each change
 * the seller is counted again at once, so their shop shows the new number.
 *
 * Nothing here charges, holds or refunds anything, or changes an order's step.
 */
const core = require('../../src/util/capeswapLateShippingCore');
const configSellerReliability = require('../../src/config/configSellerReliability');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { idOf } = require('../api-util/capeswapFirsts/integration');
const { isReliabilityOn } = require('../api-util/capeswapSellerReliability/switches');
const { countOptions, liftPause } = require('../api-util/capeswapSellerReliability/lateShipping');
const { orderNumberOf } = require('../api-util/capeswapSellerReliability/emails');
const {
  recountSeller,
  fetchSellerOrders,
} = require('../api-util/capeswapSellerStats/recountSeller');
const statsSettings = require('../api-util/capeswapSellerStats/settings');
const { createStripeIdentity } = require('../api-util/capeswapSellerStats/stripeIdentity');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const rateLimit = createUserLimit({ perMinute: 30, perDay: 1000 });
const UUID_IN_TEXT = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const CANCEL_TRANSITIONS = ['transition/cancel', 'transition/auto-cancel'];
const ORDER_ACTIONS = ['remove', 'restore', 'seller-cancel', 'undo-seller-cancel'];
const SHOWN_ORDERS = 50;

const rules = () => configSellerReliability.lateShipping || {};

const log = entry => {
  // What happened only. Never a person's details.
  console.log(`[capeswap-late-shipping-admin] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const recount = (client, sellerId, env) => {
  const stripeKey = statsSettings.stripeKey(env);
  const stripeIdentity = stripeKey ? createStripeIdentity({ key: stripeKey }) : null;
  return recountSeller(client, sellerId, { stripeIdentity });
};

const firstStep = (tx, names) =>
  (tx?.attributes?.transitions || []).find(s => names.includes(s?.transition)) || null;

/**
 * What the admin card shows about one seller.
 */
const sellerView = async ({ client, sellerId, focusOrderId, env, now }) => {
  const user = (await client.get('users/show', { id: sellerId }))?.data;
  if (!user) {
    return null;
  }
  const profile = user.attributes?.profile || {};
  const { txs } = await fetchSellerOrders(client, sellerId);
  const options = countOptions(env, now);
  const result = core.lateShippingOf(txs, options);
  const lateIds = new Set(result.orders.map(o => o.id));
  const countedIds = new Set(result.counted.map(o => o.id));

  const late = result.orders.map(o => ({
    id: o.id,
    number: orderNumberOf(o.id),
    shipBy: o.shipByDay,
    reason: o.reason,
    removed: o.removed,
    counted: countedIds.has(o.id),
    sellerCancel: o.reason === 'seller-cancel',
  }));
  // Cancelled before the ship-by date, so not late: the owner can mark "seller asked to
  // cancel". Only orders the count can see (paid on or after the start day, shipped orders).
  const asSellerCancel = tx => ({
    ...tx,
    attributes: {
      ...tx.attributes,
      metadata: {
        ...(tx.attributes?.metadata || {}),
        [core.LATE_KEY]: { sellerCancel: { at: new Date(now).toISOString() } },
      },
    },
  });
  const cancelled = txs
    .filter(tx => !lateIds.has(idOf(tx.id)) && firstStep(tx, CANCEL_TRANSITIONS))
    .filter(tx => !!core.lateOrderOf(asSellerCancel(tx), options))
    .map(tx => ({
      id: idOf(tx.id),
      number: orderNumberOf(idOf(tx.id)),
      cancelledAt: firstStep(tx, CANCEL_TRANSITIONS).createdAt,
    }));

  const pause = core.pauseOf(profile.metadata);
  return {
    seller: {
      id: idOf(user.id),
      name: profile.displayName || '',
      late90: result.late90,
      pause: pause && core.isPausedNow(profile.metadata, now) ? pause : null,
      rules: {
        pauseAt: rules().pauseAt,
        endAt: rules().endAt,
        windowDays: rules().windowDays,
      },
    },
    late: late.slice(0, SHOWN_ORDERS),
    cancelled: cancelled.slice(0, SHOWN_ORDERS),
    focusOrderId: focusOrderId || null,
    countFrom: options.countFrom,
  };
};

/**
 * The seller behind an order or shop ID: { sellerId, focusOrderId } or null.
 */
const findSeller = async (client, id) => {
  try {
    const shown = await client.get('transactions/show', { id, include: 'provider' });
    const providerId = idOf(shown?.data?.relationships?.provider?.data?.id);
    if (providerId) {
      return { sellerId: providerId, focusOrderId: id };
    }
  } catch (e) {
    if (e?.status && e.status !== 404 && e.status !== 400) {
      throw e;
    }
  }
  try {
    const user = (await client.get('users/show', { id }))?.data;
    if (user) {
      return { sellerId: id, focusOrderId: null };
    }
  } catch (e) {
    if (e?.status && e.status !== 404 && e.status !== 400) {
      throw e;
    }
  }
  return null;
};

const start = async (req, res, env) => {
  if (!isReliabilityOn('lateShipping', env)) {
    sendError(res, 'not-found');
    return null;
  }
  const me = await requireUser(req, res, { admin: true });
  if (!me) {
    return null;
  }
  if (!rateLimit(res, me.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    sendError(res, 'setup-needed');
    return null;
  }
  return { me, client };
};

const lookup = async (req, res, { now = Date.now(), env = process.env } = {}) => {
  const ready = await start(req, res, env);
  if (!ready) {
    return null;
  }
  const match = `${req.query?.q || ''}`.slice(0, 300).match(UUID_IN_TEXT);
  if (!match) {
    return sendError(res, 'bad-request');
  }
  try {
    const found = await findSeller(ready.client, match[0].toLowerCase());
    if (!found) {
      return sendError(res, 'not-found');
    }
    const view = await sellerView({ client: ready.client, ...found, env, now });
    return view ? sendOk(res, view) : sendError(res, 'not-found');
  } catch (e) {
    log({ event: 'lookup-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

const changeOrder = async (req, res, { now = Date.now(), env = process.env } = {}) => {
  const ready = await start(req, res, env);
  if (!ready) {
    return null;
  }
  const { transactionId, action } = req.body || {};
  if (!isUuid(transactionId) || !ORDER_ACTIONS.includes(action)) {
    return sendError(res, 'bad-request');
  }
  const { client } = ready;
  try {
    const shown = await client.get('transactions/show', { id: transactionId, include: 'provider' });
    const tx = shown?.data;
    const sellerId = idOf(tx?.relationships?.provider?.data?.id);
    if (!tx || !sellerId) {
      return sendError(res, 'not-found');
    }
    const isCancelled = !!firstStep(tx, CANCEL_TRANSITIONS);
    if (action === 'seller-cancel' && !isCancelled) {
      return sendError(res, 'conflict');
    }
    const at = new Date(now).toISOString();
    const saved = tx.attributes?.metadata?.[core.LATE_KEY] || {};
    const changes = {
      remove: { removed: { at } },
      restore: { removed: null },
      'seller-cancel': { sellerCancel: { at } },
      'undo-seller-cancel': { sellerCancel: null },
    }[action];
    const next = Object.entries({ ...saved, ...changes }).reduce(
      (acc, [k, v]) => (v == null ? acc : { ...acc, [k]: v }),
      {}
    );
    await client.post('transactions/update_metadata', {
      id: transactionId,
      metadata: { [core.LATE_KEY]: Object.keys(next).length > 0 ? next : null },
    });
    log({ event: action });
    await recount(client, sellerId, env);
    const view = await sellerView({ client, sellerId, focusOrderId: transactionId, env, now });
    return sendOk(res, view || {});
  } catch (e) {
    log({ event: 'change-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

const lift = async (req, res, { now = Date.now(), env = process.env } = {}) => {
  const ready = await start(req, res, env);
  if (!ready) {
    return null;
  }
  const { sellerId } = req.body || {};
  if (!isUuid(sellerId)) {
    return sendError(res, 'bad-request');
  }
  const { client } = ready;
  try {
    const reopened = await liftPause({ client, sellerId });
    await recount(client, sellerId, env);
    const view = await sellerView({ client, sellerId, env, now });
    return sendOk(res, { ...(view || {}), reopened });
  } catch (e) {
    log({ event: 'lift-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

module.exports = { lookup, changeOrder, lift, sellerView };
