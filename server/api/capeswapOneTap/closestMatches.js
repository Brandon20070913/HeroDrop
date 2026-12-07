/**
 * GET /api/ai/closest-matches?listingId=...
 * Answers { ok, matches: [{ id, why }] } for a sold or closed listing: up to 6 live listings
 * (why: 'itemNumber', 'line' or 'price'). An empty list for a listing that is still for sale.
 *
 * Feature 20, Sold out? Closest matches. No AI. A listing's matches are kept for an hour and
 * shared by every visitor.
 */
const { types } = require('sharetribe-flex-sdk');
const marketplaceSetup = require('../../api-util/capeswapAi/marketplaceSetup');
const finder = require('../../api-util/capeswapAi/closestMatches');
const { createVisitorLimiter } = require('../../api-util/capeswapAi/visitorLimits');
const { createAnswerCache, cacheKey } = require('../../api-util/capeswapAi/answerCache');
const {
  getSdk,
  settings,
  sendError,
  sendOk,
  userIdOrNull,
  runLimited,
  UUID_PATTERN,
} = require('./common');

const HOUR_MS = 60 * 60 * 1000;
const limiter = createVisitorLimiter({
  perDay: settings.LIMITS.closestMatchesPerVisitorPerDay,
  perMinute: settings.LIMITS.perMinute,
});
const cache = createAnswerCache({ ttlMs: HOUR_MS });

/**
 * The listing with its stock, or null when it can't be shown.
 */
const loadListing = async (sdk, listingId) => {
  try {
    const response = await sdk.listings.show({
      id: new types.UUID(listingId),
      include: ['currentStock'],
    });
    const listing = response?.data?.data;
    const stockRef = listing?.relationships?.currentStock?.data;
    const stock = stockRef
      ? (response.data.included || []).find(
          i => i.type === 'stock' && i.id?.uuid === stockRef.id?.uuid
        )
      : null;
    return listing ? { ...listing, currentStock: stock || null } : null;
  } catch (e) {
    return null;
  }
};

const closest = async (req, res) => {
  if (!settings.isFeatureOn('closestMatches')) {
    return sendError(res, 'off');
  }
  const listingId = `${req.query?.listingId || ''}`;
  if (!UUID_PATTERN.test(listingId)) {
    return sendError(res, 'bad-request');
  }
  const sdk = getSdk(req, res);
  const listing = await loadListing(sdk, listingId);
  if (!listing) {
    return sendError(res, 'not-found');
  }
  // Still for sale: nothing to find (and nothing kept, so a sale later today is seen)
  if (!finder.isSoldOrClosed(listing)) {
    return sendOk(res, { matches: [] });
  }
  const userId = await userIdOrNull(sdk);
  const result = await runLimited({
    req,
    res,
    userId,
    limiter,
    cache,
    feature: 'closestMatches',
    key: cacheKey('closestMatches', listingId),
    compute: async () => {
      const setup = await marketplaceSetup.loadSetup(sdk);
      return finder.closestMatches({ sdk, listing, setup });
    },
  });
  if (!result) {
    return;
  }
  return sendOk(res, { matches: result.value });
};

module.exports = { closest, limiter, cache };
