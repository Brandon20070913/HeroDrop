/**
 * CapeSwap seller reliability, Build 3: photo proof before shipping, for orders over $300.
 *
 *   GET  /api/capeswap/ship-photo?transactionId=...
 *        answers { ok, needed, code?, photo: { takenAt, code, url } | null }
 *        code: for the seller, while the order waits to be shipped
 *        url: a link to the photo that works for 5 minutes, for the order's buyer and seller
 *             and admins
 *   POST /api/capeswap/ship-photo?transactionId=...   body: the photo (JPEG or PNG, 10 MB max)
 *        the seller's photo of the item next to the code; answers like GET
 *
 * The photo is cleaned again here (no location or camera details), then gets the same AI check
 * as Photo proof (Brandon, Dec 15, 2026): the AI reads the code and compares the item with the
 * listing photos. Its switch (AI_PHOTO_PROOF_ENABLED) and the seller's 5 checks a day are the
 * ones Photo proof uses.
 *   - No code it can read, another code, or no item: the photo is not saved, and the seller
 *     sees why and takes it again ({ ok: false, error: 'unreadable'|'mismatch'|'item', code }).
 *   - Passed: saved.
 *   - Not sure, or no AI answer (switched off, no key, budget or limits used up, Claude down or
 *     too slow): saved, so the order can ship, and marked 'review' with the reason.
 * The saved photo is kept in the private photo storage, the same as receipts and return photos.
 * The order's metadata, which only this server writes, says where and what the check said
 * (capeswapShipPhoto).
 *
 * The order page keeps "I've shipped this order" from working until the photo is saved. The
 * order process itself doesn't check (that would be a process change: see the developer review
 * list). Nothing about the order's steps or money changes here. 404 while Build 3 is off.
 */
