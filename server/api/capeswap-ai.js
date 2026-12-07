/**
 * CapeSwap AI features: the server addresses the site calls.
 *
 *   GET  /api/ai/features  which features are on: { snap, import, ask }
 *   POST /api/ai/snap      Snap and list: photos in, suggested listing out
 *
 * Every answer is JSON. A failure is { ok: false, error } with one of these error codes, which
 * the site turns into a friendly message (and the seller can always fill in by hand):
 *   off, login, bad-request, limit-day, limit-minute, busy, timeout, refused, failed
 */
const { getSdk } = require('../api-util/sdk');
const settings = require('../api-util/capeswapAi/settings');
const { AiError } = require('../api-util/capeswapAi/claudeClient');
const { createLimiter } = require('../api-util/capeswapAi/limits');
const marketplaceSetup = require('../api-util/capeswapAi/marketplaceSetup');
const { snapAndList, checkPhotos } = require('../api-util/capeswapAi/snap');

const limiters = {
  snap: createLimiter({ perDay: settings.LIMITS.snapPerSellerPerDay }),
};

// Error code => HTTP status
const STATUSES = {
  off: 404,
  login: 401,
  'bad-request': 400,
  'limit-day': 429,
  'limit-minute': 429,
  busy: 503,
  timeout: 504,
  refused: 422,
  failed: 502,
};

const sendError = (res, error, extra = {}) => {
  res
    .status(STATUSES[error] || 500)
    .json({ ok: false, error, ...extra })
    .end();
};

// AiError codes => what the site is told
const errorFor = e => {
  const code = e instanceof AiError ? e.code : 'failed';
  switch (code) {
    case 'not-configured':
      return 'off';
    case 'site-limit':
      return 'busy';
    case 'bad-request':
    case 'timeout':
    case 'refused':
      return code;
    default:
      return 'failed';
  }
};

// Failures where Claude gave no answer (so cost nothing, or close to it) don't use up the
// person's daily count.
const shouldRefund = error => ['off', 'busy', 'failed'].includes(error);

/**
 * The signed-in user's ID, or null for a visitor.
 */
const signedInUserId = async sdk => {
  try {
    const response = await sdk.currentUser.show();
    return response?.data?.data?.id?.uuid || null;
  } catch (e) {
    if (e && (e.status === 401 || e.status === 403)) {
      return null;
    }
    throw e;
  }
};

// One line for the owner to review in Render's log: search for "capeswap-ai-review".
// It holds the seller's user ID (to find them in Console) and what looked off. Nothing else.
const logForReview = entry => {
  console.log(`[capeswap-ai-review] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * GET /api/ai/features
 */
const features = (req, res) => {
  res
    .status(200)
    .set('Cache-Control', 'no-store')
    .json(settings.featureSwitches())
    .end();
};

/**
 * POST /api/ai/snap with { photos: [{ mediaType, data }] }
 * Answers { ok: true, suggestion, left } (left: checks left today).
 */
const snap = async (req, res) => {
  if (!settings.isFeatureOn('snap')) {
    return sendError(res, 'off');
  }

  let photos;
  try {
    photos = checkPhotos(req.body?.photos);
  } catch (e) {
    return sendError(res, 'bad-request');
  }

  const sdk = getSdk(req, res);
  let userId;
  try {
    userId = await signedInUserId(sdk);
  } catch (e) {
    return sendError(res, 'failed');
  }
  if (!userId) {
    return sendError(res, 'login');
  }

  const who = `user:${userId}`;
  const allowed = limiters.snap.take(who);
  if (!allowed.ok) {
    return sendError(res, `limit-${allowed.reason}`, {
      retryAfterSeconds: allowed.retryAfterSeconds,
    });
  }

  try {
    const setup = await marketplaceSetup.loadSetup(sdk);
    const suggestion = await snapAndList({ photos, setup });
    if (suggestion.knockoffSigns.length > 0) {
      logForReview({ feature: 'snap', sellerId: userId, signs: suggestion.knockoffSigns });
    }
    return res
      .status(200)
      .json({ ok: true, suggestion, left: limiters.snap.left(who) })
      .end();
  } catch (e) {
    const error = errorFor(e);
    if (shouldRefund(error)) {
      limiters.snap.refund(who);
    }
    return sendError(res, error);
  }
};

module.exports = { features, snap, limiters, errorFor, signedInUserId, logForReview, sendError };
