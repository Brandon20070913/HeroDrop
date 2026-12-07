/**
 * POST /api/ai/at-a-glance with { facts }
 * Answers { ok, key, lines: { ship?, pickup?, signature?, international?, returns? } }.
 *
 * Feature 14, Shipping and returns at a glance. The listing page builds the facts from the
 * listing's settings and shows them in plain words straight away; this only gives smoother
 * wording for them. The facts are a handful of yes, no and small numbers (see
 * api-util/capeswapAi/atAGlance.js), so no listing text ever reaches the AI, and the wording is
 * kept by those facts: listings with the same settings share it.
 */
const atAGlance = require('../../api-util/capeswapAi/atAGlance');
const budget = require('../../api-util/capeswapAi/budget');
const { createVisitorLimiter } = require('../../api-util/capeswapAi/visitorLimits');
const { createAnswerCache, cacheKey, DAY_MS } = require('../../api-util/capeswapAi/answerCache');
const { getSdk, settings, sendError, sendOk, userIdOrNull, runLimited } = require('./common');

const limiter = createVisitorLimiter({
  perDay: settings.LIMITS.atAGlancePerVisitorPerDay,
  perMinute: settings.LIMITS.perMinute,
});
const cache = createAnswerCache({ ttlMs: 30 * DAY_MS });

const wording = async (req, res) => {
  // The plain lines work with the switch alone; the wording also needs the AI and the budget
  if (!settings.isFeatureOn('atAGlance') || !settings.canUseAi('atAGlance') || budget.isReached()) {
    return sendError(res, 'off');
  }
  const facts = atAGlance.readFacts(req.body?.facts);
  if (!facts) {
    return sendError(res, 'bad-request');
  }
  const key = atAGlance.factsKey(facts);
  if (atAGlance.wantedIds(facts).length === 0) {
    return sendOk(res, { key, lines: {} });
  }
  const userId = await userIdOrNull(getSdk(req, res));
  const result = await runLimited({
    req,
    res,
    userId,
    limiter,
    cache,
    feature: 'atAGlance',
    key: cacheKey('atAGlance', key),
    compute: () => atAGlance.smoothWording(facts),
  });
  if (!result) {
    return;
  }
  return sendOk(res, { key, lines: result.value, saved: result.cached || undefined });
};

module.exports = { wording, limiter, cache };
