/**
 * CapeSwap "best checkout, price check, offers, alerts": which builds are on, on this server.
 *
 * A build is on only when its own Render setting is the word "true" (CHECKOUT_FAST=true).
 * Without the setting, or with anything else in it, the build is off. The names are in
 * src/config/configCapeSwapBuying.js.
 */
const configBuying = require('../../../src/config/configCapeSwapBuying');
const { launchModeOf, isBuyingClosedMode } = require('../../../src/util/capeswapLaunchModeCore');

const flagOf = id => configBuying.flags.find(f => f.id === id) || null;

/**
 * @param {string} id e.g. 'checkoutFast'
 * @param {Object?} env the server's settings (tests)
 * @returns {boolean}
 */
const isBuyingOn = (id, env = process.env) => {
  const flag = flagOf(id);
  if (!flag) {
    return false;
  }
  const raw = env[flag.setting];
  return `${raw == null ? '' : raw}`.trim().toLowerCase() === 'true';
};

/**
 * Every build's on/off answer, for the browser: { checkoutFast: false }
 */
const buyingSwitches = (env = process.env) =>
  configBuying.flags.reduce((all, f) => ({ ...all, [f.id]: isBuyingOn(f.id, env) }), {});

// CapeSwap launch switch (LAUNCH_MODE): while buying is closed, the browser is told that offers
// are off, whatever their own setting says, so no offer button is drawn. The offer routes are
// closed on the server too (server/apiRouter.js).
const CLOSED_WHILE_SELLERS_ONLY = ['offers', 'offersAutopay'];

/**
 * The switches the browser gets with each page: buyingSwitches, with offers off while buying
 * is closed.
 */
const browserBuyingSwitches = (env = process.env) => {
  const switches = buyingSwitches(env);
  if (!isBuyingClosedMode(launchModeOf(env).mode)) {
    return switches;
  }
  return CLOSED_WHILE_SELLERS_ONLY.reduce((all, id) => ({ ...all, [id]: false }), switches);
};

module.exports = { isBuyingOn, buyingSwitches, browserBuyingSwitches };
