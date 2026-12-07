/**
 * POST /api/ai/search with { sentence }
 * Answers { ok: true, params, usedAi, saved?, left? }: the search page URL parameters.
 *
 * Feature 1, Say-it search. One or two words, a switched-off feature or a failed AI call all
 * end the same way: a plain keyword search for the sentence, so search never stops working.
 */
const marketplaceSetup = require('../../api-util/capeswapAi/marketplaceSetup');
const sayIt = require('../../api-util/capeswapAi/sayItSearch');
const { createVisitorLimiter } = require('../../api-util/capeswapAi/visitorLimits');
const { createAnswerCache, cacheKey, DAY_MS } = require('../../api-util/capeswapAi/answerCache');
const { getSdk, settings, sendError, sendOk, userIdOrNull, runLimited } = require('./common');

const limiter = createVisitorLimiter({
  perDay: settings.LIMITS.sayItSearchPerVisitorPerDay,
  perMinute: settings.LIMITS.perMinute,
});
// The same sentence gives the same search for a week (saved answers cost nothing)
const cache = createAnswerCache({ ttlMs: 7 * DAY_MS });

const plainSearch = sentence => (sentence ? { keywords: sentence } : {});

const search = async (req, res) => {
  const sentence = sayIt.cleanSentence(req.body?.sentence);
  if (!sentence) {
    return sendError(res, 'bad-request');
  }
  if (!sayIt.needsAi(sentence) || !settings.isFeatureOn('sayItSearch')) {
    return sendOk(res, { params: plainSearch(sentence), usedAi: false });
  }

  const sdk = getSdk(req, res);
  let setup;
  try {
    setup = await marketplaceSetup.loadSetup(sdk);
  } catch (e) {
    return sendOk(res, { params: plainSearch(sentence), usedAi: false });
  }
  const userId = await userIdOrNull(sdk);
  const result = await runLimited({
    req,
    res,
    userId,
    limiter,
    cache,
    feature: 'sayItSearch',
    key: cacheKey('sayItSearch', sentence.toLowerCase(), JSON.stringify(setup)),
    compute: () => sayIt.readSentence({ sentence, setup }),
  });
  if (!result) {
    return; // the error is sent; the browser falls back to a keyword search
  }
  return sendOk(res, {
    params: result.value,
    usedAi: true,
    saved: result.cached || undefined,
    left: result.left,
  });
};

module.exports = { search, limiter, cache };
