/**
 * CapeSwap one-tap feature 7, Photo proof.
 *
 * POST /api/ai/photo-proof/start    { listingId }        => { code, handle, expiresAt, token }
 * POST /api/ai/photo-proof/check    { token, photo }     => { outcome, why, reason, result? }
 * POST /api/ai/photo-proof/confirm  { result, imageId }  => { state: 'added'|'review', date }
 *
 * Between check and confirm the browser uploads the photo to the listing. Confirm writes the
 * badge (or sends the photo to /admin/review) through the Integration API.
 */
const settingsFile = require('../../api-util/capeswapAi/settings');
const photoProof = require('../../api-util/capeswapAi/photoProof');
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
  let displayName = '';
  try {
    const me = await ctx.sdk.currentUser.show();
    displayName = me?.data?.data?.attributes?.profile?.displayName || '';
  } catch (e) {
    // The code works without the name
  }
  const proof = photoProof.startProof({ userId: ctx.userId, listingId, displayName });
  return sendOk(res, proof);
};

const check = async (req, res) => {
  const ctx = await seller(req, res);
  if (!ctx) {
    return;
  }
  const photo = readPhoto(req.body?.photo);
  if (!photo) {
    return sendError(res, 'bad-request');
  }
  const entry = photoProof.takeCode({ token: req.body?.token, userId: ctx.userId });
  if (!entry) {
    return sendError(res, 'expired');
  }
  const listing = await ownListingPhotos(ctx.sdk, entry.listingId, 4);
  if (!listing.found) {
    return sendError(res, 'not-found');
  }
  const result = await runLimited({
    req,
    res,
    userId: ctx.userId,
    limiter,
    feature: 'photoProof',
    compute: () =>
      photoProof.checkPhoto({
        code: entry.code,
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
      : photoProof.signResult({ userId: ctx.userId, listingId: entry.listingId, outcome, reason });
  return sendOk(res, { outcome, why, reason, result: signed || undefined, left: result.left });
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
