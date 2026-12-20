/**
 * CapeSwap Local pickup with a handoff code (22 features, 9): the server addresses.
 *
 *   GET  /api/capeswap/pickup/:id           what a pickup order's buyer or seller sees: the
 *                                           pickup address once the order is paid, the
 *                                           6-digit code (the buyer only), and whether the
 *                                           code entry is locked
 *   POST /api/capeswap/pickup/:id/confirm   the seller types the buyer's code. Right: the
 *                                           order moves on (handed over). Wrong: counted, and
 *                                           the 5th locks the order for an hour.
 *
 * Both answer 404 while the feature is off (requireFeature22 in server/apiRouter.js). The
 * order is read with the signed-in user's own access, so only its buyer and its seller get
 * an answer.
 */
const { types } = require('sharetribe-flex-sdk');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');
const pickup = require('../api-util/capeswapPickup/pickup');
const { getTrustedSdk } = require('../api-util/sdk');

const { UUID } = types;

const readLimit = createUserLimit({ perMinute: 30, perDay: 1000 });
const confirmLimit = createUserLimit({ perMinute: 6, perDay: 60 });

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

// One code check at a time per order, so two tries sent together are both counted
const queues = new Map();
const oneAtATime = (key, work) => {
  const result = (queues.get(key) || Promise.resolve()).then(work, work);
  const tail = result.catch(() => undefined);
  queues.set(key, tail);
  tail.then(() => {
    if (queues.get(key) === tail) {
      queues.delete(key);
    }
  });
  return result;
};

const loadOrder = async (sdk, id) => {
  const res = await sdk.transactions.show({ id: new UUID(id), include: ['listing'] });
  return res?.data?.data || null;
};

const roleOf = (transaction, userId) =>
  idOf(transaction?.relationships?.customer?.data?.id) === userId
    ? 'customer'
    : idOf(transaction?.relationships?.provider?.data?.id) === userId
    ? 'provider'
    : null;

const orderFor = async (req, res, limit) => {
  const { id } = req.params || {};
  if (!isUuid(id)) {
    sendError(res, 'bad-request');
    return null;
  }
  const who = await requireUser(req, res);
  if (!who || !limit(res, who.userId)) {
    return null;
  }
  let transaction = null;
  try {
    transaction = await loadOrder(who.sdk, id);
  } catch (e) {
    // Not this user's order, or no such order
    sendError(res, 'not-found');
    return null;
  }
  const role = roleOf(transaction, who.userId);
  if (!transaction || !role || !pickup.isPickupOrder(transaction)) {
    sendError(res, 'not-found');
    return null;
  }
  return { ...who, id, transaction, role };
};

const status = async (req, res) => {
  const order = await orderFor(req, res, readLimit);
  if (!order) {
    return null;
  }
  const { id, transaction, role } = order;
  const state = pickup.handoffState(transaction);
  const tries = pickup.triesOf(transaction.attributes?.metadata);
  const base = {
    role,
    state,
    locked: state === 'waiting' && tries.locked,
    minutesLeft: state === 'waiting' ? tries.minutesLeft : 0,
    ...(role === 'provider' && state === 'waiting' ? { triesLeft: tries.triesLeft } : {}),
    // Only the buyer is ever shown the code, and only while the handoff is still to come
    ...(role === 'customer' && state === 'waiting' ? { code: pickup.codeFor(id) } : {}),
  };
  if (state !== 'waiting' && state !== 'done') {
    return sendOk(res, base);
  }
  // The address is in the listing's private data: read with the server's own access
  const client = getIntegrationClient();
  const listingId = idOf(transaction.relationships?.listing?.data?.id);
  if (!client || !listingId) {
    return sendOk(res, { ...base, addressMissing: true });
  }
  try {
    const listing = (await client.get('listings/show', { id: listingId }))?.data;
    const address = pickup.addressOf(listing);
    return sendOk(res, {
      ...base,
      area: pickup.areaOf(listing),
      ...(address ? { address } : { addressMissing: true }),
    });
  } catch (e) {
    return sendOk(res, { ...base, addressMissing: true });
  }
};

const confirm = async (req, res) => {
  const { code } = req.body || {};
  if (typeof code !== 'string' || code.length > 20) {
    return sendError(res, 'bad-request');
  }
  const order = await orderFor(req, res, confirmLimit);
  if (!order) {
    return null;
  }
  const { id, role } = order;
  if (role !== 'provider') {
    return sendError(res, 'not-allowed');
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  try {
    return await oneAtATime(id, async () => {
      // The newest copy: another try may have been counted a moment ago
      const fresh = (await client.get('transactions/show', { id }))?.data;
      const state = pickup.handoffState(fresh);
      if (state === 'done') {
        return sendOk(res, { already: true });
      }
      if (state !== 'waiting') {
        return sendError(res, 'conflict', { reason: 'closed' });
      }
      const metadata = fresh.attributes?.metadata;
      const tries = pickup.triesOf(metadata);
      if (tries.locked) {
        return sendError(res, 'conflict', { reason: 'locked', minutesLeft: tries.minutesLeft });
      }
      if (!pickup.isRightCode(code, id)) {
        const next = pickup.afterWrongTry(metadata);
        await client.post('transactions/update_metadata', {
          id,
          metadata: { [pickup.PICKUP_KEY]: next.value },
        });
        return next.locked
          ? sendError(res, 'conflict', {
              reason: 'locked',
              minutesLeft: pickup.triesOf({ [pickup.PICKUP_KEY]: next.value }).minutesLeft,
            })
          : sendError(res, 'bad-request', { reason: 'wrong', triesLeft: next.triesLeft });
      }
      // The right code: the seller's own "handed over" step. With the seller's trusted session:
      // on the sealed item protection process this step is server-only (a pickup order needs
      // no box photos, it is handed over in person).
      const trustedSdk = await getTrustedSdk(req, res);
      await trustedSdk.transactions.transition({
        id: new UUID(id),
        transition: pickup.HANDOFF_TRANSITION,
        params: {},
      });
      await client
        .post('transactions/update_metadata', {
          id,
          metadata: { [pickup.PICKUP_KEY]: { tries: 0, doneAt: new Date().toISOString() } },
        })
        .catch(() => null);
      return sendOk(res, {});
    });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = { status, confirm };
