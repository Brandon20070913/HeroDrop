/**
 * CapeSwap deals (22 features, Batch 3): the server addresses of the money features that are
 * not part of working out a price.
 *
 *   POST /api/capeswap/invites/claim       Seller invite reward (29): "I signed up through
 *                                          this seller's invite link"
 *   GET  /api/capeswap/admin/growth        the admin page's referral and creator code numbers
 *   POST /api/capeswap/admin/creator-codes         Creator codes (28): make a code
 *   POST /api/capeswap/admin/creator-codes/remove  ... and take one away
 *
 * Each address answers 404 while its feature is switched off (requireFeature22 in
 * server/apiRouter.js; the admin numbers leave out what is off), needs a signed-in user, and
 * has a brake per person. The admin ones are only for the user IDs in ADMIN_USER_IDS.
 */
const configFeatures22 = require('../../src/config/configFeatures22');
const promoSettings = require('../../src/config/heroDropPromo');
const { isFeature22On } = require('../api-util/capeswapFeatures22/switches');
const creatorStore = require('../api-util/capeswapDeals/creatorStore');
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
const adminLimit = createUserLimit({ perMinute: 60, perDay: 3000 });

const UUID_IN_TEXT = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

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

// ================ The admin page: referral and creator code numbers ================ //

const growthBody = async keeper => {
  const invitesOn = isFeature22On('sellerInvites');
  const creatorCodesOn = isFeature22On('creatorCodes');
  return {
    invitesOn,
    creatorCodesOn,
    invites: invitesOn ? await invites.readStats(keeper) : null,
    creatorCodes: creatorCodesOn ? await creatorStore.listCodes(keeper) : [],
    settings: {
      offCents: configFeatures22.creatorCodeOffCents,
      minOrderCents: configFeatures22.creatorCodeMinOrderCents,
      creditCents: configFeatures22.creatorCreditCents,
      maxCreditCents: configFeatures22.creatorMaxCreditCents,
      maxCodes: configFeatures22.creatorMaxCodes,
      inviteSales: configFeatures22.inviteSalesNeeded,
    },
  };
};

const adminGrowth = async (req, res) => {
  const admin = await requireUser(req, res, { admin: true });
  if (!admin) {
    return null;
  }
  const keeper = getKeeper();
  if (!getIntegrationClient() || !keeper) {
    return sendOk(res, { ...(await growthBody(null)), setupNeeded: true });
  }
  try {
    return sendOk(res, await growthBody(keeper));
  } catch (e) {
    return sendError(res, 'failed');
  }
};

// ================ Creator codes (28) ================ //

const creatorCodeChange = make => async (req, res) => {
  const admin = await requireUser(req, res, { admin: true });
  if (!admin || !adminLimit(res, admin.userId)) {
    return null;
  }
  const { code, creator, creditCents } = req.body || {};
  if (typeof code !== 'string' || code.length > 60) {
    return sendError(res, 'bad-request');
  }
  const client = getIntegrationClient();
  const keeper = getKeeper();
  if (!client || !keeper) {
    return sendError(res, 'setup-needed');
  }
  try {
    // A user ID, or a profile link that has the ID in it
    const creatorId = typeof creator === 'string' ? (creator.match(UUID_IN_TEXT) || [])[0] : null;
    const result = make
      ? await creatorStore.createCode({
          client,
          keeper,
          code,
          creatorId: creatorId ? creatorId.toLowerCase() : null,
          creditCents,
          reservedCode: promoSettings.code,
        })
      : await creatorStore.removeCode({ client, keeper, code });
    if (!result.ok) {
      return sendError(res, 'bad-request', { reason: result.error });
    }
    return sendOk(res, {
      creatorCodes: await creatorStore.listCodes(keeper),
      ...(make ? { code: result.code, name: result.name } : {}),
    });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = {
  adminGrowth,
  claimInvite,
  creatorCodeCreate: creatorCodeChange(true),
  creatorCodeRemove: creatorCodeChange(false),
};
