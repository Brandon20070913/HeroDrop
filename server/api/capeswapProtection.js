/**
 * CapeSwap protection suite: its routes.
 *
 * The buyer or the seller of an order:
 *   POST /api/capeswap/protection/delivery-lock { transactionId, wanted }
 *        Asks for a signature at delivery, on an order where it isn't required, before its label
 *        is bought. Only the person who asked can take it back. 404 while PROTECT_DELIVERY_LOCK
 *        is off.
 *
 * Admins only (ADMIN_USER_IDS, checked here for every request):
 *   GET  /api/capeswap/admin/protection
 *        What waits for a person: bank disputes, returns whose weight or factory stamp doesn't
 *        match, and which parts of the suite run with which numbers.
 *   GET  /api/capeswap/admin/protection/dispute?transactionId=...
 *        One order's evidence pack: Stripe's text fields and what is in each file.
 *   GET  /api/capeswap/admin/protection/dispute-file?transactionId=...&name=...
 *        One file of the pack: receipt, shipping, messages, return (PDF), or record (JSON: every
 *        entry of the order's record).
 *   POST /api/capeswap/admin/protection/dispute-send { transactionId, submit }
 *        Puts the pack on the dispute at Stripe. submit false: a draft that can still change.
 *        submit true: sent to the bank, once and for good (the page asks first).
 *   POST /api/capeswap/admin/protection/own-label { transactionId, allow }
 *        Lets one order ship without a CapeSwap label (a box the label company has no price
 *        for), or takes that back.
 *
 * Admins only, and 404 while PROTECT_BAN_GRAPH is off:
 *   GET  /api/capeswap/admin/protection/bans
 *        The banned accounts, how much is remembered (counts only), and the accounts that
 *        matched one: stopped at a checkout, a payment, a shipment, a listing or at signup.
 *   POST /api/capeswap/admin/protection/ban { account, reason, note }
 *        Bans an account (its id, or its profile link) and remembers it.
 *   POST /api/capeswap/admin/protection/unban { userId }
 *   POST /api/capeswap/admin/protection/let-through { userId, clear }
 *        An account that only shares something with a banned one may go on, or no longer.
 */
