/**
 * POST /api/ai/check-listing with { listingId }
 * Answers { ok, underReview, closed }.
 *
 * The listing checks (server/api-util/capeswapReview/listingChecks.js) for the seller's own
 * listing, right after they save it, so they see at once when it is under review. The listing
 * watcher runs the same checks from Sharetribe's events; a listing checked once is not checked
 * again for the same text.
 */
const { getIntegrationClient } = require('../../api-util/capeswapIntegration');
const { runListingChecks } = require('../../api-util/capeswapReview/listingChecks');
const { WATCHED_FEATURES } = require('../../api-util/capeswapReview/listingWatcher');
const { getSdk, settings, sendError, sendOk, userIdOrNull, UUID_PATTERN } = require('./common');

const checkListing = async (req, res) => {
  const client = getIntegrationClient();
  if (!client || !WATCHED_FEATURES.some(f => settings.isFeatureOn(f))) {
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
  try {
    const shown = await client.get('listings/show', { id: listingId });
    const authorId = shown?.data?.relationships?.author?.data?.id?.uuid;
    if (!shown?.data || authorId !== userId) {
      return sendError(res, 'not-found');
    }
    const result = await runListingChecks({ client, listingId, from: 'browser' });
    return sendOk(res, { underReview: !!result.underReview, closed: !!result.closed });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = { checkListing };