const core = require('../../src/util/capeswapShipPhotoCore');
const shipBy = require('../../src/util/capeswapShipByCore');
const storage = require('../api-util/capeswapFirsts/privateStorage');
const { orderCode } = require('../api-util/capeswapAi/proofCodes');
const { withProofLog } = require('../api-util/capeswapAi/proofLog');
const { PHOTO_VARIANT, readPhoto } = require('../api-util/capeswapAi/listingTools');
const { aiCheck } = require('./capeswapOneTap/photoProof');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { idOf } = require('../api-util/capeswapFirsts/integration');
const { includedLookup, imagesOf } = require('../api-util/capeswapReview/listingScan');
const { isReliabilityOn } = require('../api-util/capeswapSellerReliability/switches');
const {
  createUserLimit,
  isUuid,
  requireUser,
  send,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const readLimit = createUserLimit({ perMinute: 30, perDay: 500 });
const uploadLimit = createUserLimit({ perMinute: 5, perDay: 40 });
const CANCEL_TRANSITIONS = ['transition/cancel', 'transition/auto-cancel'];
const log = entry => {
  // What happened only. Never a person, an order or a photo name.
  console.log(`[capeswap-ship-photo] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * The order's code, e.g. "K7QXM": the same every time for the same order, made from a server
 * secret every server of the site shares, so a restart never changes it. It is not saved until
 * the photo is.
 */
const codeFor = (transactionId, env = process.env) => orderCode(transactionId, env);

const waitsToShip = tx =>
  shipBy.paidAtOf(tx) != null &&
  shipBy.shippedAtOf(tx) == null &&
  shipBy.firstStepAt(tx, CANCEL_TRANSITIONS) == null;

// The order and who the signed-in member is in it, or null after an answer was sent. With
// withListing, the order's listing and its photos come too, for the AI check.
const start = async (req, res, limit, env, { withListing = false } = {}) => {
  if (!isReliabilityOn('shipPhotoProof', env)) {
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
  const shown = await client.get('transactions/show', {
    id: transactionId,
    ...(withListing
      ? {
          include: 'provider,customer,listing,listing.images',
          'fields.image': `variants.${PHOTO_VARIANT}`,
        }
      : { include: 'provider,customer' }),
  });
  const tx = shown?.data;
  const isSeller = idOf(tx?.relationships?.provider?.data?.id) === me.userId;
  const isBuyer = idOf(tx?.relationships?.customer?.data?.id) === me.userId;
  if (!tx || !(isSeller || isBuyer || me.isAdmin)) {
    sendError(res, 'not-found');
    return null;
  }
  return { client, tx, included: shown?.included || [], transactionId, isSeller, me, env };
};

// The listing's title and photos (at most 4), for the AI to compare with
const listingFor = (tx, included) => {
  const lookup = includedLookup(included);
  const listing = lookup.get(`listing/${idOf(tx?.relationships?.listing?.data?.id)}`) || null;
  const photoUrls = imagesOf(listing, lookup, PHOTO_VARIANT)
    .map(image => image.url)
    .filter(url => typeof url === 'string' && /^https:\/\//.test(url))
    .slice(0, 4);
  return { title: listing?.attributes?.title || '', photoUrls };
};

/**
 * The AI's check of the cleaned photo, as Photo proof does it: { outcome, why }, or null when
 * an answer was already sent (too many tries this minute).
 */
const checkShipPhoto = async ({ req, res, ready, cleaned }) => {
  const { tx, included, transactionId, me, env } = ready;
  // null when it is too large for the AI: then the team looks at it instead
  const photo = readPhoto({
    mediaType: cleaned.contentType,
    data: Buffer.from(cleaned.bytes).toString('base64'),
  });
  const listing = listingFor(tx, included);
  const checked = await aiCheck({
    req,
    res,
    userId: me.userId,
    codes: [codeFor(transactionId, env)],
    photo,
    listingPhotoUrls: listing.photoUrls,
    title: listing.title,
    env,
  });
  return checked.outcome ? { outcome: checked.outcome, why: checked.why || null } : null;
};

const answerOf = ({ tx, transactionId, isSeller, env }) => {
  const needed = core.needsShipPhoto(tx);
  const saved = core.shipPhotoOf(tx.attributes?.metadata);
  const url = saved ? storage.privatePhotoLink(saved.photoKey) : null;
  return {
    needed,
    ...(isSeller && needed && waitsToShip(tx) ? { code: codeFor(transactionId, env) } : {}),
    photo: saved ? { takenAt: saved.takenAt, code: saved.code, url } : null,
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
    const ready = await start(req, res, uploadLimit, env, { withListing: true });
    if (!ready) {
      return null;
    }
    const { client, tx, transactionId, isSeller } = ready;
    if (!isSeller) {
      return sendError(res, 'not-allowed');
    }
    if (!core.needsShipPhoto(tx) || !waitsToShip(tx)) {
      return send(res, 409, { ok: false, error: 'conflict' });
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
    const checked = await checkShipPhoto({ req, res, ready, cleaned });
    if (!checked) {
      return null;
    }
    // For the log line ([capeswap-photo-proof]): what the check said, set just before answering
    const told = { result: checked.outcome, reason: checked.why };
    if (checked.outcome === 'failed') {
      // Not saved: the seller takes it again with the same code
      req.capeswapProofResult = told;
      return send(res, 422, {
        ok: false,
        error: checked.why,
        code: codeFor(transactionId, env),
      });
    }
    const photoKey = await storage.putPrivatePhoto({
      bytes: cleaned.bytes,
      contentType: cleaned.contentType,
      purpose: 'ship-proof',
      env,
    });
    const before = core.shipPhotoOf(tx.attributes?.metadata);
    const saved = {
      photoKey,
      code: codeFor(transactionId, env),
      takenAt: new Date(now).toISOString(),
      check: checked,
    };
    await client.post('transactions/update_metadata', {
      id: transactionId,
      metadata: { [core.SHIP_PHOTO_KEY]: saved },
    });
    // A photo taken again takes the place of the first one
    if (before && before.photoKey !== photoKey) {
      storage.deletePrivatePhoto(before.photoKey, { env }).catch(() => null);
    }
    log({ event: 'stored', again: !!before, check: checked.outcome });
    const updated = {
      ...tx,
      attributes: {
        ...tx.attributes,
        metadata: { ...(tx.attributes?.metadata || {}), [core.SHIP_PHOTO_KEY]: saved },
      },
    };
    req.capeswapProofResult = told;
    return sendOk(res, answerOf({ ...ready, tx: updated }));
  } catch (e) {
    log({ event: 'upload-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

// Every photo sent is logged once ([capeswap-photo-proof], proofLog.js)
module.exports = {
  status,
  upload: withProofLog('ship-photo', upload, req => ({ transactionId: req.query?.transactionId })),
  codeFor,
};
