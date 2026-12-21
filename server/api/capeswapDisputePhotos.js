/**
 * CapeSwap "the new 12 features", 9: photos inside the "Report a problem" (dispute) form.
 *
 *   GET  /api/capeswap/dispute-photos?transactionId=...
 *        answers { ok, canAdd, max, photos: [{ addedAt, url }] }
 *        for the order's buyer and the site's admins. url works for 5 minutes.
 *   POST /api/capeswap/dispute-photos?transactionId=...   body: one photo (JPEG or PNG, 10 MB)
 *        the buyer only, while the order is delivered or disputed, up to `max` photos.
 *        Answers like GET.
 *
 * The photo is cleaned again here (no location or camera details) and kept in the private
 * photo storage, the same as receipts and ship photos. The order's metadata, which only this
 * server writes, says where (capeswapDisputePhotos). No AI looks at it.
 *
 * Nothing about the order's steps, the claim or any money changes here. 404 while the feature
 * is off (NEW12_DISPUTE_PHOTOS_ENABLED, and the private photo storage settings).
 */
const core = require('../../src/util/capeswapDisputePhotosCore');
const storage = require('../api-util/capeswapFirsts/privateStorage');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { idOf } = require('../api-util/capeswapFirsts/integration');
const { isNew12On } = require('../api-util/capeswapNew12/switches');
const { photoRecordFor } = require('../api-util/capeswapClaims/photoRecord');
const antiSwapCore = require('../../src/util/capeswapAntiSwapCore');
const {
  createUserLimit,
  isUuid,
  requireUser,
  send,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const readLimit = createUserLimit({ perMinute: 30, perDay: 500 });
const uploadLimit = createUserLimit({ perMinute: 10, perDay: 40 });
const log = entry => {
  // What happened only. Never a person, an order or a photo name.
  console.log(`[capeswap-dispute-photos] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

// The order and who the signed-in member is in it, or null after an answer was sent
const start = async (req, res, limit, env) => {
  if (!isNew12On('disputePhotos', env)) {
    sendError(res, 'not-found');
    return null;
  }
  const transactionId = req.query?.transactionId;
  if (!isUuid(transactionId)) {
    sendError(res, 'bad-request');
    return null;
  }
  const me = await requireUser(req, res);
  if (!me) {
    return null;
  }
  if (!limit(res, me.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    sendError(res, 'setup-needed');
    return null;
  }
  const tx = (await client.get('transactions/show', {
    id: transactionId,
    include: 'customer',
  }))?.data;
  const isBuyer = idOf(tx?.relationships?.customer?.data?.id) === me.userId;
  // The seller gets the same answer as a stranger: these photos are for the site's team
  if (!tx || !(isBuyer || me.isAdmin)) {
    sendError(res, 'not-found');
    return null;
  }
  return { client, tx, transactionId, isBuyer };
};

const answerOf = ({ tx, isBuyer }) => {
  const photos = core.disputePhotosOf(tx.attributes?.metadata);
  const max = core.maxPhotos();
  return {
    canAdd: isBuyer && core.canAddDisputePhotos(tx) && photos.length < max,
    max,
    photos: photos.map(p => ({
      addedAt: p.addedAt,
      url: storage.privatePhotoLink(p.photoKey),
      // Anti-swap round 2, gap 3: for the site's admins only, never the buyer's own answer
      ...(!isBuyer && (p.received || p.original)
        ? {
            record: {
              received: p.received || null,
              storedSha256: p.storedSha256 || null,
              original: p.original || null,
              looksEdited: antiSwapCore.looksEdited(p.original),
            },
          }
        : {}),
    })),
  };
};

const status = async (req, res, { env = process.env } = {}) => {
  try {
    const ready = await start(req, res, readLimit, env);
    return ready ? sendOk(res, answerOf(ready)) : null;
  } catch (e) {
    log({ event: 'status-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

const upload = async (req, res, { now = Date.now(), env = process.env } = {}) => {
  try {
    const ready = await start(req, res, uploadLimit, env);
    if (!ready) {
      return null;
    }
    const { client, tx, transactionId, isBuyer } = ready;
    if (!isBuyer) {
      return sendError(res, 'not-allowed');
    }
    const before = core.disputePhotosOf(tx.attributes?.metadata);
    if (!core.canAddDisputePhotos(tx)) {
      return send(res, 409, { ok: false, error: 'conflict' });
    }
    if (before.length >= core.maxPhotos()) {
      return send(res, 409, { ok: false, error: 'full' });
    }
    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      // express.raw reads JPEG and PNG only: anything else arrives as no photo at all
      const type = `${req.get?.('Content-Type') || ''}`.split(';')[0].trim();
      return sendError(
        res,
        type && !/^image\/(jpeg|png)$/.test(type) ? 'photo-type' : 'bad-request'
      );
    }
    const cleaned = storage.cleanPrivatePhoto(body);
    if (!cleaned.ok) {
      return sendError(res, cleaned.error === 'too-large' ? 'too-large' : 'bad-request', {
        reason: cleaned.error,
      });
    }
    const photoKey = await storage.putPrivatePhoto({
      bytes: cleaned.bytes,
      contentType: cleaned.contentType,
      purpose: 'dispute-photo',
      env,
    });
    const addedAt = new Date(now).toISOString();
    // Anti-swap round 2, gap 3: fingerprints and the original file's details (switch on only)
    const record = photoRecordFor(req, body, cleaned.bytes, addedAt, env);
    const photos = [
      ...before,
      {
        photoKey,
        addedAt,
        ...(record ? { received: record.received, storedSha256: record.storedSha256 } : {}),
        ...(record?.original ? { original: record.original } : {}),
      },
    ];
    await client.post('transactions/update_metadata', {
      id: transactionId,
      metadata: { [core.DISPUTE_PHOTOS_KEY]: photos },
    });
    log({ event: 'stored', count: photos.length });
    const updated = {
      ...tx,
      attributes: {
        ...tx.attributes,
        metadata: { ...(tx.attributes?.metadata || {}), [core.DISPUTE_PHOTOS_KEY]: photos },
      },
    };
    return sendOk(res, answerOf({ ...ready, tx: updated }));
  } catch (e) {
    log({ event: 'upload-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

module.exports = { status, upload };
