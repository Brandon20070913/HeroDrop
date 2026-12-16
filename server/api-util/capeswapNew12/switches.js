/**
 * CapeSwap "the new 12 features": which features are on, on this server.
 *
 * A feature is on when its Render setting says so (NEW12_SHIPS_FROM_ENABLED=true), or, without
 * that setting, when src/config/configNew12.js says enabled: true. The setting "false" always
 * turns it off. Some features also need other settings before they can run (isReady below);
 * until then they count as off.
 */
const configNew12 = require('../../../src/config/configNew12');
const { hasPrivateStorage } = require('../capeswapFirsts/switches');
const { hasBillingKey } = require('./stripeBilling');
const { hasIntegrationKeys } = require('../capeswapIntegration');

// shipsFrom -> NEW12_SHIPS_FROM_ENABLED
const envNameOf = id => `NEW12_${id.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}_ENABLED`;

const featureOf = id => configNew12.features.find(f => f.id === id) || null;

// Settings a feature can't run without: { featureId: env => boolean }
const READY_CHECKS = {
  // The photos are kept in the private photo storage
  disputePhotos: hasPrivateStorage,
  // Stripe is read with a read-only key (stripeBilling.js)
  membershipBilling: hasBillingKey,
  // Earnings are written on the orders, and read back, with the Integration API
  rewards: hasIntegrationKeys,
};

/**
 * @param {string} id e.g. 'shipsFrom'
 * @param {Object?} env
 * @returns {boolean}
 */
const isNew12On = (id, env = process.env) => {
  const feature = featureOf(id);
  if (!feature) {
    return false;
  }
  const raw = env[envNameOf(id)];
  const value = `${raw == null ? '' : raw}`.trim().toLowerCase();
  if (value === 'false') {
    return false;
  }
  const isReady = READY_CHECKS[id] ? READY_CHECKS[id](env) : true;
  return (value === 'true' || feature.enabled === true) && isReady;
};

/**
 * Every feature's on/off answer, for the browser: { shipsFrom: false, ... }
 */
const new12Switches = (env = process.env) =>
  configNew12.features.reduce((all, f) => ({ ...all, [f.id]: isNew12On(f.id, env) }), {});

module.exports = { envNameOf, isNew12On, new12Switches, READY_CHECKS };
