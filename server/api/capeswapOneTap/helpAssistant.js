/**
 * POST /api/ai/help with { question }
 * Answers { ok, sure, answer, sources: [{ id, page, title, path }], left }.
 *
 * Feature 16, Ask CapeSwap. 20 questions per visitor per day. The same question again (from
 * anyone) gets the saved answer for a day, at no cost. When the assistant is off, over budget
 * or not sure, the page offers an email to support with the question filled in.
 */
const sourcesOf = require('../../api-util/capeswapAi/helpSources');
const assistant = require('../../api-util/capeswapAi/helpAssistant');
const { createVisitorLimiter } = require('../../api-util/capeswapAi/visitorLimits');
const { createAnswerCache, cacheKey, DAY_MS } = require('../../api-util/capeswapAi/answerCache');
const { getSdk, settings, sendError, sendOk, userIdOrNull, runLimited } = require('./common');

const limiter = createVisitorLimiter({
  perDay: settings.LIMITS.helpQuestionsPerVisitorPerDay,
  perMinute: settings.LIMITS.perMinute,
});
const cache = createAnswerCache({ ttlMs: DAY_MS });

const ask = async (req, res) => {
  if (!settings.isFeatureOn('helpAssistant')) {
    return sendError(res, 'off');
  }
  const question = assistant.cleanQuestion(req.body?.question);
  if (question.length < 3) {
    return sendError(res, 'bad-request');
  }
  const sdk = getSdk(req, res);
  const sources = await sourcesOf.loadSources(sdk);
  const userId = await userIdOrNull(sdk);
  const result = await runLimited({
    req,
    res,
    userId,
    limiter,
    cache,
    feature: 'helpAssistant',
    // The sources are part of the key: an edited page gives fresh answers
    key: cacheKey('helpAssistant', question.toLowerCase(), sources),
    compute: () => assistant.answerQuestion({ question, sources }),
  });
  if (!result) {
    return;
  }
  return sendOk(res, { ...result.value, saved: result.cached || undefined, left: result.left });
};

module.exports = { ask, limiter, cache };