const suite = require('../../src/config/configProtectionSuite');
const orderCore = require('../../src/util/capeswapOrderProtectionCore');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const orders = require('../api-util/capeswapClaims/orders');
const claimsCore = require('../../src/util/capeswapClaimsCore');
const { labelOf } = require('../../src/util/capeswapLabelsCore');
const { PAID_STEPS } = require('../../src/util/capeswapOffersCore');
const lock = require('../api-util/capeswapProtection/deliveryLock');
const {
  isProtectionOn,
  numbersNow,
  protectionStatus,
} = require('../api-util/capeswapProtection/settings');
const chargebacks = require('../api-util/capeswapProtection/chargebacks');
const vault = require('../api-util/capeswapProtection/vault');
const bans = require('../api-util/capeswapProtection/bans');
const radar = require('../api-util/capeswapProtection/radar');
const identifiers = require('../api-util/capeswapAntiScam/identifiers');
const pack = require('../api-util/capeswapProtection/evidencePack');
const stripe = require('../api-util/capeswapProtection/stripeDisputes');
const { openClaimOrders } = require('../api-util/capeswapProtection/reviewLists');
const {
  createUserLimit,
  isUuid,
  requireUser,
  send,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const limit = createUserLimit({ perMinute: 30, perDay: 1000 });
const sendLimit = createUserLimit({ perMinute: 3, perDay: 50 });
const FILES = Object.keys(pack.DOCS);

const log = entry => {
  // What happened only. Never a person, an order or an amount.
  console.log(`[capeswap-protection] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/** The signed-in admin and the Integration API, or null after an answer was sent. */
const adminStart = async (req, res, limiter = limit) => {
  const client = getIntegrationClient();
  if (!client) {
    sendError(res, 'setup-needed');
    return null;
  }
  const who = await requireUser(req, res, { admin: true });
  return who && limiter(res, who.userId) ? { client, who } : null;
};

const adminReview = async (req, res, { env = process.env, transport } = {}) => {
  try {
    const ready = await adminStart(req, res);
    if (!ready) {
      return null;
    }
    const [disputes, claims] = await Promise.all([
      chargebacks.readDisputes({ env, transport }),
      openClaimOrders(ready.client, env, { transport }),
    ]);
    return sendOk(res, {
      parts: protectionStatus(env),
      numbers: numbersNow(env),
      canSendDisputes: !!stripe.disputesKeyOf(env),
      disputes: [...disputes].reverse().map(({ paymentIntentId, eventAt, emailed, ...d }) => ({
        ...d,
        stage: orderCore.chargebackStage({ [suite.chargeback.key]: d }),
      })),
      ...claims,
    });
  } catch (e) {
    log({ event: 'review-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

/** One order with its record, or null after an answer was sent. */
const orderRecord = async (req, res, { transactionId, env, transport, limiter }) => {
  if (!isUuid(transactionId)) {
    sendError(res, 'bad-request');
    return null;
  }
  const ready = await adminStart(req, res, limiter);
  if (!ready) {
    return null;
  }
  const order = await orders.loadOrder(ready.client, transactionId);
  if (!order) {
    sendError(res, 'not-found');
    return null;
  }
  const record = await pack.recordOf({ client: ready.client, order, env, transport });
  return { ...ready, order, record };
};

const disputePack = async (req, res, { env = process.env, transport } = {}) => {
  const transactionId = `${req.query?.transactionId || ''}`;
  try {
    const ready = await orderRecord(req, res, { transactionId, env, transport });
    if (!ready) {
      return null;
    }
    const { order, record } = ready;
    const { files, leftOut } = await pack.evidenceFiles(record, transactionId, { env, transport });
    const metadata = orders.metadataOf(order.tx);
    const dispute = await chargebacks.disputeOfOrder(metadata, { env, transport });
    return sendOk(res, {
      transactionId,
      title: record.listing?.title || order.listing?.attributes?.title || '',
      dispute: orders.evidenceOf({ ...order, dispute }, 'admin', env).chargeback,
      record: {
        source: record.source,
        entries: record.entries,
        intact: record.intact,
        problem: record.problem,
      },
      texts: pack.evidenceTexts(record, transactionId),
      files: files.map(({ name, title, pages, bytes }) => ({
        name,
        title,
        pages,
        bytes: bytes.length,
      })),
      leftOut,
      canSend: !!stripe.disputesKeyOf(env),
    });
  } catch (e) {
    log({ event: 'pack-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

const disputeFile = async (req, res, { env = process.env, transport } = {}) => {
  const transactionId = `${req.query?.transactionId || ''}`;
  const name = `${req.query?.name || ''}`;
  if (![...FILES, 'record'].includes(name)) {
    return sendError(res, 'bad-request');
  }
  try {
    const ready = await orderRecord(req, res, { transactionId, env, transport });
    if (!ready) {
      return null;
    }
    const isRecord = name === 'record';
    let body = null;
    if (isRecord) {
      const metadata = orders.metadataOf(ready.order.tx);
      const read = await vault.readVault({ transactionId, metadata, env, transport });
      body = Buffer.from(JSON.stringify({ transactionId, ...read }, null, 2));
    } else {
      const { files } = await pack.evidenceFiles(ready.record, transactionId, { env, transport });
      body = files.find(f => f.name === name)?.bytes || null;
    }
    if (!body) {
      return sendError(res, 'not-found');
    }
    res.set({
      'Content-Type': isRecord ? 'application/json' : 'application/pdf',
      'Content-Disposition': `attachment; filename="capeswap-${transactionId.slice(0, 8)}-${name}.${
        isRecord ? 'json' : 'pdf'
      }"`,
      'Cache-Control': 'private, no-store',
    });
    return res.status(200).send(body);
  } catch (e) {
    log({ event: 'file-failed', name, status: e?.status || null });
    return sendError(res, 'failed');
  }
};

/**
 * Phase 3.2: the buyer or the seller asks for a signature at delivery.
 */
