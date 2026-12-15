/**
 * CapeSwap one-tap feature 7, Photo proof.
 *
 * POST /api/ai/photo-proof/start    { listingId }          => { code, expiresAt }
 * POST /api/ai/photo-proof/check    { listingId, photo }   => { outcome, why, reason, code, result? }
 * POST /api/ai/photo-proof/confirm  { result, imageId }    => { state: 'added'|'review', date }
 *
 * The code is kept with the listing on the server (proofCodes.js), so it survives a restart
 * and works for at least 24 hours. Between check and confirm the browser uploads the photo to
 * the listing. Confirm writes the badge (or sends the photo to /admin/review) through the
 * Integration API.
 */
const settingsFile = require('../../api-util/capeswapAi/settings');
const photoProof = require('../../api-util/capeswapAi/photoProof');
const proofCodes = require('../../api-util/capeswapAi/proofCodes');
const {
  ownListingPhotos,
  readPhoto,
  UUID_PATTERN,
} = require('../../api-util/capeswapAi/listingTools');
const { createVisitorLimiter } = require('../../api-util/capeswapAi/visitorLimits');
const { getIntegrationClient } = require('../../api-util/capeswapIntegration');
const reviewStore = require('../../api-util/capeswapReview/reviewStore');
const { idOf } = require('../../api-util/capeswapReview/listingScan');
const { getSdk, sendError, sendOk, userIdOrNull, runLimited } = require('./common');

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const limiter = createVisitorLimiter({
  perDay: settingsFile.LIMITS.photoProofPerSellerPerDay,
  perMinute: settingsFile.LIMITS.perMinute,
});

const seller = async (req, res) => {
  if (!settingsFile.isFeatureOn('photoProof')) {
    sendError(res, 'off');
    return null;
  }
  const sdk = getSdk(req, res);
  const userId = await userIdOrNull(sdk);
  if (!userId) {
    sendError(res, 'login');
    return null;
  }
  return { sdk, userId };
};

/**
 * The code to show: the listing's current one when it has at least 24 hours left, otherwise a
 * new one, saved with the listing.
 */
const codeForListing = async ({ listingId, metadata }) => {
  const shown = proofCodes.codeToShow({ listingId, metadata });
  if (shown) {
    return { code: shown.code, expiresAt: shown.expiresAt };
  }
  const client = getIntegrationClient();
  if (!client) {
    return null;
  }
  const made = proofCodes.newListingCode({ listingId, metadata });
  await client.post('listings/update', { id: listingId, metadata: made.metadata });
  return made.shown;
};

const start = async (req, res) => {
  const ctx = await seller(req, res);
  if (!ctx) {
    return;
  }
  const listingId = req.body?.listingId;
  const photos = await ownListingPhotos(ctx.sdk, listingId, 1);
  if (!listingId || !photos.found) {
    return sendError(res, 'not-found');
  }
  if (photos.photoUrls.length === 0) {
    return sendError(res, 'bad-request');
  }
  try {
    const shown = await codeForListing({
      listingId,
      metadata: photos.listing?.attributes?.metadata,
    });
    return shown ? sendOk(res, shown) : sendError(res, 'off');
  } catch (e) {
    return sendError(res, 'failed');
  }
};

const check = async (req, res) => {
  const ctx = await seller(req, res);
  if (!ctx) {
    return;
  }
  const listingId = req.body?.listingId;
  const photo = readPhoto(req.body?.photo);
  if (!photo || typeof listingId !== 'string') {
    // The browser sends every photo as JPEG; another kind means a browser that couldn't
    // convert it
    const kind = req.body?.photo?.mediaType;
    return sendError(
      res,
      typeof kind === 'string' && !PHOTO_TYPES.includes(kind) ? 'photo-type' : 'bad-request'
    );
  }
  const listing = await ownListingPhotos(ctx.sdk, listingId, 4);
  if (!listing.found || !listing.listing) {
    return sendError(res, 'not-found');
  }
  const codes = proofCodes
    .goodCodes({ listingId, metadata: listing.listing.attributes?.metadata })
    .map(c => c.code);
  if (codes.length === 0) {
    return sendError(res, 'expired');
  }
  const result = await runLimited({
    req,
    res,
    userId: ctx.userId,
    limiter,
    feature: 'photoProof',
    compute: () =>
      photoProof.checkPhoto({
        codes,
        photo,
        listingPhotoUrls: listing.photoUrls,
        title: listing.listing?.attributes?.title,
      }),
  });
  if (!result) {
    return;
  }
  const { outcome, why, reason } = result.value;
  const signed =
    outcome === 'failed'
      ? null
      : photoProof.signResult({ userId: ctx.userId, listingId, outcome, reason });
  return sendOk(res, {
    outcome,
    why,
    reason,
    // The seller's code, for "That code doesn't match. Your code is ACD34."
    code: codes[0],
    result: signed || undefined,
    left: result.left,
  });
};

const confirm = async (req, res) => {
  const ctx = await seller(req, res);
  if (!ctx) {
    return;
  }
  const signed = photoProof.readResult(req.body?.result);
  const imageId = req.body?.imageId;
  if (!signed || signed.userId !== ctx.userId) {
    return sendError(res, 'expired');
  }
  if (typeof imageId !== 'string' || !UUID_PATTERN.test(imageId)) {
    return sendError(res, 'bad-request');
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'off');
  }
  try {
    // Sharetribe sends IDs as plain text here, and the author only when it is asked for
    const shown = await client.get('listings/show', {
      id: signed.listingId,
      include: 'author,images',
    });
    const listing = shown?.data;
    const authorId = idOf(listing?.relationships?.author?.data?.id);
    const imageIds = (listing?.relationships?.images?.data || []).map(i => idOf(i.id));
    if (!listing || authorId !== ctx.userId || !imageIds.includes(imageId)) {
      return sendError(res, 'not-found');
    }
    if (signed.outcome === 'passed') {
      await client.post('listings/update', {
        id: signed.listingId,
        metadata: {
          photoProof: { imageId, date: signed.date, at: new Date().toISOString(), by: 'ai' },
        },
      });
      return sendOk(res, { state: 'added', date: signed.date });
    }
    await reviewStore.flagListing({
      client,
      listingId: signed.listingId,
      flag: {
        kind: 'photo-proof',
        reason: signed.reason || 'The AI was not sure the item matches the listing photos.',
        imageId,
        proofDate: signed.date,
      },
      close: false,
    });
    return sendOk(res, { state: 'review', date: signed.date });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = { start, check, confirm, limiter };
