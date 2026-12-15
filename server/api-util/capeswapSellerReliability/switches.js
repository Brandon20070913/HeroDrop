/**
 * CapeSwap seller reliability: which builds are on, on this server.
 *
 * A build is on when its Render setting says so (RELIABILITY_LATE_SHIPPING_ENABLED=true), or,
 * without that setting, when src/config/configSellerReliability.js says enabled: true. The
 * setting "false" always turns it off. Some builds also need a setting before they can run
 * (isReady below); until then they count as off.
 */
const configSellerReliability = require('../../../src/config/configSellerReliability');
const { hasPrivateStorage } = require('../capeswapFirsts/switches');

// lateShipping -> RELIABILITY_LATE_SHIPPING_ENABLED
const envNameOf = id =>
  `RELIABILITY_${id.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}_ENABLED`;

const buildOf = id => configSellerReliability.builds.find(b => b.id === id) || null;

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Build 1: the first day whose paid orders count ("YYYY-MM-DD"), or null when not set.
 */
const lateCountFrom = (env = process.env) => {
  const name = configSellerReliability.lateShipping?.countFromSetting;
  const value = `${(name && env[name]) || ''}`.trim();
  if (!DAY_PATTERN.test(value)) {
    return null;
  }
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
    ? value
    : null;
};

// Settings a build can't run without
const isReady = (id, env) => {
  if (id === 'lateShipping') {
    return lateCountFrom(env) !== null;
  }
  if (id === 'shipPhotoProof') {
    return hasPrivateStorage(env);
  }
  return true;
};

/**
 * @param {string} id e.g. 'lateShipping'
 * @param {Object?} env
 * @returns {boolean}
 */
const isReliabilityOn = (id, env = process.env) => {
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
 * Every build's on/off answer, for the browser: { lateShipping: false, ... }
 */
const reliabilitySwitches = (env = process.env) =>
  configSellerReliability.builds.reduce(
    (all, b) => ({ ...all, [b.id]: isReliabilityOn(b.id, env) }),
    {}
  );

module.exports = { envNameOf, isReliabilityOn, lateCountFrom, reliabilitySwitches };
