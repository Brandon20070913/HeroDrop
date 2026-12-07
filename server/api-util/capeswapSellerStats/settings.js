/**
 * CapeSwap seller numbers (Trusted Seller badge, sales count, rating, shipping time): every
 * setting in one place. Server only.
 *
 * The server reads orders and writes each seller's numbers into their user metadata with
 * Sharetribe's Integration API. That needs its own key pair, made in Sharetribe Console
 * (Build > Advanced > Applications > "Add new" > Integration API). The two values are read from
 * the server's environment, never from a file in the code:
 * - on your computer: two lines in the .env file,
 * - on Render: the service's Environment page.
 *
 *   SHARETRIBE_INTEGRATION_CLIENT_ID=...
 *   SHARETRIBE_INTEGRATION_CLIENT_SECRET=...
 *   CAPESWAP_SELLER_STATS_ENABLED=true
 *
 * Without them the site works as before: nobody's numbers change, and a profile shows only
 * what is already saved.
 */

const CLIENT_ID_VAR = 'SHARETRIBE_INTEGRATION_CLIENT_ID';
const CLIENT_SECRET_VAR = 'SHARETRIBE_INTEGRATION_CLIENT_SECRET';
const SWITCH_VAR = 'CAPESWAP_SELLER_STATS_ENABLED';

// How often the server looks for finished orders and new reviews, in minutes.
// Override with CAPESWAP_SELLER_STATS_POLL_MINUTES (1 to 60).
const DEFAULT_POLL_MINUTES = 5;

// When the server starts, it reads back this many hours of order events, so nothing is missed
// while it was asleep or being deployed. Sharetribe keeps events for 7 days in Dev and Test and
// 90 days in Live. Override with CAPESWAP_SELLER_STATS_LOOKBACK_HOURS.
const DEFAULT_LOOKBACK_HOURS = 7 * 24 - 1;
const MAX_LOOKBACK_HOURS = 90 * 24 - 1;

// The first look happens this long after the server starts, so start-up stays quick
const FIRST_POLL_DELAY_MS = 30 * 1000;

const numberBetween = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
};

const hasKeys = (env = process.env) => !!env[CLIENT_ID_VAR] && !!env[CLIENT_SECRET_VAR];

/**
 * The job runs only when the switch says exactly "true" and both keys are set.
 *
 * @param {Object?} env the environment, process.env by default
 * @returns {boolean}
 */
const isEnabled = (env = process.env) => env[SWITCH_VAR] === 'true' && hasKeys(env);

const credentials = (env = process.env) => ({
  clientId: env[CLIENT_ID_VAR],
  clientSecret: env[CLIENT_SECRET_VAR],
});

const pollMs = (env = process.env) =>
  numberBetween(env.CAPESWAP_SELLER_STATS_POLL_MINUTES, 1, 60, DEFAULT_POLL_MINUTES) * 60 * 1000;

const lookbackMs = (env = process.env) =>
  numberBetween(
    env.CAPESWAP_SELLER_STATS_LOOKBACK_HOURS,
    1,
    MAX_LOOKBACK_HOURS,
    DEFAULT_LOOKBACK_HOURS
  ) *
  60 *
  60 *
  1000;

module.exports = {
  CLIENT_ID_VAR,
  CLIENT_SECRET_VAR,
  SWITCH_VAR,
  FIRST_POLL_DELAY_MS,
  hasKeys,
  isEnabled,
  credentials,
  pollMs,
  lookbackMs,
};
