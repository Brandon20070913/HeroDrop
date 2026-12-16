/**
 * CapeSwap labels, Build 1: is the feature on, and is the key usable?
 *
 * On only when all of these hold:
 *   - CAPESWAP_LABELS_ENABLED=true (the one switch; it starts off),
 *   - SHIPPO_API_TOKEN is a TEST key (it starts "shippo_test_"); a live key ("shippo_live_")
 *     or anything else is refused,
 *   - the Integration API keys are set (the label is saved on the order with them).
 *
 * Nothing here ever returns, prints or logs the key itself.
 */
const configLabels = require('../../../src/config/configCapeSwapLabels');
const { hasIntegrationKeys } = require('../capeswapIntegration');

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

/**
 * Is the switch on? (Only the word "true" turns it on.)
 */
const isSwitchOn = (env = process.env) => {
  const raw = env[configLabels.switchSetting];
  return `${raw == null ? '' : raw}`.trim().toLowerCase() === 'true';
};

/**
 * Why CapeSwap labels are off, or null when they can run.
 *
 * @param {Object?} env
 * @returns {null|'switch-off'|'no-key'|'live-key-refused'|'not-a-test-key'|'no-integration-keys'}
 */
const offReason = (env = process.env) => {
  if (!isSwitchOn(env)) {
    return 'switch-off';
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
  keyOf,
  keyStatus,
  isSwitchOn,
  offReason,
  isLabelsReady,
  TEST_PREFIX,
  LIVE_PREFIX,
};
