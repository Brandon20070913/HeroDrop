/**
 * CapeSwap "the new 12 features", 10: the buyer pause tools on /admin/review.
 *
 * GET  /api/capeswap/admin/buyer-pause?q=<an order or member link, or its ID>
 *      The buyer, their marks, their count and their pause (and the order, when an order was
 *      looked up).
 * GET  /api/capeswap/admin/buyer-pause/recent
 *      Recent cancelled orders and orders with a claim (the newest 200 orders are read), and the
 *      buyers marked on them with their count and pause.
 * POST /api/capeswap/admin/buyer-pause/order { transactionId, action }
 *      action: 'mark' the order is a failed deal: CapeSwap cancelled it because the buyer was
 *                     at fault. Only an order that was cancelled or got a claim.
 *              'undo' take a mistaken mark away
 * POST /api/capeswap/admin/buyer-pause/lift { buyerId }
 *      "Turn buying back on" for a buyer paused until they contact CapeSwap. The marks stay.
 *
 * Only for admins (ADMIN_USER_IDS / ADMIN_EMAILS). 404 while the feature is off
 * (NEW12_BUYER_PAUSE_ENABLED). The marks are saved on the orders' metadata with the Integration
 * API (src/util/capeswapBuyerPauseCore.js). Nothing here charges, refunds or emails anyone, or
 * changes an order's step.
 */
const core = require('../../src/util/capeswapBuyerPauseCore');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { idOf } = require('../api-util/capeswapFirsts/integration');
const { includedLookup } = require('../api-util/capeswapReview/listingScan');
const { isNew12On } = require('../api-util/capeswapNew12/switches');
const { fetchBuyerOrders } = require('../api-util/capeswapNew12/buyerPause');
const { syncBuyer } = require('../api-util/capeswapAntiScam/identifiers');
const bans = require('../api-util/capeswapProtection/bans');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const rateLimit = createUserLimit({ perMinute: 30, perDay: 1000 });
const UUID_IN_TEXT = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const ORDER_ACTIONS = ['mark', 'undo'];
const SHOWN_MARKS = 50;
const RECENT_PAGES = 2;
const RECENT_SHOWN = 30;
const RECENT_BUYERS = 10;
const RECENT_CACHE_MS = 60 * 1000;

let recentCache = null; // { at, value }

