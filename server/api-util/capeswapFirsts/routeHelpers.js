/**
 * CapeSwap 20 Firsts: what every new server address does first.
 *
 *   1. Is the feature on? (requireFirst in switches.js answers 404 when it is off)
 *   2. Who is signed in? (401 when nobody is)
 *   3. Are they allowed? (each address checks its own rule: the seller of the listing, an admin)
 *   4. Not too often: a count per person per minute and per day (in this server's memory, so
 *      a brake, not a wall).
 */
const { getSdk } = require('../sdk');
const { isAdminUser } = require('../capeswapReview/admins');
const { createLimiter } = require('../capeswapAi/limits');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUSES = {
  'bad-request': 400,
  login: 401,
  'not-allowed': 403,
  'not-found': 404,
  conflict: 409,
  'too-large': 413,
  'photo-type': 415,
  'limit-minute': 429,
  'limit-day': 429,
  'setup-needed': 503,
  failed: 502,
};

const send = (res, status, body) =>
  res
    .status(status)
    .set('Cache-Control', 'no-store')
    .json(body)
    .end();

const sendOk = (res, body = {}) => send(res, 200, { ok: true, ...body });

const sendError = (res, error, extra = {}) =>
  send(res, STATUSES[error] || 500, { ok: false, error, ...extra });

const isUuid = value => typeof value === 'string' && UUID_PATTERN.test(value);

/**
 * The signed-in user (the SDK's current user resource), or null after an answer was sent.
 *
 * @param {Object} req
 * @param {Object} res
 * @param {Object?} options { admin: true to also require an admin (ADMIN_USER_IDS) }
 * @returns {Promise<{ sdk, user, userId, isAdmin }|null>}
 */
const requireUser = async (req, res, { admin = false } = {}) => {
  const sdk = getSdk(req, res);
  let user = null;
  try {
    const response = await sdk.currentUser.show();
    user = response?.data?.data || null;
  } catch (e) {
    if (!(e && (e.status === 401 || e.status === 403))) {
      sendError(res, 'failed');
      return null;
    }
  }
  if (!user) {
    sendError(res, 'login');
    return null;
  }
  const isAdmin = isAdminUser(user);
  if (admin && !isAdmin) {
    sendError(res, 'not-allowed');
    return null;
  }
  return { sdk, user, userId: user.id?.uuid, isAdmin };
};

/**
 * A per-person brake for one address.
 *
 * @param {Object} options { perMinute, perDay }
 * @returns {Function} (res, userId) => true when allowed; otherwise it answered 429
 */
const createUserLimit = ({ perMinute = 20, perDay = 500, now } = {}) => {
  const limiter = createLimiter({ perMinute, perDay, ...(now ? { now } : {}) });
  const take = (res, userId) => {
    const allowed = limiter.take(`user:${userId}`);
    if (!allowed.ok) {
      sendError(res, `limit-${allowed.reason}`, { retryAfterSeconds: allowed.retryAfterSeconds });
      return false;
    }
    return true;
  };
  take.limiter = limiter;
  return take;
};

module.exports = {
  createUserLimit,
  isUuid,
  requireUser,
  send,
  sendError,
  sendOk,
  UUID_PATTERN,
};
