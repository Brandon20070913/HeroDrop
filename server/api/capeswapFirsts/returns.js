/**
 * CapeSwap 20 Firsts: Return Fingerprint (16), the steps on the order page.
 *
 * The site had no return flow: a claim is the template's "dispute", decided by the team in
 * Console. These steps sit on top of it (the order's metadata.returnFingerprint, which only this
 * server writes; capeswapProofCore.js returnStateOf lists the steps):
 *
 *   1. The team approves the return on /admin/review (reviewQueues.js).
 *   2. The buyer photographs the seller's named spots:
 *      POST /api/firsts/returns/photos   { transactionId, keys: [photoKey, photoKey] }
 *      (each photo uploaded first: POST /api/firsts/private-photo?purpose=return-photo)
 *      Then the seller is told to send the prepaid return label within 1 day.
 *   3. When the return is delivered, the seller compares their close-ups with the buyer's:
 *      GET  /api/firsts/returns/compare-photos?transactionId=...   answers { spots: [{ name,
 *           sellerUrl, buyerUrl }] }, 5-minute links, for the seller (and admins) only
 *      POST /api/firsts/returns/compare  { transactionId, same: true|false, reason? }
 *      "Not the same item" pauses the refund and adds the order to the Return mismatches queue.
 *
 * The buyer never sees the seller's close-ups, only the spot names. All three addresses answer
 * "not found" while the feature is off (it needs the private storage).
 */
const configFirsts = require('../../../src/config/configFirsts');
const core = require('../../../src/util/capeswapProofCore');
const { isFirstOn } = require('../../api-util/capeswapFirsts/switches');
const storage = require('../../api-util/capeswapFirsts/privateStorage');
const { getIntegrationClient } = require('../../api-util/capeswapIntegration');
const { idOf } = require('../../api-util/capeswapFirsts/integration');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../../api-util/capeswapFirsts/routeHelpers');

const FEATURE = 'returnFingerprint';
const REASON_MAX = 200;
const actLimit = createUserLimit({ perMinute: 10, perDay: 100 });

const log = entry => {
  // What happened only. Never a person or a photo name.
  console.log(`[capeswap-firsts-return] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * The order, the signed-in person's part in it, and the listing (with its private data, read
 * by this server only). Null after an answer was sent.
 */
const loadOrder = async (req, res, transactionId) => {
  if (!isFirstOn(FEATURE)) {
    sendError(res, 'not-found');
    return null;
  }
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
  if (!who) {
    return null;
  }
  if (!actLimit(res, who.userId)) {
    return null;
  }
  const shown = await client.get('transactions/show', {
    id: transactionId,
    include: 'customer,provider,listing',
  });
  const tx = shown?.data;
  if (!tx) {
    sendError(res, 'not-found');
    return null;
  }
  const role =
    idOf(tx.relationships?.customer?.data?.id) === who.userId
      ? 'customer'
      : idOf(tx.relationships?.provider?.data?.id) === who.userId
      ? 'provider'
      : who.isAdmin
      ? 'admin'
      : null;
  if (!role) {
    // The same answer as for an order that doesn't exist
    sendError(res, 'not-found');
    return null;
  }
  const listing = (shown.included || []).find(r => r.type === 'listing') || null;
  const metadata = tx.attributes?.metadata || {};
  return { client, who, tx, role, listing, metadata, state: core.returnStateOf(metadata) };
};

const write = (client, transactionId, returnFingerprint) =>
  client.post('transactions/update_metadata', {
    id: transactionId,
    metadata: { returnFingerprint },
  });

// The buyer's photos of the named spots
const photos = async (req, res, { now = Date.now() } = {}) => {
  const { transactionId, keys } = req.body || {};
  try {
    const order = await loadOrder(req, res, transactionId);
    if (!order) {
      return null;
    }
    const { client, role, state, metadata } = order;
    if (role !== 'customer') {
      return sendError(res, 'not-allowed');
    }
    if (state?.status !== 'photos-needed') {
      return sendError(res, 'conflict', { reason: state?.status || 'no-return' });
    }
    const list = Array.isArray(keys) ? keys : [];
    if (list.length !== state.spots.length || !list.every(core.isReturnPhotoKey)) {
      return sendError(res, 'bad-request');
    }
    const at = new Date(now).toISOString();
    const next = {
      ...metadata.returnFingerprint,
      status: 'label-due',
      buyerPhotos: list.map(photoKey => ({ photoKey })),
      photosAt: at,
      labelDueBy: core.returnLabelDueBy(now, configFirsts.returnLabelDays),
    };
    await write(client, transactionId, next);
    log({ event: 'buyer-photos' });
    return sendOk(res, { returnFingerprint: next });
  } catch (e) {
    log({ event: 'photos-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// The seller's close-ups and the buyer's photos, side by side (links that work 5 minutes)
const comparePhotos = async (req, res) => {
  const { transactionId } = req.query || {};
  try {
    const order = await loadOrder(req, res, transactionId);
    if (!order) {
      return null;
    }
    const { role, state, listing } = order;
    if (role === 'customer') {
      return sendError(res, 'not-allowed');
    }
    if (!state || state.buyerPhotos.length === 0) {
      return sendError(res, 'conflict', { reason: state?.status || 'no-return' });
    }
    const sellerSpots = core.fingerprintSpotsOf(listing?.attributes?.privateData);
    const spots = state.spots.map((name, i) => ({
      name,
      sellerUrl: sellerSpots[i] ? storage.privatePhotoLink(sellerSpots[i].photoKey) : null,
      buyerUrl: state.buyerPhotos[i]
        ? storage.privatePhotoLink(state.buyerPhotos[i].photoKey)
        : null,
    }));
    return sendOk(res, { spots, seconds: storage.LINK_SECONDS });
  } catch (e) {
    log({ event: 'compare-photos-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// The seller's answer: "Same item" or "Not the same item"
const compare = async (req, res, { now = Date.now() } = {}) => {
  const { transactionId, same, reason } = req.body || {};
  if (typeof same !== 'boolean') {
    return sendError(res, 'bad-request');
  }
  try {
    const order = await loadOrder(req, res, transactionId);
    if (!order) {
      return null;
    }
    const { client, role, state, metadata } = order;
    if (role !== 'provider') {
      return sendError(res, 'not-allowed');
    }
    if (state?.status !== 'label-due' || state.buyerPhotos.length === 0) {
      return sendError(res, 'conflict', { reason: state?.status || 'no-return' });
    }
    const why = typeof reason === 'string' ? reason.trim().slice(0, REASON_MAX) : '';
    const next = {
      ...metadata.returnFingerprint,
      status: same ? 'same' : 'mismatch',
      comparedAt: new Date(now).toISOString(),
      ...(!same && why ? { reason: why } : {}),
    };
    await write(client, transactionId, next);
    log({ event: same ? 'same' : 'mismatch' });
    return sendOk(res, { returnFingerprint: next });
  } catch (e) {
    log({ event: 'compare-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

module.exports = { photos, comparePhotos, compare };
