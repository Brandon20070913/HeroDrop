/**
 * CapeSwap deals (22 features, Batch 3): the server addresses of the money features that are
 * not part of working out a price.
 *
 *   POST /api/capeswap/invites/claim       Seller invite reward (29): "I signed up through
 *                                          this seller's invite link"
 *
 * Each address answers 404 while its feature is switched off (requireFeature22 in
 * server/apiRouter.js), needs a signed-in user, and has a brake per person.
 */
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { getKeeper } = require('../api-util/capeswapSafety/keeper');
const {
  createUserLimit,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');
const invites = require('../api-util/capeswapDeals/invites');

const claimLimit = createUserLimit({ perMinute: 5, perDay: 30 });

// ================ Seller invite reward (29) ================ //

const claimInvite = async (req, res) => {
  const { by } = req.body || {};
  if (typeof by !== 'string') {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res);
  if (!who || !claimLimit(res, who.userId)) {
    return null;
  }
  try {
    const result = await invites.claimInvite({
      client: getIntegrationClient(),
      keeper: getKeeper(),
      user: who.user,
      inviterId: by,
    });
    if (result.ok) {
      return sendOk(res, result.already ? { already: true } : {});
    }
    return result.error === 'setup-needed'
      ? sendError(res, 'setup-needed')
      : // 'too-late', 'not-found' and 'bad-request' are final: the browser forgets the link
        sendError(res, 'bad-request', { reason: result.error });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = { claimInvite };
