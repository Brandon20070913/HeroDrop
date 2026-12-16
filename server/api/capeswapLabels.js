/**
 * CapeSwap labels: the server addresses (all under /api/capeswap/labels/).
 *
 * Every address answers 404 while the switch (CAPESWAP_LABELS_ENABLED) is off.
 *
 * Build 1: GET /api/capeswap/labels/status (admins only, ADMIN_USER_IDS): is it on, and if not,
 * why and how to fix it. Never the key.
 */
const { isSwitchOn } = require('../api-util/capeswapLabels/settings');
const { labelsStatus } = require('../api-util/capeswapLabels/setup');
const { requireUser, sendError, sendOk } = require('../api-util/capeswapFirsts/routeHelpers');

/**
 * Answers 404 and false while the switch is off.
 */
const requireSwitch = (res, env = process.env) => {
  if (!isSwitchOn(env)) {
    sendError(res, 'not-found');
    return false;
  }
  return true;
};

const status = async (req, res, { env = process.env } = {}) => {
  if (!requireSwitch(res, env)) {
    return null;
  }
  const who = await requireUser(req, res, { admin: true });
  if (!who) {
    return null;
  }
  return sendOk(res, labelsStatus(env));
};

module.exports = { status, requireSwitch };
