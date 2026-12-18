/**
 * CapeSwap labels, Build 1: the setup check and the one place that makes label clients.
 *
 * When the server starts with the switch on, it checks the key once and writes ONE clear line
 * in the server log (Render > Logs, search "capeswap-labels"), for example:
 *
 *   [capeswap-labels] {"event":"on","mode":"test"}
 *   [capeswap-labels] {"event":"off","reason":"no-key","fix":"..."}
 *   [capeswap-labels] {"event":"off","reason":"live-key-refused","fix":"..."}
 *   [capeswap-labels] {"event":"off","reason":"key-rejected","fix":"..."}
 *
 * A live key is reported even while the switch is off. If the label company refuses the key
 * later (a 401), CapeSwap labels turn themselves off until the server restarts.
 *
 * The log never carries the key, an address, a name or a tracking number.
 */
const configLabels = require('../../../src/config/configCapeSwapLabels');
const { createShippo } = require('./shippo');
const { isSwitchSet, keyStatus, offReason } = require('./settings');

// What each problem means, in plain words, for the log and the admin status page
const FIXES = {
  'no-key': 'Add the test key to the SHIPPO_API_TOKEN setting.',
  'live-key-refused':
    'SHIPPO_API_TOKEN holds a live key (shippo_live_...). CapeSwap labels take test keys only until February: put the test key (shippo_test_...) there.',
  'not-a-test-key':
    'SHIPPO_API_TOKEN does not look like a test key. It should start with shippo_test_.',
  'key-rejected':
    'The label company refused the key in SHIPPO_API_TOKEN. Copy the test key again from its API page and restart.',
  'production-locked':
    'This is the live site: CapeSwap labels and the seller-pays deduction stay off here even with their switches on. Set CAPESWAP_LABELS_ALLOW_LIVE=true only once live labels are approved.',
  'no-integration-keys':
    'Set SHARETRIBE_INTEGRATION_CLIENT_ID and SHARETRIBE_INTEGRATION_CLIENT_SECRET: labels are saved on orders with them.',
};

const state = { keyRejected: false, lastCheck: null };

const defaultLog = entry => {
  console.log(`[capeswap-labels] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const markKeyRejected = () => {
  state.keyRejected = true;
};

/**
 * Why CapeSwap labels are off right now, or null when they're on.
 */
const currentOffReason = (env = process.env) =>
  offReason(env) || (state.keyRejected ? 'key-rejected' : null);

/**
 * Are CapeSwap labels on? (The browser gets this answer with the first page.)
 */
const isLabelsOn = (env = process.env) => currentOffReason(env) === null;

/**
 * A label client. Throws a LabelError when the key can't be used.
 *
 * @param {Object?} options { env, transport, accountId } (see shippo.js)
 */
const labelsShippo = ({ env = process.env, transport, accountId = null } = {}) =>
  createShippo({
    env,
    accountId,
    onKeyRejected: markKeyRejected,
    ...(transport ? { transport } : {}),
  });

/**
 * The check at start-up. Never throws.
 *
 * @param {Object?} options { env, transport, log }
 * @returns {Promise<string>} what it logged: 'on', 'off' or 'check-failed'
 */
const checkLabelsSetup = async ({ env = process.env, transport, log = defaultLog } = {}) => {
  // The switch itself: with it on, the live-site lock is reported below as 'production-locked'
  if (!isSwitchSet(env)) {
    if (keyStatus(env) === 'live') {
      log({ event: 'warning', reason: 'live-key-refused', fix: FIXES['live-key-refused'] });
    }
    return 'off';
  }
  const reason = offReason(env);
  if (reason) {
    state.lastCheck = { at: new Date().toISOString(), result: reason };
    log({ event: 'off', reason, fix: FIXES[reason] });
    return 'off';
  }
  try {
    await labelsShippo({ env, transport }).checkKey();
    state.keyRejected = false;
    state.lastCheck = { at: new Date().toISOString(), result: 'ok' };
    log({ event: 'on', mode: 'test' });
    return 'on';
  } catch (e) {
    const code = e?.code || 'no-answer';
    state.lastCheck = { at: new Date().toISOString(), result: code };
    if (code === 'key-rejected') {
      log({ event: 'off', reason: code, fix: FIXES[code] });
      return 'off';
    }
    // The label company didn't answer: stay on, each click will try again
    log({ event: 'check-failed', reason: code });
    return 'check-failed';
  }
};

/**
 * For the admin status address: on/off, why, and the last check. Never the key.
 */
const labelsStatus = (env = process.env) => {
  const reason = currentOffReason(env);
  return {
    on: reason === null,
    reason,
    fix: reason ? FIXES[reason] || null : null,
    key: {
      ok: 'test key',
      missing: 'none',
      live: 'live key (refused)',
      'not-test': 'not a test key',
    }[keyStatus(env)],
    lastCheck: state.lastCheck,
    // Build 5: CapeSwap's token for the tracking address is set (never the token itself)
    trackingAddress:
      `${env[configLabels.webhookTokenSetting] || ''}`.trim().length >=
      configLabels.webhookTokenMinLength,
  };
};

// Tests only
const resetLabelsSetupForTests = () => {
  state.keyRejected = false;
  state.lastCheck = null;
};

module.exports = {
  FIXES,
  checkLabelsSetup,
  currentOffReason,
  isLabelsOn,
  labelsShippo,
  labelsStatus,
  markKeyRejected,
  resetLabelsSetupForTests,
  log: defaultLog,
};
