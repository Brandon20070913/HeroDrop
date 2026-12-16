/**
 * CapeSwap labels: the server addresses (all under /api/capeswap/labels/).
 *
 * Every address answers 404 while the switch (CAPESWAP_LABELS_ENABLED) is off.
 *
 * Build 1: GET /api/capeswap/labels/status (admins only, ADMIN_USER_IDS): is it on, and if not,
 * why and how to fix it. Never the key.
 *
 * Build 2: POST /api/capeswap/labels/ship-from { name, street1, street2, city, state, zip,
 * phone }: the signed-in seller's private "Ship from" address. The label company checks that
 * it is a real US address first; only then is it saved in the seller's account (private data,
 * with the seller's own session), and never written to the log.
 *
 * Answers: { ok: true, ... } or { ok: false, error, reason }. reason, for the page's message:
 *   field (with field: the form field), address-not-found, not-us, busy, no-answer, save
 */
const { isSwitchOn } = require('../api-util/capeswapLabels/settings');
const { isLabelsOn, labelsShippo, labelsStatus, log } = require('../api-util/capeswapLabels/setup');
const { confirmShipFrom } = require('../api-util/capeswapLabels/shipFrom');
const { checkShipFrom, SHIP_FROM_KEY } = require('../../src/util/capeswapLabelsCore');
const {
  createUserLimit,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const shipFromLimit = createUserLimit({ perMinute: 5, perDay: 30 });

// The key problems: the seller is told labels aren't available right now
const SETUP_CODES = ['no-key', 'live-key-refused', 'not-a-test-key', 'key-rejected'];

/**
 * Answers a label company failure. Nothing about the person is logged.
 */
const sendLabelError = (res, e, event) => {
  const code = e?.code || 'no-answer';
  log({ event, reason: code });
  if (SETUP_CODES.includes(code)) {
    return sendError(res, 'setup-needed');
  }
  return sendError(res, 'failed', { reason: code === 'busy' ? 'busy' : 'no-answer' });
};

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

/**
 * Answers 503 and false when the switch is on but the key can't be used.
 */
const requireReady = (res, env = process.env) => {
  if (!isLabelsOn(env)) {
    sendError(res, 'setup-needed');
    return false;
  }
  return true;
};

const saveShipFrom = async (req, res, { env = process.env, transport } = {}) => {
  if (!requireSwitch(res, env) || !requireReady(res, env)) {
    return null;
  }
  const checked = checkShipFrom(req.body || {});
  if (!checked.ok) {
    return sendError(res, 'bad-request', { reason: 'field', field: checked.field });
  }
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  if (!shipFromLimit(res, who.userId)) {
    return null;
  }
  let result;
  try {
    result = await confirmShipFrom(labelsShippo({ env, transport }), checked.address);
  } catch (e) {
    return sendLabelError(res, e, 'ship-from-check-failed');
  }
  if (!result.ok) {
    log({ event: 'ship-from-refused', reason: result.reason });
    return sendError(res, 'bad-request', { reason: result.reason });
  }
  try {
    await who.sdk.currentUser.updateProfile({ privateData: { [SHIP_FROM_KEY]: result.address } });
  } catch (e) {
    log({ event: 'ship-from-save-failed', status: e?.status || null });
    return sendError(res, 'failed', { reason: 'save' });
  }
  log({ event: 'ship-from-saved' });
  return sendOk(res, { shipFrom: result.address });
};

module.exports = {
  status,
  saveShipFrom,
  requireSwitch,
  requireReady,
  sendLabelError,
  SETUP_CODES,
};
