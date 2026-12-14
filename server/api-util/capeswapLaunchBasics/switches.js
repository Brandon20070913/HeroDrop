/**
 * CapeSwap launch basics: which builds are on, worked out on the server.
 *
 * A build is on when the server's environment says LAUNCH_<ID>_ENABLED=true, or says nothing
 * and src/config/configLaunchBasics.js says enabled: true. LAUNCH_<ID>_ENABLED=false always
 * turns it off. (For example LAUNCH_US_ONLY_ENABLED=true.)
 *
 * The answers go to the browser with the first page (see server/dataLoader.js), so a
 * switched-off build is never drawn, not even for a moment.
 */
const configLaunchBasics = require('../../../src/config/configLaunchBasics');
const configPayoutAfterDelivery = require('../../../src/config/configPayoutAfterDelivery');
const { fromVersionOf } = require('../../../src/util/capeswapPayoutAfterDeliveryCore');

// usOnly -> LAUNCH_US_ONLY_ENABLED
const envNameOf = id => `LAUNCH_${id.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}_ENABLED`;

const buildOf = id => configLaunchBasics.builds.find(b => b.id === id) || null;

/**
 * Build 5: the first order process version with the "carrier delivered" step, from the
 * server's LAUNCH_PAYOUT_FROM_PROCESS_VERSION, or null.
 *
 * @param {Object?} env
 * @returns {number|null}
 */
const payoutFromVersion = (env = process.env) =>
  fromVersionOf(env[configPayoutAfterDelivery.fromVersionSetting]);

// Settings a build can't run without: until they are set, the build counts as off
const isReady = (id, env) => id !== 'payoutAfterDelivery' || payoutFromVersion(env) !== null;

/**
 * @param {string} id a build id from configLaunchBasics.js
 * @param {Object?} env the environment (tests)
 * @returns {boolean}
 */
const isLaunchBasicOn = (id, env = process.env) => {
  const build = buildOf(id);
  if (!build) {
    return false;
  }
  const raw = env[envNameOf(id)];
  const value = `${raw == null ? '' : raw}`.trim().toLowerCase();
  if (value === 'false') {
    return false;
  }
  return (value === 'true' || build.enabled === true) && isReady(id, env);
};

/**
 * Every build's on/off answer: { usOnly: false, ... }
 */
const launchBasicSwitches = (env = process.env) =>
  configLaunchBasics.builds.reduce(
    (all, b) => ({ ...all, [b.id]: isLaunchBasicOn(b.id, env) }),
    {}
  );

/**
 * The settings the browser needs besides the switches: { payoutFromVersion }.
 */
const launchBasicSettings = (env = process.env) => ({
  payoutFromVersion: isLaunchBasicOn('payoutAfterDelivery', env) ? payoutFromVersion(env) : null,
});

module.exports = {
  envNameOf,
  isLaunchBasicOn,
  launchBasicSwitches,
  launchBasicSettings,
  payoutFromVersion,
};
