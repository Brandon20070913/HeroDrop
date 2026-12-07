/**
 * CapeSwap collection values: the server address the owner's profile page calls.
 *
 *   POST /api/capeswap/collection/refresh
 *
 * Brings the signed-in user's own collection up to date (CapeSwap values, sold items, this
 * week's snapshot), with server/api-util/capeswapCollectionValues. It works only on the
 * signed-in user's own collection: no user ID is ever taken from the request. The answer holds
 * counts only, never a value: the page reads the owner's own data again afterwards.
 *
 * Answers:
 *   200 { on: false }                       the server part is off (the page saves the weekly
 *                                           snapshot itself)
 *   200 { on: true, changed, sold }         done
 *   200 { on: true, skipped: true }         asked again within a minute
 *   401 { on: true, error: 'login' }        not signed in
 *   502 { on: true, error: 'failed' }       Sharetribe did not answer
 */
const { getSdk } = require('../api-util/sdk');
const { getCollectionValues } = require('../api-util/capeswapCollectionValues');

const MIN_GAP_MS = 60 * 1000;
const lastRun = new Map();

const send = (res, status, body) => {
  res
    .status(status)
    .set('Cache-Control', 'no-store')
    .json(body)
    .end();
};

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

/**
 * @param {Object} deps tests only: { getService, getSdk, now }
 */
const createRefreshHandler = (deps = {}) => {
  const {
    getService = getCollectionValues,
    getSdkFor = getSdk,
    now = Date.now,
    runs = lastRun,
  } = deps;
  return async (req, res) => {
    const service = getService();
    if (!service) {
      return send(res, 200, { on: false });
    }
    let userId;
    try {
      userId = await signedInUserId(getSdkFor(req, res));
    } catch (e) {
      return send(res, 502, { on: true, error: 'failed' });
    }
    if (!userId) {
      return send(res, 401, { on: true, error: 'login' });
    }
    const last = runs.get(userId);
    if (last && now() - last < MIN_GAP_MS) {
      return send(res, 200, { on: true, skipped: true });
    }
    runs.set(userId, now());
    try {
      const result = await service.refresh(userId);
      const changed = (result?.updated || 0) + (result?.sold || 0) + (result?.snapshot ? 1 : 0);
      return send(res, 200, { on: true, changed, sold: result?.sold || 0 });
    } catch (e) {
      runs.delete(userId);
      return send(res, 502, { on: true, error: 'failed' });
    }
  };
};

module.exports = { refresh: createRefreshHandler(), createRefreshHandler, MIN_GAP_MS };
