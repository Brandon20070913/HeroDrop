/**
 * CapeSwap "best checkout, price check, offers, alerts", Build 8: the owner's switches page
 * (/admin/switches).
 *
 *   GET /api/capeswap/admin/switches   each build's switch, whether it is on, and whether what
 *                                      it needs is in place. Admins only (ADMIN_USER_IDS).
 *
 * The answer holds names and yes/no only, never a setting's value. It changes nothing.
 */
const { switchesReport } = require('../api-util/capeswapBuying/report');
const { createUserLimit, requireUser, sendOk } = require('../api-util/capeswapFirsts/routeHelpers');

const adminLimit = createUserLimit({ perMinute: 20, perDay: 500 });

const adminSwitches = async (req, res, { env = process.env } = {}) => {
  const who = await requireUser(req, res, { admin: true });
  if (!who || !adminLimit(res, who.userId)) {
    return null;
  }
  return sendOk(res, switchesReport(env));
};

module.exports = { adminSwitches };
