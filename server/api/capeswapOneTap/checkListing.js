/**
 * POST /api/ai/check-listing with { listingId }
 * Answers { ok, underReview, closed, sellerLimit, lowPrice }.
 *
 * The listing checks (server/api-util/capeswapReview/listingChecks.js) for the seller's own
 * listing, right after they save it, so they see at once when it is under review. The listing
 * watcher runs the same checks from Sharetribe's events; a listing checked once is not checked
 * again for the same text.
 *
 * Each seller may ask LIMITS.checkListingPerSellerPerDay times a day (and LIMITS.perMinute in
 * any minute): one of these checks may ask the AI (the knockoff second opinion). A refused ask
 * loses nothing: the listing watcher still checks the listing from Sharetribe's events.
 */
const { getIntegrationClient } = require('../../api-util/capeswapIntegration');
const { runListingChecks } = require('../../api-util/capeswapReview/listingChecks');
const {
  WATCHED_FEATURES,
  LAUNCH_LISTING_CHECKS,
} = require('../../api-util/capeswapReview/listingWatcher');
const { isLaunchBasicOn } = require('../../api-util/capeswapLaunchBasics/switches');
const { anySafetyRuleOn } = require('../../api-util/capeswapSafety/listingRules');
const { createVisitorLimiter } = require('../../api-util/capeswapAi/visitorLimits');
const { getSdk, settings, sendError, sendOk, userIdOrNull, UUID_PATTERN } = require('./common');

const limiter = createVisitorLimiter({
  perDay: settings.LIMITS.checkListingPerSellerPerDay,
  perMinute: settings.LIMITS.perMinute,
});

const checkListing = async (req, res) => {
  const client = getIntegrationClient();
  // On while a listing check is on: an AI check, a 22 features safety rule, or a launch basics
  // check (Build 2)
  const checksOn =
    WATCHED_FEATURES.some(f => settings.isFeatureOn(f)) ||
    anySafetyRuleOn() ||
    LAUNCH_LISTING_CHECKS.some(id => isLaunchBasicOn(id));
  if (!client || !checksOn) {
    return sendError(res, 'off');
  }
  const listingId = req.body?.listingId;
  if (typeof listingId !== 'string' || !UUID_PATTERN.test(listingId)) {
    return sendError(res, 'bad-request');
  }
  const userId = await userIdOrNull(getSdk(req, res));
  if (!userId) {
    return sendError(res, 'login');
  }
  const allowed = limiter.take(req, res, userId);
  if (!allowed.ok) {
    return sendError(res, `limit-${allowed.reason}`, {
      retryAfterSeconds: allowed.retryAfterSeconds,
    });
  }
  try {
    const shown = await client.get('listings/show', { id: listingId });
    const authorId = shown?.data?.relationships?.author?.data?.id?.uuid;
    if (!shown?.data || authorId !== userId) {
      return sendError(res, 'not-found');
    }
    const result = await runListingChecks({ client, listingId, from: 'browser' });
    return sendOk(res, {
      underReview: !!result.underReview,
      closed: !!result.closed,
      // CapeSwap 22 features: 'price' | 'count' when a new seller limit holds the listing back,
      // and true when the price is far below retail
      sellerLimit: result.sellerLimit || null,
      lowPrice: result.lowPrice === true,
    });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = { checkListing, limiter };
