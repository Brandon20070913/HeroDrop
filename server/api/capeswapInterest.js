/**
 * CapeSwap (Rival Radar, finding 17): the hearts and carts totals on the item page.
 *
 *   GET  /api/capeswap/interest?listingId=…   { ok, hearts, carts }
 *        Totals only, for everybody. Both are null while the totals aren't known (the feature is
 *        off, or the server has just started). Nothing in the answer says who they are.
 *   POST /api/capeswap/interest/changed        { ok }
 *        "My hearts or my cart changed", from a signed-in member. Nothing is sent along: the
 *        server reads that member's own lists from Sharetribe. So a browser can't set a total.
 *
 * See server/api-util/capeswapInterest.
 */
const { interest } = require('../api-util/capeswapInterest');
const { isOn } = require('../api-util/capeswapListingStats');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const changedLimit = createUserLimit({ perMinute: 40, perDay: 2000 });

const totals = async (req, res) => {
  const listingId = req.query?.listingId;
  if (!isUuid(listingId)) {
    return sendError(res, 'bad-request');
  }
  const found = isOn() ? await interest().totalsOf(listingId) : null;
  return sendOk(res, { hearts: found ? found.hearts : null, carts: found ? found.carts : null });
};

const changed = async (req, res) => {
  if (!isOn()) {
    return sendOk(res);
  }
  const who = await requireUser(req, res);
  if (!who || !changedLimit(res, who.userId)) {
    return null;
  }
  interest().setPerson(who.user);
  return sendOk(res);
};

module.exports = { totals, changed };