const deliveryLock = async (req, res, { env = process.env } = {}) => {
  if (!isProtectionOn('deliveryLock', env)) {
    return sendError(res, 'not-found');
  }
  const { transactionId, wanted } = req.body || {};
  if (!isUuid(transactionId) || typeof wanted !== 'boolean') {
    return sendError(res, 'bad-request');
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  try {
    const who = await requireUser(req, res);
    if (!who || !limit(res, who.userId)) {
      return null;
    }
    const order = await orders.loadOrder(client, transactionId);
    const role = order ? orders.roleOf(order, who) : null;
    if (![claimsCore.CUSTOMER, claimsCore.PROVIDER].includes(role)) {
      return sendError(res, 'not-found');
    }
    const { tx } = order;
    if (!PAID_STEPS.includes(tx.attributes?.lastTransition) || labelOf(orders.metadataOf(tx))) {
      return send(res, 409, { ok: false, error: 'conflict', reason: 'not-open' });
    }
    const result = await lock.setWanted({ client, tx, role, wanted, env });
    if (result.problem) {
      return send(res, 409, { ok: false, error: 'conflict', reason: result.problem });
    }
    log({ event: 'delivery-lock', wanted, by: role });
    return sendOk(res, { saved: result.saved });
  } catch (e) {
    log({ event: 'delivery-lock-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

/**
 * Phase 3.1: an admin lets one order ship on another label.
 */
const ownLabel = async (req, res) => {
  const { transactionId, allow } = req.body || {};
  if (!isUuid(transactionId) || typeof allow !== 'boolean') {
    return sendError(res, 'bad-request');
  }
  try {
    const ready = await adminStart(req, res);
    if (!ready) {
      return null;
    }
    const order = await orders.loadOrder(ready.client, transactionId);
    if (!order) {
      return sendError(res, 'not-found');
    }
    if (!PAID_STEPS.includes(order.tx.attributes?.lastTransition)) {
      return send(res, 409, { ok: false, error: 'conflict', reason: 'not-open' });
    }
    await orders.writeMetadata(ready.client, transactionId, {
      [suite.labelsOnly.allowedKey]: allow ? { at: new Date().toISOString(), by: 'admin' } : null,
    });
    log({ event: 'own-label', allow });
    return sendOk(res, { title: order.listing?.attributes?.title || '' });
  } catch (e) {
    log({ event: 'own-label-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// ---------------------------------------------------------------- 4.1 bans

const MAX_MATCHES = 50;
const nameOf = user => user?.attributes?.profile?.displayName || null;

const namesOf = async (client, ids) => {
  const names = {};
  const wanted = [...new Set(ids)].slice(0, 100);
  // A few at a time: Sharetribe counts requests
  for (let i = 0; i < wanted.length; i += 10) {
    await Promise.all(
      wanted.slice(i, i + 10).map(async id => {
        try {
          names[id] = nameOf((await client.get('users/show', { id }))?.data);
        } catch (e) {
          names[id] = null; // (a deleted account)
        }
      })
    );
  }
  return names;
};

const adminBans = async (req, res, { env = process.env, transport } = {}) => {
  if (!bans.isOn(env)) {
    return sendError(res, 'not-found');
  }
  try {
    const ready = await adminStart(req, res);
    if (!ready) {
      return null;
    }
    const [all, reviews, counts, list] = await Promise.all([
      bans.readBans({ env, transport }),
      identifiers.readReviews({ env, transport }),
      identifiers.listCounts({ env, transport }),
      identifiers.readList({ env, transport }),
    ]);
    const banned = [...all].reverse().filter(bans.isOpen);
    // One line for each account: its newest stop, and how often
    const matches = [
      ...reviews
        .filter(r => r.buyerId)
        .reduce((byId, r) => {
          const seen = byId.get(r.buyerId);
          return byId.set(
            r.buyerId,
            seen ? { ...seen, times: seen.times + 1 } : { ...r, times: 1 }
          );
        }, new Map())
        .values(),
    ].slice(0, MAX_MATCHES);
    const names = await namesOf(ready.client, [
      ...banned.map(b => b.userId),
      ...matches.map(m => m.buyerId),
    ]);
    return sendOk(res, {
      canPush: !!radar.keyOf(env),
      counts,
      bans: banned.map(({ radar: pushed, ...b }) => ({
        ...b,
        name: names[b.userId],
        radar: { done: !!pushed?.done, reason: pushed?.reason || null },
      })),
      matches: matches.map(({ buyerId, ...m }) => ({
        ...m,
        userId: buyerId,
        name: names[buyerId],
        cleared: !!list.cleared[buyerId],
      })),
    });
  } catch (e) {
    log({ event: 'bans-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

/** One change to the bans, the same way every time: on, an admin, a real account. */
const banRoute = (event, change) => async (req, res, options = {}) => {
  const { env = process.env } = options;
  if (!bans.isOn(env)) {
    return sendError(res, 'not-found');
  }
  // An id, or a link with one in it (/u/<id>)
  const text = `${req.body?.account || req.body?.userId || ''}`;
  const userId = (text.match(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i) || [])[0]?.toLowerCase();
  if (!userId) {
    return sendError(res, 'bad-request');
  }
  try {
    const ready = await adminStart(req, res);
    if (!ready) {
      return null;
    }
    return await change({ ...ready, req, res, userId, ...options, env });
  } catch (e) {
    log({ event: `${event}-failed`, status: e?.status || null });
    return sendError(res, 'failed');
  }
};

const ban = banRoute('ban', async ({ client, who, req, res, userId, ...options }) => {
  // Nobody bans themself by accident
  if (userId === who.userId) {
    return send(res, 409, { ok: false, error: 'conflict', reason: 'own-account' });
  }
  const { reason, note } = req.body || {};
  const result = await bans.banAccount({
    client,
    userId,
    reason,
    note,
    by: who.userId,
    ...options,
  });
  if (result.problem) {
    return sendError(res, result.problem === 'not-found' ? 'not-found' : 'bad-request');
  }
  const { kinds, listings, radar: pushed } = result.ban;
  return sendOk(res, { kinds, listings, radar: { done: pushed.done, reason: pushed.reason } });
});

const unban = banRoute(
  'unban',
  async ({ res, userId, env, transport, stripe: stripeTransport }) => {
    const result = await bans.liftBan({ userId, env, transport, stripe: stripeTransport });
    return result.lifted
      ? sendOk(res, { radarLeft: result.radarLeft })
      : sendError(res, 'not-found');
  }
);

const letThrough = banRoute('let-through', async ({ req, res, userId, env, transport }) => {
  await bans.clearAccount({ userId, clear: req.body?.clear === true, env, transport });
  return sendOk(res);
});

const sending = new Set();

const disputeSend = async (req, res, { env = process.env, transport, stripeTransport } = {}) => {
  const transactionId = `${req.body?.transactionId || ''}`;
  const submit = req.body?.submit === true;
  const key = stripe.disputesKeyOf(env);
  if (!key) {
    return sendError(res, 'setup-needed');
  }
  if (sending.has(transactionId)) {
    return send(res, 409, { ok: false, error: 'conflict', reason: 'in-progress' });
  }
  sending.add(transactionId);
  try {
    const ready = await orderRecord(req, res, {
      transactionId,
      env,
      transport,
      limiter: sendLimit,
    });
    if (!ready) {
      return null;
    }
    const { order, record } = ready;
    const metadata = orders.metadataOf(order.tx);
    const saved = orderCore.chargebackOf(metadata);
    const details = await chargebacks.disputeOfOrder(metadata, { env, transport });
    if (!saved || !orderCore.NEEDS_ANSWER.includes(saved.status) || details?.sent?.submitted) {
      return send(res, 409, { ok: false, error: 'conflict', reason: 'not-open' });
    }
    const { files } = await pack.evidenceFiles(record, transactionId, { env, transport });
    const evidence = pack.evidenceTexts(record, transactionId);
    for (const file of files) {
      evidence[file.field] = await stripe.uploadEvidenceFile({
        key,
        name: `capeswap-${file.name}`,
        bytes: file.bytes,
        transport: stripeTransport,
      });
    }
    await stripe.updateDispute({
      key,
      disputeId: saved.id,
      evidence,
      submit,
      transport: stripeTransport,
    });
    const sent = { at: new Date().toISOString(), submitted: submit, by: ready.who.userId };
    await chargebacks.noteSent({ disputeId: saved.id, sent, env, transport });
    log({ event: submit ? 'evidence-submitted' : 'evidence-drafted', files: files.length });
    return sendOk(res, { sent });
  } catch (e) {
    log({ event: 'send-failed', status: e?.status || null, code: e?.code || null });
    return sendError(res, 'failed', { reason: e?.status ? 'stripe-refused' : null });
  } finally {
    sending.delete(transactionId);
  }
};

module.exports = {
  adminReview,
  disputePack,
  disputeFile,
  disputeSend,
  deliveryLock,
  ownLabel,
  adminBans,
  ban,
  unban,
  letThrough,
  adminStart,
  log,
};
