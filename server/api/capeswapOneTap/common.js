/**
 * CapeSwap one-tap AI features: what every endpoint in this folder shares.
 *
 * Each feature has its own switch (settings.SWITCH_NAMES), its own daily count per person
 * (visitorLimits.js) and, where the same question comes back often, saved answers
 * (answerCache.js). When the AI is off, over budget or fails, the endpoint says so and the
 * site falls back to the plain way of doing the same thing.
 */
const { getSdk } = require('../../api-util/sdk');
const settings = require('../../api-util/capeswapAi/settings');
const { sendError, errorFor, signedInUserId } = require('../capeswap-ai');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Errors where Claude gave no answer (so it cost nothing) don't use up the person's count
const REFUND_ERRORS = ['off', 'busy', 'failed'];

/**
 * The signed-in user's ID, or null for a visitor (also null when Sharetribe can't be reached).
 */
const userIdOrNull = async sdk => {
  try {
    return await signedInUserId(sdk);
  } catch (e) {
    return null;
  }
};

/**
 * Runs one AI answer with the person's limit and, when given, saved answers.
 *
 * A saved answer only counts against the per-minute limit, not the daily one, and costs
 * nothing. When Claude gives no answer, the use is given back.
 *
 * @param {Object} options
 * @param {Object} options.req
 * @param {Object} options.res
 * @param {string|null} options.userId
 * @param {Object} options.limiter from createVisitorLimiter
 * @param {Object?} options.cache from createAnswerCache
 * @param {string} options.feature for the log
 * @param {string?} options.key the saved-answer key
 * @param {Function} options.compute () => Promise<answer>
 * @returns {Promise<{ value, cached, left }|null>} null when an error was already sent
 */
const runLimited = async ({ req, res, userId, limiter, cache, feature, key, compute }) => {
  const saved = cache && key ? cache.get(key) : undefined;
  const allowed = limiter.take(req, res, userId, { countForDay: saved === undefined });
  if (!allowed.ok) {
    sendError(res, `limit-${allowed.reason}`, { retryAfterSeconds: allowed.retryAfterSeconds });
    return null;
  }
  try {
    const { value, cached } =
      cache && key
        ? await cache.remember(feature, key, compute)
        : { value: await compute(), cached: false };
    return { value, cached, left: limiter.left(req, res, userId) };
  } catch (e) {
    const error = errorFor(e);
    if (REFUND_ERRORS.includes(error)) {
      limiter.refund(req, res, userId);
    }
    sendError(res, error);
    return null;
  }
};

/**
 * Sends { ok: true, ...body } and tells caches not to keep it.
 */
const sendOk = (res, body) => {
  res
    .status(200)
    .set('Cache-Control', 'no-store')
    .json({ ok: true, ...body })
    .end();
};

module.exports = {
  getSdk,
  settings,
  sendError,
  sendOk,
  errorFor,
  userIdOrNull,
  runLimited,
  UUID_PATTERN,
  REFUND_ERRORS,
};
