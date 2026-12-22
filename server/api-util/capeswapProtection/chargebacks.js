/**
 * CapeSwap protection suite, Phase 2.3: bank disputes (PROTECT_CHARGEBACKS).
 *
 * Stripe tells CapeSwap when a buyer's bank opens, changes or closes a dispute
 * (server/api/capeswapDisputeWebhook.js). One order can never be refunded twice:
 *
 *   1. A note is written on the order (metadata "capeswapChargeback": which dispute, and its
 *      status; the buyer and the seller can read it). From then on CapeSwap's server runs no
 *      claim step, no refund and no shipping step on it (orderGuards.js), until the bank decided
 *      for CapeSwap.
 *   2. The seller's payout is held: an order that was shipped or delivered moves to "disputed",
 *      where nothing is paid out by itself. An order that isn't shipped yet, or already has a
 *      claim, stays where it is.
 *   3. The owner gets an email with the date Stripe needs the answer by.
 *
 * What this can't do: Sharetribe's own timers keep running (nextTimerOf in
 * capeswapOrderProtectionCore.js says what comes next, and the review page shows it). Stopping
 * those needs the process version prepared in ext/protection-suite, which waits for the
 * developer review.
 *
 * Everything else about a dispute (the reason, the amount, the date, what was sent to the bank)
 * is in one private list, also for a dispute whose order can't be found.
 */
const crypto = require('crypto');
const suite = require('../../../src/config/configProtectionSuite');
const core = require('../../../src/util/capeswapOrderProtectionCore');
const storage = require('../capeswapFirsts/privateStorage');
const { idOf } = require('../capeswapFirsts/integration');
const { hasPrivateStorage } = require('../capeswapFirsts/switches');
const orders = require('../capeswapClaims/orders');
const { paymentIntentIdOf } = require('./orderSnapshot');
const { webhookSecretOf } = require('./settings');
const { orderOfPayment } = require('./vault');
const { sendDisputeEmail } = require('./ownerEmails');

const KEY = suite.chargeback.key;
const MAX_LIST = 500;
const PER_PAGE = 100;
const MAX_PAGES = 20;
// A payment can be disputed for months: orders this old are looked through
const LOOK_BACK_DAYS = 200;
const DAY_MS = 24 * 60 * 60 * 1000;
// How long a failed email makes Stripe send its notice again
const EMAIL_RETRY_MS = 60 * 60 * 1000;

const HOLD_STEPS = {
  [core.ORDER_STATES.DELIVERED]: 'transition/operator-dispute',
  [core.ORDER_STATES.CARRIER_DELIVERED]: 'transition/operator-dispute-after-carrier-delivered',
};

