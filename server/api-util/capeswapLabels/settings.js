/**
 * CapeSwap labels, Build 1: is the feature on, and is the key usable?
 *
 * On only when all of these hold:
 *   - CAPESWAP_LABELS_ENABLED=true (the one switch; it starts off),
 *   - SHIPPO_API_TOKEN is a TEST key (it starts "shippo_test_"); a live key ("shippo_live_")
 *     or anything else is refused,
 *   - the Integration API keys are set (the label is saved on the order with them),
 *   - this is not the live site, unless CAPESWAP_LABELS_ALLOW_LIVE=true (see below).
 *
 * Production lock (December 18, 2026): on the live site (main address capeswap.com or
 * www.capeswap.com, or a live Stripe key pk_live_) CapeSwap labels and the seller-pays
 * deduction stay off even when their switches say "true". Only the extra setting
 * CAPESWAP_LABELS_ALLOW_LIVE=true lifts the lock, on purpose. Staging is not the live site.
 *
 * Nothing here ever returns, prints or logs the key itself.
 */
const configLabels = require('../../../src/config/configCapeSwapLabels');
const { hasIntegrationKeys } = require('../capeswapIntegration');
const { isLiveSite } = require('../capeswapSite');

// The setting that lets CapeSwap labels run on the live site
const ALLOW_LIVE_SETTING = 'CAPESWAP_LABELS_ALLOW_LIVE';

const TEST_PREFIX = 'shippo_test_';
const LIVE_PREFIX = 'shippo_live_';

/**
 * The key from the server's settings, or null. Server code only: never send it anywhere but
 * the label company.
 */
const keyOf = (env = process.env) => {
  const raw = env[configLabels.keySetting];
  const key = `${raw == null ? '' : raw}`.trim();
  return key === '' ? null : key;
};

/**
 * What kind of key the server has, without showing it.
 *
 * @param {Object?} env
 * @returns {'ok'|'missing'|'live'|'not-test'}
 */
const keyStatus = (env = process.env) => {
  const key = keyOf(env);
  if (!key) {
    return 'missing';
  }
  if (key.startsWith(LIVE_PREFIX)) {
    return 'live';
  }
  return key.startsWith(TEST_PREFIX) && key.length > TEST_PREFIX.length ? 'ok' : 'not-test';
};

const isTrue = raw => `${raw == null ? '' : raw}`.trim().toLowerCase() === 'true';

/**
 * Is this the live site, with CAPESWAP_LABELS_ALLOW_LIVE not set to "true"? Then CapeSwap
 * labels and the seller-pays deduction stay off whatever their switches say.
 */
const isProductionLocked = (env = process.env) =>
  isLiveSite(env) && !isTrue(env[ALLOW_LIVE_SETTING]);

/**
 * Does the switch itself say "true"? (Before the production lock.)
 */
const isSwitchSet = (env = process.env) => isTrue(env[configLabels.switchSetting]);

/**
 * Is the switch on? (Only the word "true" turns it on, and never on the live site without
 * CAPESWAP_LABELS_ALLOW_LIVE=true.)
 */
const isSwitchOn = (env = process.env) => isSwitchSet(env) && !isProductionLocked(env);

/**
 * Why CapeSwap labels are off, or null when they can run.
 *
 * @param {Object?} env
 * @returns {null|'switch-off'|'production-locked'|'no-key'|'live-key-refused'|'not-a-test-key'|'no-integration-keys'}
 */
const offReason = (env = process.env) => {
  if (!isSwitchSet(env)) {
    return 'switch-off';
  }
  if (isProductionLocked(env)) {
    return 'production-locked';
  }
  const status = keyStatus(env);
  if (status === 'missing') {
    return 'no-key';
  }
  if (status === 'live') {
    return 'live-key-refused';
  }
  if (status !== 'ok') {
    return 'not-a-test-key';
  }
  if (!hasIntegrationKeys(env)) {
    return 'no-integration-keys';
  }
  return null;
};

const isLabelsReady = (env = process.env) => offReason(env) === null;

module.exports = {
  ALLOW_LIVE_SETTING,
  keyOf,
  keyStatus,
  isSwitchSet,
  isSwitchOn,
  isProductionLocked,
  offReason,
  isLabelsReady,
  TEST_PREFIX,
  LIVE_PREFIX,
};
