/**
 * CapeSwap "the new 12 features", 12: the signed-in member's CapeSwap Rewards, for the Premium
 * page and the checkout's "Use my rewards" choice.
 *
 *   GET /api/capeswap/rewards
 *       answers { ok, currency: 'USD', balanceCents, earnedThisMonthCents, monthlyCapCents }
 *
 * Worked out from the member's own orders, read with their own session
 * (server/api-util/capeswapNew12/rewards.js): only they can see it. It only reads. 404 while
 * Rewards is off (NEW12_REWARDS_ENABLED, with the Integration API keys).
 */
const { isNew12On } = require('../api-util/capeswapNew12/switches');
const { readBalance } = require('../api-util/capeswapNew12/rewards');
const core = require('../../src/util/capeswapRewardsCore');
const {
  createUserLimit,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const limit = createUserLimit({ perMinute: 20, perDay: 500 });
const log = entry => {
  // What happened only. Never a person or an amount.
  console.log(`[capeswap-rewards] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const balance = async (req, res, { env = process.env, now } = {}) => {
  if (!isNew12On('rewards', env)) {
    return sendError(res, 'not-found');
  }
  try {
    const me = await requireUser(req, res);
    if (!me) {
      return null;
    }
    if (!limit(res, me.userId)) {
      return null;
    }
    const found = await readBalance(me.sdk, now == null ? {} : { now });
    return sendOk(res, {
      currency: core.REWARDS_CURRENCY,
      balanceCents: found.balanceCents,
      earnedThisMonthCents: found.earnedThisMonthCents,
      monthlyCapCents: found.monthlyCapCents,
    });
  } catch (e) {
    log({ event: 'balance-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

module.exports = { balance };
