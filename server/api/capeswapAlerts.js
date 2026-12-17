/**
 * CapeSwap alerts (Build 7, switch ALERTS): the server addresses. All answer 404 while ALERTS
 * is off. All need a signed-in member, and a member only ever changes their own alerts.
 *
 *   POST /api/capeswap/alerts/save     save an alert:
 *                                      { kind: 'search', query, label }  "Tell me when one is
 *                                      listed": the search page's words and filters
 *                                      { kind: 'item', listingId }       "Tell me when another
 *                                      one is listed": the server reads the listing itself
 *                                      Answers { ok, id, existed, count, max }, or 409 with
 *                                      error 'limit' (25 alerts) or 'nothing' (nothing to
 *                                      look for).
 *   POST /api/capeswap/alerts/remove   { id }           delete an alert and its finds
 *   POST /api/capeswap/alerts/pause    { id, paused }   pause an alert, or switch it back on
 *
 * The member's alerts and finds are read by their own browser from their own account (the
 * private data only they can read), so there is no address for reading them.
 */
const settings = require('../../src/config/configCapeSwapBuying');
const core = require('../../src/util/capeswapAlertsCore');
const alerts = require('../api-util/capeswapAlerts');
const {
  createUserLimit,
  isUuid,
  requireUser,
  send,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const rules = () => settings.alerts || {};

const log = entry => {
  // What happened only. Never a person or what they wait for.
  console.log(`[capeswap-alerts] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

let limit = createUserLimit({
  perMinute: rules().perMinute || 30,
  perDay: rules().perDay || 400,
});

const ID_SHAPE = /^[a-z0-9]{6,24}$/;

/**
 * The signed-in member and the alerts service, or null after the answer was sent.
 */
const start = async (req, res) => {
  if (!alerts.isAlertsOn()) {
    sendError(res, 'not-found');
    return null;
  }
  const who = await requireUser(req, res);
  if (!who || !limit(res, who.userId)) {
    return null;
  }
  const service = alerts.getAlerts();
  if (!service) {
    sendError(res, 'setup-needed');
    return null;
  }
  return { service, userId: who.userId };
};

const failed = (res, where, e) => {
  log({ event: 'failed', where, status: e?.status || null });
  return sendError(res, 'failed');
};

const save = async (req, res) => {
  const { kind, query, label, listingId } = req.body || {};
  const isItem = kind === core.KIND_ITEM;
  if (isItem ? !isUuid(listingId) : kind !== core.KIND_SEARCH || !core.cleanQuery(query)) {
    return sendError(res, 'bad-request');
  }
  const asked = await start(req, res);
  if (!asked) {
    return null;
  }
  try {
    const answer = await asked.service.add(
      asked.userId,
      isItem
        ? { kind, listingId: listingId.toLowerCase() }
        : { kind, query, label: typeof label === 'string' ? label : '' }
    );
    if (answer.problem === 'gone') {
      return sendError(res, 'login');
    }
    if (answer.problem) {
      return send(res, 409, { ok: false, error: answer.problem, max: core.maxAlerts() });
    }
    return sendOk(res, {
      id: answer.id,
      existed: answer.existed,
      count: answer.count,
      max: core.maxAlerts(),
    });
  } catch (e) {
    return failed(res, 'save', e);
  }
};

const remove = async (req, res) => {
  const { id } = req.body || {};
  if (typeof id !== 'string' || !ID_SHAPE.test(id)) {
    return sendError(res, 'bad-request');
  }
  const asked = await start(req, res);
  if (!asked) {
    return null;
  }
  try {
    const answer = await asked.service.remove(asked.userId, id);
    return answer.problem ? sendError(res, 'login') : sendOk(res, { count: answer.count });
  } catch (e) {
    return failed(res, 'remove', e);
  }
};

const pause = async (req, res) => {
  const { id, paused } = req.body || {};
  if (typeof id !== 'string' || !ID_SHAPE.test(id) || typeof paused !== 'boolean') {
    return sendError(res, 'bad-request');
  }
  const asked = await start(req, res);
  if (!asked) {
    return null;
  }
  try {
    const answer = await asked.service.pause(asked.userId, id, paused);
    return answer.problem ? sendError(res, 'login') : sendOk(res, { paused });
  } catch (e) {
    return failed(res, 'pause', e);
  }
};

// Tests only: a fresh brake
const resetForTests = () => {
  limit = createUserLimit({ perMinute: rules().perMinute || 30, perDay: rules().perDay || 400 });
};

module.exports = { save, remove, pause, resetForTests };
