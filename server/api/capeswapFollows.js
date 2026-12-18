/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): the server addresses. All answer 404 while
 * FOLLOW_SELLERS is off. All need a signed-in member, and a member only ever changes their own
 * list.
 *
 *   POST /api/capeswap/follows/follow     { userId }  follow that seller. Answers
 *                                         { ok, count, max }, or 409 with error 'limit'
 *                                         (100 sellers), or 403 with error 'cannot-follow'
 *                                         (a block between the two; it does not say who
 *                                         blocked whom), or 404 (no such seller).
 *   POST /api/capeswap/follows/unfollow   { userId }  stop following that seller
 *   GET  /api/capeswap/follows/mine       { followers } how many members follow the signed-in
 *                                         member. A number only, and only their own. null
 *                                         when it cannot be counted right now.
 *
 * Who a member follows is read by their own browser from their own account (the private data
 * only they can read), so there is no address for reading it. There is no address that names a
 * seller's followers, and nothing here could answer one.
 */
const settings = require('../../src/config/configCapeSwapBuying');
const core = require('../../src/util/capeswapFollowsCore');
const follows = require('../api-util/capeswapFollows');
const {
  createUserLimit,
  isUuid,
  requireUser,
  send,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const rules = () => settings.follows || {};

const log = entry => {
  // What happened only. Never who.
  console.log(`[capeswap-follows] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const newLimit = () =>
  createUserLimit({ perMinute: rules().perMinute || 30, perDay: rules().perDay || 300 });
let limit = newLimit();

/**
 * The signed-in member and the follows service, or null after the answer was sent.
 */
const start = async (req, res) => {
  if (!follows.isFollowsOn()) {
    sendError(res, 'not-found');
    return null;
  }
  const who = await requireUser(req, res);
  if (!who || !limit(res, who.userId)) {
    return null;
  }
  const service = follows.getFollows();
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

const follow = async (req, res) => {
  const { userId } = req.body || {};
  if (!isUuid(userId)) {
    return sendError(res, 'bad-request');
  }
  const asked = await start(req, res);
  if (!asked) {
    return null;
  }
  try {
    const answer = await asked.service.follow(asked.userId, userId);
    if (answer.problem === 'gone') {
      return sendError(res, 'login');
    }
    if (answer.problem === 'not-found') {
      return sendError(res, 'not-found');
    }
    if (answer.problem === 'limit') {
      return send(res, 409, { ok: false, error: 'limit', max: core.maxFollowing() });
    }
    if (answer.problem === 'blocked') {
      return send(res, 403, { ok: false, error: 'cannot-follow' });
    }
    if (answer.problem) {
      return sendError(res, 'bad-request');
    }
    return sendOk(res, { count: answer.count, max: core.maxFollowing() });
  } catch (e) {
    return failed(res, 'follow', e);
  }
};

const unfollow = async (req, res) => {
  const { userId } = req.body || {};
  if (!isUuid(userId)) {
    return sendError(res, 'bad-request');
  }
  const asked = await start(req, res);
  if (!asked) {
    return null;
  }
  try {
    const answer = await asked.service.unfollow(asked.userId, userId);
    return answer.problem ? sendError(res, 'login') : sendOk(res, { count: answer.count });
  } catch (e) {
    return failed(res, 'unfollow', e);
  }
};

const mine = async (req, res) => {
  const asked = await start(req, res);
  if (!asked) {
    return null;
  }
  try {
    return sendOk(res, { followers: await asked.service.countOf(asked.userId) });
  } catch (e) {
    return failed(res, 'mine', e);
  }
};

// Tests only: a fresh brake
const resetForTests = () => {
  limit = newLimit();
};

module.exports = { follow, unfollow, mine, resetForTests };