const log = entry => {
  // What happened only. Never a person, an amount or an ID.
  console.log(`[capeswap-dispute] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

// ---------------------------------------------------------------- the private list

// Named after the site's own Stripe secret, so staging and production never share a list
const listName = env =>
  `protection-disputes-${crypto
    .createHash('sha256')
    .update(`capeswap-disputes:${webhookSecretOf(env) || ''}`)
    .digest('hex')
    .slice(0, 12)}`;

const readDisputes = async ({ env = process.env, transport } = {}) => {
  if (!hasPrivateStorage(env) || !webhookSecretOf(env)) {
    return [];
  }
  const saved = await storage.getPrivateJson(listName(env), { env, transport });
  return Array.isArray(saved?.disputes) ? saved.disputes : [];
};

const saveInList = async (dispute, { env, transport }) => {
  if (!hasPrivateStorage(env)) {
    return;
  }
  const list = await readDisputes({ env, transport });
  const next = [...list.filter(d => d.id !== dispute.id), dispute].slice(-MAX_LIST);
  await storage.putPrivateJson(listName(env), { v: 1, disputes: next }, { env, transport });
};

// ---------------------------------------------------------------- which order

const findOrder = async ({ client, paymentIntentId, env, transport, now }) => {
  if (!/^pi_[A-Za-z0-9]{8,64}$/.test(`${paymentIntentId}`)) {
    return null;
  }
  if (hasPrivateStorage(env)) {
    const known = await orderOfPayment(paymentIntentId, { env, transport });
    if (known) {
      return known;
    }
  }
  // Paid before the order record was on: look through the orders, newest first
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await client.get('transactions/query', {
      processNames: 'default-purchase',
      createdAtStart: new Date(now - LOOK_BACK_DAYS * DAY_MS).toISOString(),
      perPage: PER_PAGE,
      page,
    });
    const found = (result?.data || []).find(tx => paymentIntentIdOf(tx) === paymentIntentId);
    if (found) {
      return idOf(found.id);
    }
    if (page >= (result?.meta?.totalPages || 1)) {
      break;
    }
  }
  return null;
};

// ---------------------------------------------------------------- one notice

const isoOf = seconds =>
  Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : null;

/**
 * The parts of Stripe's dispute that CapeSwap keeps.
 */
const disputeOf = event => {
  const d = event?.data?.object || {};
  return {
    id: /^(dp|du)_[A-Za-z0-9]{8,64}$/.test(`${d.id}`) ? d.id : null,
    // (a status Stripe adds later still counts as an open dispute, so it still freezes)
    status: /^[a-z_]{1,40}$/.test(`${d.status}`) ? d.status : null,
    reason: /^[a-z_]{1,60}$/.test(`${d.reason}`) ? d.reason : null,
    amount: Number.isInteger(d.amount) ? d.amount : null,
    currency: /^[a-z]{3}$/.test(`${d.currency}`) ? d.currency.toUpperCase() : null,
    openedAt: isoOf(d.created),
    dueBy: isoOf(d.evidence_details?.due_by),
    test: event?.livemode !== true,
    paymentIntentId:
      typeof d.payment_intent === 'string' ? d.payment_intent : d.payment_intent?.id || null,
  };
};

// One notice at a time: Stripe can send two about the same dispute within a second
let queue = Promise.resolve();
const oneAtATime = work => {
  const next = queue.then(work, work);
  queue = next.catch(() => null);
  return next;
};

/**
 * Holds the seller's payout of an order that was shipped or delivered. When the order moves on in
 * the same moment (the carrier's "delivered" comes in, say) it is tried once more from there.
 *
 * @returns {Promise<{ step: string|null, at: string, failed?: true }|null>} null: nothing to hold
 *   (not shipped yet, already in a claim, or finished)
 */
const holdPayout = async ({ client, transactionId, state, at }) => {
  let now = state;
  for (let tries = 0; tries < 2; tries += 1) {
    const step = HOLD_STEPS[now];
    if (!step) {
      return null;
    }
    try {
      await orders.runOperatorStep(client, transactionId, step);
      return { step, at };
    } catch (e) {
      if (e?.status !== 409) {
        throw e;
      }
      const order = await orders.loadOrder(client, transactionId);
      now = core.orderStateOf(order?.tx?.attributes?.lastTransition);
    }
  }
  return { step: null, at, failed: true };
};

/**
 * The owner's email, once for each status. "emailed" is noted only after it went out, so a
 * notice that Stripe sends again after a failure still leads to the email.
 *
 * @throws while the notice is fresh and the email service failed: Stripe then sends it again.
 *   After EMAIL_RETRY_MS that stops, or Stripe would switch the notices off.
 */
const tellOwner = async ({ record, order, env, transport, now, sender }) => {
  if (record.emailed === record.status) {
    return;
  }
  const result = await sendDisputeEmail({ dispute: record, order, env, sender });
  if (result?.sent) {
    await saveInList({ ...record, emailed: record.status }, { env, transport });
  } else if (result?.reason === 'failed' && now - record.eventAt * 1000 < EMAIL_RETRY_MS) {
    throw new Error('dispute-email-failed');
  }
};

/**
 * Handles one checked Stripe notice (charge.dispute.created, .updated or .closed).
 *
 * @returns {Promise<string>} what happened, for the log and the tests
 * @throws when Sharetribe, the storage or the email service can't be reached (Stripe then sends
 *   it again, and every step here can be done twice)
 */
const handleDispute = ({ event, client, env = process.env, transport, now = Date.now(), sender }) =>
  oneAtATime(async () => {
    const { paymentIntentId, ...dispute } = disputeOf(event);
    if (!dispute.id || !dispute.status) {
      return 'unreadable';
    }
    const eventAt = Number.isFinite(event.created) ? event.created : Math.floor(now / 1000);
    const at = new Date(now).toISOString();
    const known = (await readDisputes({ env, transport })).find(d => d.id === dispute.id);
    if (known && Number.isFinite(known.eventAt) && known.eventAt > eventAt) {
      return 'older-notice';
    }
    // The whole of it, for admins only
    const record = {
      ...known,
      ...dispute,
      openedAt: known?.openedAt || dispute.openedAt || at,
      dueBy: dispute.dueBy || known?.dueBy || null,
      paymentIntentId,
      eventAt,
      updatedAt: at,
    };
    const transactionId =
      known?.transactionId || (await findOrder({ client, paymentIntentId, env, transport, now }));
    const order = transactionId ? await orders.loadOrder(client, transactionId) : null;
    if (!order) {
      const lost = { ...record, transactionId: null };
      await saveInList(lost, { env, transport });
      await tellOwner({ record: lost, order: null, env, transport, now, sender });
      return 'no-order';
    }

    const saved = core.chargebackOf(orders.metadataOf(order.tx));
    if (saved?.id === dispute.id && Number.isFinite(saved.eventAt) && saved.eventAt > eventAt) {
      return 'older-notice';
    }
    const title = `${order.listing?.attributes?.title || ''}`.slice(0, 200);
    // Another dispute about the same order still freezes it: this one's end doesn't undo that
    const isOver = !core.isFrozenByChargeback({ [KEY]: { ...dispute, eventAt } });
    if (saved && saved.id !== dispute.id && isOver && core.isFrozenByChargeback({ [KEY]: saved })) {
      const second = { ...record, transactionId, title };
      await saveInList(second, { env, transport });
      await tellOwner({ record: second, order, env, transport, now, sender });
      return 'other-dispute-open';
    }
    const { lastTransition } = order.tx.attributes || {};
    const state = core.orderStateOf(lastTransition);
    const before = saved?.id === dispute.id ? saved : null;
    // On the order, which its buyer and seller can read: only what freezes it
    let note = {
      id: dispute.id,
      status: dispute.status,
      eventAt,
      updatedAt: at,
      // Where the order was when the dispute came: the claim that was frozen, if there was one
      stateBefore: before?.stateBefore || state || 'finished',
      // (held by an earlier try that couldn't write it down any more)
      ...(before && !before.hold && Object.values(HOLD_STEPS).includes(lastTransition)
        ? { hold: { step: lastTransition, at } }
        : before?.hold?.step
        ? { hold: before.hold }
        : {}),
    };
    // First the note that freezes everything, then the payout
    await orders.writeMetadata(client, transactionId, { [KEY]: note });

    const hold =
      core.isFrozenByChargeback({ [KEY]: note }) && !note.hold?.step
        ? await holdPayout({ client, transactionId, state, at })
        : null;
    if (hold) {
      note = { ...note, hold };
      await orders.writeMetadata(client, transactionId, { [KEY]: note });
    }
    const full = { ...record, ...note, transactionId, title };
    await saveInList(full, { env, transport });
    await tellOwner({ record: full, order, env, transport, now, sender });
    return `${core.chargebackStage({ [KEY]: note })}${hold?.step ? '-held' : ''}`;
  });

/**
 * The dispute that is noted on an order, with everything admins see of it, or null.
 *
 * @param {Object} metadata the order's metadata
 */
const disputeOfOrder = async (metadata, { env = process.env, transport } = {}) => {
  const id = core.chargebackOf(metadata)?.id;
  const list = id ? await readDisputes({ env, transport }) : [];
  return list.find(d => d.id === id) || null;
};

/**
 * Notes that the evidence was sent (or saved as a draft) at Stripe. It waits for its turn, like
 * the notices: Stripe answers a sent pack with a notice of its own within a second.
 */
const noteSent = ({ disputeId, sent, env = process.env, transport }) =>
  oneAtATime(async () => {
    const found = (await readDisputes({ env, transport })).find(d => d.id === disputeId);
    if (found) {
      await saveInList({ ...found, sent }, { env, transport });
    }
    return !!found;
  });

module.exports = {
  KEY,
  handleDispute,
  readDisputes,
  disputeOfOrder,
  noteSent,
  findOrder,
  disputeOf,
  log,
  listName,
};
