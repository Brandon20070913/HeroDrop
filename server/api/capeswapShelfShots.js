/**
 * CapeSwap Shelf shot reviews (22 features, 22): the server addresses.
 *
 *   POST /api/capeswap/shelf-shots/submit      { transactionId, holderId }  the buyer sends
 *                                              the photos of an order (signed in)
 *   GET  /api/capeswap/shelf-shots/fresh       the home page row (anyone); empty while there
 *                                              are fewer than 4 approved photos
 *   POST /api/capeswap/admin/shelf-shots/take-down   { transactionId }  admins only
 *
 * Approving and turning down is done on /admin, through the admin inbox
 * (server/api/capeswapSafety.js, adminDecide). Each address answers 404 while the feature is
 * switched off (see the router).
 */
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');
const { getKeeper } = require('../api-util/capeswapSafety/keeper');
const shelfShots = require('../api-util/capeswapShelfShots');

const submitLimit = createUserLimit({ perMinute: 5, perDay: 30 });
const adminLimit = createUserLimit({ perMinute: 60, perDay: 3000 });

const submit = async (req, res) => {
  const { transactionId, holderId } = req.body || {};
  if (!isUuid(transactionId) || !isUuid(holderId)) {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res);
  if (!who || !submitLimit(res, who.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  const keeper = getKeeper();
  if (!client || !keeper) {
    return sendError(res, 'setup-needed');
  }
  try {
    const result = await shelfShots.submitShots({
      client,
      keeper,
      userId: who.userId,
      transactionId,
      holderId,
    });
    if (!result.ok) {
      return sendError(res, result.error === 'not-found' ? 'not-found' : 'conflict', {
        reason: result.error,
      });
    }
    return sendOk(res, { count: result.count });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

const fresh = async (req, res) => {
  const keeper = getKeeper();
  if (!keeper) {
    return sendOk(res, { shots: [] });
  }
  try {
    return sendOk(res, { shots: await shelfShots.freshShots({ keeper }) });
  } catch (e) {
    // The home page simply leaves the row out
    return sendOk(res, { shots: [] });
  }
};

const takeDown = async (req, res) => {
  const { transactionId } = req.body || {};
  if (!isUuid(transactionId)) {
    return sendError(res, 'bad-request');
  }
  const admin = await requireUser(req, res, { admin: true });
  if (!admin || !adminLimit(res, admin.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  const keeper = getKeeper();
  if (!client || !keeper) {
    return sendError(res, 'setup-needed');
  }
  try {
    await shelfShots.takeDownShots({ client, keeper, transactionId });
    return sendOk(res, {});
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = { fresh, submit, takeDown };
