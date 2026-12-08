/**
 * CapeSwap 20 Firsts: which features are on, worked out on the server.
 *
 * A feature is on when:
 *   - src/config/configFirsts.js says enabled: true, and
 *   - the environment does not say FIRSTS_<ID>_ENABLED=false (for example
 *     FIRSTS_RETAIL_CHECK_ENABLED=false turns Retail Check off), and
 *   - its outside service is set up, when it needs one (private photo storage for Receipt on
 *     File and Return Fingerprint).
 *
 * The answers go to the browser with the first page (see server/dataLoader.js), so a switched-off
 * feature is never drawn, not even for a moment.
 */
const configFirsts = require('../../../src/config/configFirsts');

const STORAGE_KEYS = [
  'PRIVATE_STORAGE_ENDPOINT',
  'PRIVATE_STORAGE_BUCKET',
  'PRIVATE_STORAGE_KEY_ID',
  'PRIVATE_STORAGE_SECRET',
];

// retailCheck -> FIRSTS_RETAIL_CHECK_ENABLED
const envNameOf = id => `FIRSTS_${id.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}_ENABLED`;

const hasPrivateStorage = (env = process.env) =>
  STORAGE_KEYS.every(key => typeof env[key] === 'string' && env[key].trim() !== '');

const featureOf = id => configFirsts.features.find(f => f.id === id) || null;

/**
 * @param {string} id a feature id from configFirsts.js
 * @param {Object?} env the environment (tests)
 * @returns {boolean}
 */
const isFirstOn = (id, env = process.env) => {
  const feature = featureOf(id);
  if (!feature || feature.enabled !== true) {
    return false;
  }
  const value = env[envNameOf(id)];
  if (typeof value === 'string' && value.trim().toLowerCase() === 'false') {
    return false;
  }
  if ((configFirsts.needsPrivateStorage || []).includes(id) && !hasPrivateStorage(env)) {
    return false;
  }
  return true;
};

/**
 * Every feature's on/off answer: { retailCheck: true, ... }
 */
const firstsSwitches = (env = process.env) =>
  configFirsts.features.reduce((all, f) => ({ ...all, [f.id]: isFirstOn(f.id, env) }), {});

/**
 * Express middleware: answers 404 while the feature is off, so its addresses look like they
 * don't exist.
 */
const requireFirst = id => (req, res, next) => {
  if (!isFirstOn(id)) {
    return res
      .status(404)
      .set('Cache-Control', 'no-store')
      .json({ ok: false, error: 'not-found' })
      .end();
  }
  return next();
};

module.exports = {
  envNameOf,
  firstsSwitches,
  hasPrivateStorage,
  isFirstOn,
  requireFirst,
  STORAGE_KEYS,
};