const log = entry => {
  // What happened only. Never a person or an order.
  console.log(`[capeswap-buyer-pause-admin] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const orderNumberOf = id =>
  typeof id === 'string' && id.length >= 8 ? id.slice(0, 8).toUpperCase() : '';

const nameOf = user => `${user?.attributes?.profile?.displayName || ''}`.slice(0, 60);
const titleOf = listing => `${listing?.attributes?.title || ''}`.slice(0, 120);

// An order as if `note` were already saved on it (a read right after a write may be older)
const withNote = (tx, note) => ({
  ...tx,
  attributes: {
    ...(tx?.attributes || {}),
    metadata: { ...(tx?.attributes?.metadata || {}), [core.FAULT_KEY]: note },
  },
});

const pauseOut = state => ({
  count: state.count,
  state: state.state,
  until: state.until,
  liftedAt: state.liftedAt,
});

const orderOut = (tx, lookup) => {
  const id = idOf(tx?.id);
  const listingId = idOf(tx?.relationships?.listing?.data?.id);
  const happened = core.whatHappenedOf(tx);
  const note = core.faultNoteOf(tx?.attributes?.metadata);
  return {
    id,
    number: orderNumberOf(id),
    title: titleOf(listingId && lookup ? lookup.get(`listing/${listingId}`) : null),
    what: happened?.what || null,
    whatAt: happened?.at || null,
    markedAt: note.markedAt,
    canMark: core.canMarkOrder(tx),
  };
};

/**
 * What the admin card shows about one buyer.
 *
 * @param {Object} params
 * @param {Object} params.client
 * @param {string} params.buyerId
 * @param {Object?} params.focusTx the order that was looked up or changed
 * @param {Object?} params.written { [orderId]: note } just saved (null: key taken away)
 * @param {number} params.now
 */
const buyerView = async ({ client, buyerId, focusTx = null, written = {}, now }) => {
  const user = (await client.get('users/show', { id: buyerId }))?.data;
  if (!user) {
    return null;
  }
  const { txs: read, included } = await fetchBuyerOrders(client, buyerId, { include: 'listing' });
  const txs = read.map(tx => {
    const id = idOf(tx.id);
    return id in written ? withNote(tx, written[id]) : tx;
  });
  const lookup = includedLookup(included);
  const state = core.pauseStateOf(core.notesOfOrders(txs), { now });
  const marks = txs
    .map(tx => orderOut(tx, lookup))
    .filter(o => o.markedAt)
    .sort((a, b) => Date.parse(b.markedAt) - Date.parse(a.markedAt));
  const focusId = idOf(focusTx?.id);
  const focusRead = focusId ? txs.find(tx => idOf(tx.id) === focusId) : null;
  return {
    buyer: { id: idOf(user.id), name: nameOf(user), ...pauseOut(state) },
    marks: marks.slice(0, SHOWN_MARKS),
    focusOrder: focusId ? orderOut(focusRead || focusTx, lookup) : null,
    rules: core.rulesOf(),
  };
};

/**
 * The buyer behind an order or member ID: { buyerId, focusTx } or null.
 */
const findBuyer = async (client, id) => {
  try {
    const shown = await client.get('transactions/show', { id, include: 'customer,listing' });
    const tx = shown?.data;
    const buyerId = idOf(tx?.relationships?.customer?.data?.id);
    if (buyerId) {
      return { buyerId, focusTx: tx };
    }
  } catch (e) {
    if (e?.status && e.status !== 404 && e.status !== 400) {
      throw e;
    }
  }
  try {
    const user = (await client.get('users/show', { id }))?.data;
    if (user) {
      return { buyerId: id, focusTx: null };
    }
  } catch (e) {
    if (e?.status && e.status !== 404 && e.status !== 400) {
      throw e;
    }
  }
  return null;
};

const start = async (req, res, env) => {
  if (!isNew12On('buyerPause', env)) {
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
    const found = await findBuyer(ready.client, match[0].toLowerCase());
    if (!found) {
      return sendError(res, 'not-found');
    }
    const view = await buyerView({ client: ready.client, ...found, now });
    return view ? sendOk(res, view) : sendError(res, 'not-found');
  } catch (e) {
    log({ event: 'lookup-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

const recentValue = async (client, now) => {
  const txs = [];
  const included = [];
  for (let page = 1; page <= RECENT_PAGES; page += 1) {
    const res = await client.get('transactions/query', {
      include: 'customer,listing',
      perPage: 100,
      page,
    });
    (res?.data || []).forEach(tx => txs.push(tx));
    (res?.included || []).forEach(r => included.push(r));
    const totalPages = res?.meta?.totalPages || 1;
    if (page >= totalPages || (res?.data || []).length === 0) {
      break;
    }
  }
  const found = includedLookup(included);
  const buyerOf = tx => idOf(tx?.relationships?.customer?.data?.id);
  const orders = txs
    .filter(tx => core.canMarkOrder(tx) || core.faultNoteOf(tx.attributes?.metadata).markedAt)
    .map(tx => ({
      ...orderOut(tx, found),
      buyerId: buyerOf(tx),
      buyerName: nameOf(found.get(`user/${buyerOf(tx)}`)),
    }))
    .sort((a, b) => (Date.parse(b.whatAt) || 0) - (Date.parse(a.whatAt) || 0))
    .slice(0, RECENT_SHOWN);

  // The buyers marked on these orders, each counted over all their orders
  const markedIds = [
    ...new Set(
      txs
        .filter(tx => core.faultNoteOf(tx.attributes?.metadata).markedAt)
        .map(buyerOf)
        .filter(Boolean)
    ),
  ].slice(0, RECENT_BUYERS);
  const buyers = [];
  for (const buyerId of markedIds) {
    const { txs: theirs } = await fetchBuyerOrders(client, buyerId);
    const state = core.pauseStateOf(core.notesOfOrders(theirs), { now });
    buyers.push({ id: buyerId, name: nameOf(found.get(`user/${buyerId}`)), ...pauseOut(state) });
  }
  return { orders, buyers, rules: core.rulesOf() };
};

const recent = async (req, res, { now = Date.now(), env = process.env } = {}) => {
  const ready = await start(req, res, env);
  if (!ready) {
    return null;
  }
  try {
    const fresh = req.query?.fresh === '1';
    if (!fresh && recentCache && now - recentCache.at < RECENT_CACHE_MS) {
      return sendOk(res, recentCache.value);
    }
    const value = await recentValue(ready.client, now);
    recentCache = { at: now, value };
    return sendOk(res, value);
  } catch (e) {
    log({ event: 'recent-failed', status: e?.status || null });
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
    const shown = await client.get('transactions/show', {
      id: transactionId,
      include: 'customer,listing',
    });
    const tx = shown?.data;
    const buyerId = idOf(tx?.relationships?.customer?.data?.id);
    if (!tx || !buyerId) {
      return sendError(res, 'not-found');
    }
    const note = core.faultNoteOf(tx.attributes?.metadata);
    if (action === 'mark' && !note.markedAt && !core.canMarkOrder(tx)) {
      return sendError(res, 'conflict');
    }
    const next = core.nextNote(note, action, new Date(now).toISOString());
    await client.post('transactions/update_metadata', {
      id: transactionId,
      metadata: { [core.FAULT_KEY]: next },
    });
    recentCache = null;
    log({ event: action });
    // Anti-scam layer 3: the banned list follows the pause (off while ANTI_SCAM_BURNER_BLOCK is)
    syncBuyer({ client, buyerId, written: { [transactionId]: next } });
    const view = await buyerView({
      client,
      buyerId,
      focusTx: withNote(tx, next),
      written: { [transactionId]: next },
      now,
    });
    return view ? sendOk(res, view) : sendError(res, 'not-found');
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
  const { buyerId } = req.body || {};
  if (!isUuid(buyerId)) {
    return sendError(res, 'bad-request');
  }
  const { client } = ready;
  try {
    const { txs } = await fetchBuyerOrders(client, buyerId);
    const notes = core.notesOfOrders(txs);
    const state = core.pauseStateOf(notes, { now });
    if (state.state !== core.STATE_UNTIL_CONTACT) {
      return sendError(res, 'conflict');
    }
    // Kept on the buyer's newest marked order
    const newest = notes
      .filter(n => n.markedAt)
      .sort((a, b) => Date.parse(b.markedAt) - Date.parse(a.markedAt))[0];
    const next = core.nextNote(newest, 'lift', new Date(now).toISOString());
    await client.post('transactions/update_metadata', {
      id: newest.id,
      metadata: { [core.FAULT_KEY]: next },
    });
    recentCache = null;
    log({ event: 'lift' });
    // Anti-scam layer 3: a lifted buyer is taken off the banned list
    syncBuyer({ client, buyerId, written: { [newest.id]: next } });
    // Protection suite 4.1: and the ban its claim made (an admin's own ban stays)
    bans.liftAfterClaim({ userId: buyerId });
    const view = await buyerView({ client, buyerId, written: { [newest.id]: next }, now });
    return view ? sendOk(res, view) : sendError(res, 'not-found');
  } catch (e) {
    log({ event: 'lift-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// Tests only
const clearCacheForTests = () => {
  recentCache = null;
};

module.exports = { buyerView, changeOrder, clearCacheForTests, lift, lookup, recent };
