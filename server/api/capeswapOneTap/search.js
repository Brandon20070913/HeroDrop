/**
 * POST /api/ai/search with { sentence }
 * Answers { ok: true, params, usedAi, saved?, left? }: the search page URL parameters.
 *
 * Feature 1, Say-it search. One or two words, a switched-off feature or a failed AI call all
 * end the same way: a plain keyword search for the sentence, so search never stops working.
 */
const marketplaceSetup = require('../../api-util/capeswapAi/marketplaceSetup');
const sayIt = require('../../api-util/capeswapAi/sayItSearch');
const exactItemAi = require('../../api-util/capeswapAi/exactItem');
const exactItemCore = require('../../../src/util/capeswapExactItemCore');
const budget = require('../../api-util/capeswapAi/budget');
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

const exactLimiter = createVisitorLimiter({
  perDay: settings.LIMITS.exactItemAiPerVisitorPerDay,
  perMinute: settings.LIMITS.perMinute,
});
const exactCache = createAnswerCache({ ttlMs: 7 * DAY_MS });

/**
 * POST /api/ai/exact-item with { query }
 * Answers { ok: true, itemNumber, usedAi }: the item or set number in the search, or null.
 *
 * Feature 2, Exactly this item. Clear numbers ("lego 75192") need no AI; the site finds them
 * itself and only asks here about an unclear one ("batman 1989"). With the AI off or failed the
 * answer is null: the search stays as it is, with no "Only this exact item" toggle.
 */
const exactItem = async (req, res) => {
  if (!settings.isFeatureOn('exactItem')) {
    return sendError(res, 'off');
  }
  const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 200) : '';
  if (!query) {
    return sendError(res, 'bad-request');
  }
  const { clear, unsure } = exactItemCore.findItemNumbers(query);
  if (clear.length > 0) {
    return sendOk(res, { itemNumber: clear[0], usedAi: false });
  }
  if (unsure.length === 0 || !settings.canUseAi('exactItem') || budget.isReached()) {
    return sendOk(res, { itemNumber: null, usedAi: false });
  }
  const userId = await userIdOrNull(getSdk(req, res));
  const result = await runLimited({
    req,
    res,
    userId,
    limiter: exactLimiter,
    cache: exactCache,
    feature: 'exactItem',
    key: cacheKey('exactItem', query.toLowerCase()),
    compute: () => exactItemAi.readQuery({ query, candidates: unsure }),
  });
  if (!result) {
    return;
  }
  return sendOk(res, { itemNumber: result.value, usedAi: true, saved: result.cached || undefined });
};

module.exports = { search, limiter, cache, exactItem, exactLimiter, exactCache };
