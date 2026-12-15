/**
 * CapeSwap seller numbers: start the background job that keeps each seller's sales count,
 * Trusted Seller status, rating and shipping time up to date. Called once from server/index.js
 * after the server starts listening.
 *
 * Off unless CAPESWAP_SELLER_STATS_ENABLED=true and both Integration API keys are set
 * (settings.js). With the trust switch "sellerBadges" on, it also runs a daily pass over every
 * seller (dailyPass.js), so badges with a time window drop off when the days pass. Each look writes one log line, "[capeswap-seller-stats] {...}", with counts
 * only: never a name, an email or a key.
 */
const settings = require('./settings');
const { createIntegrationClient } = require('./integrationClient');
const { recountSeller } = require('./recountSeller');
const { createEventPoller } = require('./eventPoller');
const { createDailyPass } = require('./dailyPass');
const { createStripeIdentity } = require('./stripeIdentity');
const trust = require('../../../src/config/configCapeSwapTrust');
const { startCollectionValues } = require('../capeswapCollectionValues');
const { isReliabilityOn } = require('../capeswapSellerReliability/switches');

const logLine = entry => {
  console.log(`[capeswap-seller-stats] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * @param {Object?} env the environment, process.env by default
 * @returns {{ stop: Function }|null} null when the job is off
 */
const startSellerStats = (env = process.env) => {
  if (!settings.isEnabled(env)) {
    if (env[settings.SWITCH_VAR] === 'true') {
      logLine({ event: 'off', reason: 'Integration API keys are not set' });
    }
    return null;
  }

  const client = createIntegrationClient(settings.credentials(env));
  // CapeSwap collection values run with this job, on the same client (one pace for both)
  const collectionValues = startCollectionValues({ client, env });
  const stripeKey = settings.stripeKey(env);
  const stripeIdentity = stripeKey ? createStripeIdentity({ key: stripeKey }) : null;
  const recount = sellerId => recountSeller(client, sellerId, { stripeIdentity });
  const poller = createEventPoller({
    client,
    recount: async (sellerId, { asSeller = true } = {}) => {
      const result = await recount(sellerId);
      // Trust rebuild 6-2: a member counted only as the buyer of an order sold nothing
      if (collectionValues && asSeller) {
        await collectionValues.sellerChanged(sellerId);
      }
      return result;
    },
    lookbackMs: settings.lookbackMs(env),
    log: logLine,
  });

  const firstTimer = setTimeout(() => poller.pollOnce(), settings.FIRST_POLL_DELAY_MS);
  const interval = setInterval(() => poller.pollOnce(), settings.pollMs(env));
  // The job never keeps the server process alive on its own
  firstTimer.unref?.();
  interval.unref?.();

  // Trust rebuild 3-3: the daily pass over every seller. Seller reliability Build 1 needs it
  // too: an order becomes late with no new step, so only the daily pass sees it.
  const daily =
    trust.switches?.sellerBadges === true || isReliabilityOn('lateShipping', env)
      ? createDailyPass({ client, recount, log: logLine })
      : null;
  const dailyTimers = daily
    ? [
        setTimeout(() => daily.runOnce(), settings.FIRST_DAILY_DELAY_MS),
        setInterval(() => daily.runOnce(), settings.dailyMs(env)),
      ]
    : [];
  dailyTimers.forEach(t => t.unref?.());

  logLine({
    event: 'on',
    everyMinutes: settings.pollMs(env) / 60000,
    dailyEveryHours: daily ? settings.dailyMs(env) / 3600000 : null,
    stripeCheck: !!stripeIdentity,
  });

  return {
    stop: () => {
      clearTimeout(firstTimer);
      clearInterval(interval);
      dailyTimers.forEach(t => {
        clearTimeout(t);
        clearInterval(t);
      });
    },
  };
};

module.exports = { startSellerStats };
