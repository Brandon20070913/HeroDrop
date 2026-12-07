/**
 * POST /api/ai/alt-text with { listingId }                 the AI writes the missing ones
 * POST /api/ai/alt-text with { listingId, descriptions }   the seller's own changes
 * Answers { ok, descriptions: { imageId: text }, written, left }
 *
 * Feature 18, Photo descriptions. Only the seller's own listing (ownListings answers 404 for
 * anyone else's). The descriptions are saved in the listing's public data; photos that were
 * removed lose theirs. A photo the AI already described is never sent again: its description
 * is kept for a month by image ID. The seller's changes need only the switch, not the AI.
 */
const { types } = require('sharetribe-flex-sdk');
const core = require('../../../src/util/capeswapAltTextCore');
const altText = require('../../api-util/capeswapAi/altText');
const { createVisitorLimiter } = require('../../api-util/capeswapAi/visitorLimits');
const { createAnswerCache, DAY_MS } = require('../../api-util/capeswapAi/answerCache');
const {
  getSdk,
  settings,
  sendError,
  sendOk,
  userIdOrNull,
  runLimited,
  UUID_PATTERN,
} = require('./common');

const limiter = createVisitorLimiter({
  perDay: settings.LIMITS.altTextRunsPerSellerPerDay,
  perMinute: settings.LIMITS.perMinute,
});

// What the AI wrote for a photo, by image ID ('' when it had nothing usable)
const described = createAnswerCache({ ttlMs: 30 * DAY_MS });

const save = async (sdk, listingId, descriptions) => {
  await sdk.ownListings.update({
    id: new types.UUID(listingId),
    publicData: { [core.ALT_TEXT_KEY]: descriptions },
  });
};

const write = async (req, res) => {
  if (!settings.isSwitchOn('altText')) {
    return sendError(res, 'off');
  }
  const listingId = req.body?.listingId;
  if (typeof listingId !== 'string' || !UUID_PATTERN.test(listingId)) {
    return sendError(res, 'bad-request');
  }
  const sdk = getSdk(req, res);
  const userId = await userIdOrNull(sdk);
  if (!userId) {
    return sendError(res, 'login');
  }
  const own = await altText.loadOwnListing(sdk, listingId);
  if (!own) {
    return sendError(res, 'not-found');
  }
  const { photos, saved, listing } = own;

  // The seller's own words
  if (req.body?.descriptions !== undefined) {
    const sellerTexts = altText.readSellerTexts(req.body.descriptions, photos);
    const descriptions = altText.keepCurrent({ ...saved, ...sellerTexts }, photos);
    try {
      await save(sdk, listingId, descriptions);
    } catch (e) {
      return sendError(res, 'failed');
    }
    return sendOk(res, { descriptions, written: 0 });
  }

  // The AI writes the missing ones
  const missing = photos.filter(p => saved[p.id] === undefined);
  if (missing.length === 0) {
    const descriptions = altText.keepCurrent(saved, photos);
    return sendOk(res, { descriptions, written: 0 });
  }
  if (!settings.isFeatureOn('altText')) {
    return sendError(res, 'off');
  }
  const fromCache = {};
  const toDescribe = [];
  missing.forEach(p => {
    const text = described.get(p.id);
    if (text === undefined) {
      toDescribe.push(p);
    } else {
      fromCache[p.id] = text;
    }
  });

  let fresh = {};
  let left;
  if (toDescribe.length > 0) {
    const result = await runLimited({
      req,
      res,
      userId,
      limiter,
      feature: 'altText',
      compute: () =>
        altText.describePhotos({ photos: toDescribe, title: listing.attributes?.title }),
    });
    if (!result) {
      return;
    }
    left = result.left;
    // A photo the AI looked at gets what it wrote, or '' when that didn't pass the checks
    toDescribe.slice(0, altText.PHOTOS_PER_CALL).forEach(p => {
      fresh[p.id] = result.value[p.id] || '';
      described.set(p.id, fresh[p.id]);
    });
  }

  const descriptions = altText.keepCurrent({ ...saved, ...fromCache, ...fresh }, photos);
  try {
    await save(sdk, listingId, descriptions);
  } catch (e) {
    return sendError(res, 'failed');
  }
  const written = Object.values({ ...fromCache, ...fresh }).filter(Boolean).length;
  return sendOk(res, { descriptions, written, left });
};

module.exports = { write, limiter, described };
