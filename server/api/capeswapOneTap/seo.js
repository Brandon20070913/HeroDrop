/**
 * POST /api/ai/seo with { listingId }
 * Answers { ok, seo: { title, description } | null, written, left }
 *
 * Feature 19, Get found on Google. The editor calls this when a listing is published or a
 * saved change is made to it. Only the seller's own listing (ownListings answers 404 for
 * anyone else's). When the listing's words haven't changed since the last time, nothing is
 * asked again. Collection items have no page of their own and are skipped.
 */
const { types } = require('sharetribe-flex-sdk');
const core = require('../../../src/util/capeswapSeoCore');
const seo = require('../../api-util/capeswapAi/seo');
const marketplaceSetup = require('../../api-util/capeswapAi/marketplaceSetup');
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

const COLLECTION_LISTING_TYPE = 'capeswap-collection';

const limiter = createVisitorLimiter({
  perDay: settings.LIMITS.seoRunsPerSellerPerDay,
  perMinute: settings.LIMITS.perMinute,
});

// The words for one version of a listing (by its source key), kept a month
const cache = createAnswerCache({ ttlMs: 30 * DAY_MS });

const write = async (req, res) => {
  if (!settings.isFeatureOn('seo')) {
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
  let listing;
  let setup;
  try {
    const response = await sdk.ownListings.show({ id: new types.UUID(listingId) });
    listing = response?.data?.data;
    setup = await marketplaceSetup.loadSetup(sdk);
  } catch (e) {
    return sendError(res, e?.status === 404 ? 'not-found' : 'failed');
  }
  if (!listing) {
    return sendError(res, 'not-found');
  }
  const { title, description, publicData = {}, state } = listing.attributes || {};
  if (publicData.listingType === COLLECTION_LISTING_TYPE || state === 'closed') {
    return sendOk(res, { seo: null, written: false });
  }
  const sourceKey = core.seoSourceKey({ title, description, publicData });
  const saved = publicData[core.SEO_KEY];
  if (saved && saved.sourceKey === sourceKey) {
    return sendOk(res, {
      seo: saved.title ? { title: saved.title, description: saved.description } : null,
      written: false,
    });
  }

  const result = await runLimited({
    req,
    res,
    userId,
    limiter,
    cache,
    feature: 'seo',
    key: sourceKey,
    compute: () => seo.writeSeo({ listing: { title, description, publicData }, setup }),
  });
  if (!result) {
    return;
  }
  // Words that didn't pass the checks are saved as none, so they aren't asked for again
  // until the listing changes; the page keeps its plain title and description
  const words = result.value;
  try {
    await sdk.ownListings.update({
      id: new types.UUID(listingId),
      publicData: {
        [core.SEO_KEY]: words
          ? { title: words.title, description: words.description, sourceKey }
          : { sourceKey },
      },
    });
  } catch (e) {
    return sendError(res, 'failed');
  }
  return sendOk(res, { seo: words, written: !!words, left: result.left });
};

module.exports = { write, limiter, cache };
