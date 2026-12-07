/**
 * CapeSwap seller numbers: start the background job that keeps each seller's sales count,
 * Trusted Seller status, rating and shipping time up to date. Called once from server/index.js
 * after the server starts listening.
 *
 * Off unless CAPESWAP_SELLER_STATS_ENABLED=true and both Integration API keys are set
 * (settings.js). Each look writes one log line, "[capeswap-seller-stats] {...}", with counts
 * only: never a name, an email or a key.
 */
const settings = require('./settings');
const { createIntegrationClient } = require('./integrationClient');
const { recountSeller } = require('./recountSeller');
const { createEventPoller } = require('./eventPoller');
const { startCollectionValues } = require('../capeswapCollectionValues');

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
  const poller = createEventPoller({
    client,
    recount: async sellerId => {
      const result = await recountSeller(client, sellerId);
      if (collectionValues) {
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
  logLine({ event: 'on', everyMinutes: settings.pollMs(env) / 60000 });

  return {
    stop: () => {
      clearTimeout(firstTimer);
      clearInterval(interval);
    },
  };
};

module.exports = { startSellerStats };
