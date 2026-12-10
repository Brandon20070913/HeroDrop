/**
 * CapeSwap "22 features": which features are on, worked out on the server.
 *
 * A feature is on when the server's environment says FEATURE_<ID>_ENABLED=true, or says
 * nothing and src/config/configFeatures22.js says enabled: true. FEATURE_<ID>_ENABLED=false
 * always turns it off. (For example FEATURE_DEAL_BLOCKER_ENABLED=false.)
 *
 * The answers go to the browser with the first page (see server/dataLoader.js), so a
 * switched-off feature is never drawn, not even for a moment.
 */
const configFeatures22 = require('../../../src/config/configFeatures22');

// dealBlocker -> FEATURE_DEAL_BLOCKER_ENABLED
const envNameOf = id =>
  `FEATURE_${id.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}_ENABLED`;

const featureOf = id => configFeatures22.features.find(f => f.id === id) || null;

/**
 * @param {string} id a feature id from configFeatures22.js
 * @param {Object?} env the environment (tests)
 * @returns {boolean}
 */
const isFeature22On = (id, env = process.env) => {
  const feature = featureOf(id);
  if (!feature) {
    return false;
  }
  const value = `${env[envNameOf(id)] == null ? '' : env[envNameOf(id)]}`.trim().toLowerCase();
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  return feature.enabled === true;
};

/**
 * Every feature's on/off answer: { dealBlocker: true, ... }
 */
const feature22Switches = (env = process.env) =>
  configFeatures22.features.reduce((all, f) => ({ ...all, [f.id]: isFeature22On(f.id, env) }), {});

/**
 * Express middleware: answers 404 while the feature is off, so its addresses look like they
 * don't exist.
 */
const requireFeature22 = id => (req, res, next) => {
  if (!isFeature22On(id)) {
    return res
      .status(404)
      .set('Cache-Control', 'no-store')
      .json({ ok: false, error: 'not-found' })
      .end();
  }
  return next();
};

module.exports = { envNameOf, feature22Switches, isFeature22On, requireFeature22 };
