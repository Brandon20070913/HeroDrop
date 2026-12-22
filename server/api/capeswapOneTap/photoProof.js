/**
 * CapeSwap one-tap feature 7, Photo proof.
 *
 * POST /api/ai/photo-proof/start    { listingId }          => { code, expiresAt }
 * POST /api/ai/photo-proof/check    { listingId, photo }   => { outcome, why, reason, code, result? }
 * POST /api/ai/photo-proof/confirm  { result, imageId }    => { state: 'added'|'review', date }
 *
 * The code is kept with the listing on the server (proofCodes.js), so it survives a restart
 * and works for at least 24 hours. Between check and confirm the browser uploads the photo to
 * the listing. Confirm writes the badge through the Integration API.
 *
 * When the AI can't give an answer (its switch is off, the key or today's AI budget or site
 * limit is used up, the seller's 5 checks a day are used, Claude is down or too slow) or is not
 * sure, the seller doesn't fail: the outcome is 'review', the photo is added to the listing
 * and kept as photoProofPending in the listing's metadata, and the seller sees "Waiting for
 * review". The label shows only once the CapeSwap team approves it on /admin/review. Too many
 * tries in a minute is the only limit that asks the seller to wait ("The check is busy").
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
const { idOf } = require('../../api-util/capeswapReview/listingScan');
const { withProofLog } = require('../../api-util/capeswapAi/proofLog');
// The protection suite: a code handwritten on paper, asked for before a listing can stay live
const { isProtectionOn } = require('../../api-util/capeswapProtection/settings');
const { failedProof, noFails } = require('../../api-util/capeswapProtection/proofFails');
const { recheckListing } = require('../../api-util/capeswapProtection/listingGuard');
const { getSdk, sendError, sendOk, userIdOrNull, errorFor, REFUND_ERRORS } = require('./common');

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const limiter = createVisitorLimiter({
  perDay: settingsFile.LIMITS.photoProofPerSellerPerDay,
  perMinute: settingsFile.LIMITS.perMinute,
});

// Where a pending photo is kept in the listing's metadata, and a rejected one noted
const PENDING_KEY = 'photoProofPending';
const REJECTED_KEY = 'photoProofRejected';

// Why the AI gave no answer, as saved with the photo for the review page
const noAnswerWhy = error =>
  error === 'off' ? 'ai-off' : error === 'busy' ? 'ai-limit' : 'ai-error';

/**
 * The signed-in seller. A new code needs the feature on (the card shows only then); checking
 * and saving a photo need only the Integration API, so a seller who started before the switch
 * went off still gets "Waiting for review".
 */
const seller = async (req, res, { starting = false } = {}) => {
  const ready = starting ? settingsFile.isFeatureOn('photoProof') : !!getIntegrationClient();
  if (!ready) {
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
  const ctx = await seller(req, res, { starting: true });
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
  const handwritten = isProtectionOn('proofCode');
  const checked = await aiCheck({
    req,
    res,
    userId: ctx.userId,
    codes,
    photo,
    listingPhotoUrls: listing.photoUrls,
    title: listing.listing?.attributes?.title,
    handwritten,
  });
  const { reason, left } = checked;
  let { outcome, why } = checked;
  if (!outcome) {
    // Already answered: too many tries this minute
    return undefined;
  }
  if (handwritten && outcome === 'failed') {
    // The protection suite: a photo that keeps failing goes to the review queue with the reason
    const toReview = await failedProof({
      client: getIntegrationClient(),
      listingId,
      metadata: listing.listing.attributes?.metadata,
    });
    if (toReview) {
      outcome = 'review';
      why = `failed-${why}`;
    }
  }
  const signed =
    outcome === 'failed'
      ? null
      : photoProof.signResult({ userId: ctx.userId, listingId, outcome, why, reason });
  return sendOk(res, {
    outcome,
    why,
    reason,
    // The seller's code, for "That code doesn't match. Your code is ACD34."
    code: codes[0],
    result: signed || undefined,
    left,
  });
};

/**
 * The AI's check, or 'review' when the AI can't give an answer. No outcome when an answer was
 * already sent (too many tries this minute).
 *
 * The photo before shipping an order uses it too (capeswapShipPhoto.js), with the same switch
 * (AI_PHOTO_PROOF_ENABLED) and the same 5 checks a day per seller.
 */
const aiCheck = async ({
  req,
  res,
  userId,
  codes,
  photo,
  listingPhotoUrls,
  title,
  handwritten = false,
  env = process.env,
}) => {
  if (!settingsFile.canUseAi('photoProof', env)) {
    return { outcome: 'review', why: 'ai-off', reason: '' };
  }
  if (!photo) {
    // A photo the AI can't take (too large): the team looks instead
    return { outcome: 'review', why: 'ai-error', reason: '' };
  }
  const allowed = limiter.take(req, res, userId);
  if (!allowed.ok && allowed.reason === 'minute') {
    sendError(res, 'limit-minute', { retryAfterSeconds: allowed.retryAfterSeconds });
    return {};
  }
  if (!allowed.ok) {
    // The seller's checks for today are used up: the team looks instead
    return { outcome: 'review', why: 'seller-limit', reason: '' };
  }
  try {
    const value = await photoProof.checkPhoto({
      codes,
      photo,
      listingPhotoUrls,
      title,
      handwritten,
    });
    return { ...value, left: limiter.left(req, res, userId) };
  } catch (e) {
    const error = errorFor(e);
    if (REFUND_ERRORS.includes(error)) {
      limiter.refund(req, res, userId);
    }
    return { outcome: 'review', why: noAnswerWhy(error), reason: '' };
  }
};

const confirm = async (req, res) => {
  const ctx = await seller(req, res);
  if (!ctx) {
    return;
  }
  const signed = photoProof.readResult(req.body?.result);
  const imageId = req.body?.imageId;
  if (signed) {
    // For the log line: the listing comes from the signed result here
    req.capeswapProofIds = { listingId: signed.listingId };
  }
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
    const date = signed.date;
    if (signed.outcome === 'passed') {
      await client.post('listings/update', {
        id: signed.listingId,
        metadata: {
          photoProof: { imageId, date, at: new Date().toISOString(), by: 'ai' },
          // An older photo waiting for review, or a rejected one, is settled by this one
          [PENDING_KEY]: null,
          [REJECTED_KEY]: null,
          ...noFails(listing.attributes?.metadata),
        },
      });
      // The protection suite: a listing held back only for this opens again
      await recheckListing({ client, listingId: signed.listingId });
      return sendOk(res, { state: 'added', date });
    }
    // Waiting for review: the newest photo replaces an older one still waiting
    await client.post('listings/update', {
      id: signed.listingId,
      metadata: {
        [PENDING_KEY]: {
          imageId,
          date,
          at: new Date().toISOString(),
          why: signed.why || 'unsure',
          reason: `${signed.reason || ''}`.slice(0, 200),
        },
        [REJECTED_KEY]: null,
        ...noFails(listing.attributes?.metadata),
      },
    });
    return sendOk(res, { state: 'review', date });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

// Every request is logged once ([capeswap-photo-proof], proofLog.js)
const listingOf = req => ({ listingId: req.body?.listingId });

module.exports = {
  start: withProofLog('start', start, listingOf),
  check: withProofLog('check', check, listingOf),
  confirm: withProofLog('confirm', confirm),
  aiCheck,
  limiter,
  PENDING_KEY,
  REJECTED_KEY,
};
