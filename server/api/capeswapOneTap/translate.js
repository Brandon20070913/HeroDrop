/**
 * POST /api/ai/translate with { listingId, language }
 * Answers { ok, language, title, description, conditionLine, left }: null for a field that
 * stays in English.
 *
 * Feature 15, Translate this listing. A translation is kept per listing, language and text,
 * so the next visitor with the same language costs nothing, and an edited listing is
 * translated afresh. 30 new translations per visitor per day.
 */
const { types } = require('sharetribe-flex-sdk');
const core = require('../../../src/util/capeswapTranslateCore');
const translator = require('../../api-util/capeswapAi/translate');
const { createVisitorLimiter } = require('../../api-util/capeswapAi/visitorLimits');
const { createAnswerCache, cacheKey, DAY_MS } = require('../../api-util/capeswapAi/answerCache');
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
  perDay: settings.LIMITS.translatePerVisitorPerDay,
  perMinute: settings.LIMITS.perMinute,
});
const cache = createAnswerCache({ ttlMs: 30 * DAY_MS });

const translate = async (req, res) => {
  if (!settings.isFeatureOn('translate')) {
    return sendError(res, 'off');
  }
  const listingId = `${req.body?.listingId || ''}`;
  const language = core.languageCode(req.body?.language);
  if (!UUID_PATTERN.test(listingId) || !language) {
    return sendError(res, 'bad-request');
  }
  const sdk = getSdk(req, res);
  let listing;
  try {
    const response = await sdk.listings.show({ id: new types.UUID(listingId) });
    listing = response?.data?.data;
  } catch (e) {
    listing = null;
  }
  if (!listing || listing.attributes?.state !== 'published') {
    return sendError(res, 'not-found');
  }
  const texts = translator.textsOf(listing);
  const userId = await userIdOrNull(sdk);
  const result = await runLimited({
    req,
    res,
    userId,
    limiter,
    cache,
    feature: 'translate',
    key: cacheKey('translate', listingId, language, texts),
    compute: () => translator.translateTexts({ texts, language }),
  });
  if (!result) {
    return;
  }
  return sendOk(res, {
    language,
    ...result.value,
    saved: result.cached || undefined,
    left: result.left,
  });
};

module.exports = { translate, limiter, cache };
