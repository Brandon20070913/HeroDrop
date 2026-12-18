/**
 * CapeSwap launch switch, on the server: is buying open, and the firm refusal while it is not.
 *
 * Settings: src/config/configCapeSwapLaunchMode.js (LAUNCH_MODE, LAUNCH_BUYING_OPENS).
 * Rules: src/util/capeswapLaunchModeCore.js.
 *
 * While LAUNCH_MODE is not "open":
 * - /api/initiate-privileged refuses every real (not speculative) order start,
 * - /api/transition-privileged refuses every step that starts or pays a purchase or an offer,
 * - the offers build counts as off (server/api-util/capeswapBuying/switches.js), so every
 *   /api/capeswap/offers route answers 404 and automatic offer payment never runs.
 */
const {
  launchModeOf,
  isBuyingClosedMode,
  isClosedStep,
} = require('../../src/util/capeswapLaunchModeCore');

// The answer's error code, read by the browser (src/util/capeswapLaunchMode.js)
const BUYING_CLOSED_CODE = 'capeswap-buying-closed';

const launchMode = (env = process.env) => launchModeOf(env);

const isBuyingClosed = (env = process.env) => isBuyingClosedMode(launchModeOf(env).mode);

/**
 * Should this request be refused because buying is closed?
 *
 * @param {Object} args
 * @param {'initiate'|'transition'} args.kind which endpoint asks
 * @param {string?} args.transition the order step
 * @param {boolean} args.isSpeculative a price preview only (no order is made)
 * @param {Object?} env
 * @returns {boolean}
 */
const isRefusedWhileClosed = ({ kind, transition, isSpeculative }, env = process.env) => {
  if (!isBuyingClosed(env) || isSpeculative) {
    return false;
  }
  // Every order the server starts for a browser is a purchase (the only other start, a
  // message to the seller, goes to Sharetribe directly and takes no payment).
  return kind === 'initiate' ? true : isClosedStep(transition);
};

/**
 * Send the refusal: 403, with the day buying opens.
 *
 * @param {Object} res Express response
 * @param {Object?} env
 */
const sendBuyingClosed = (res, env = process.env) => {
  const { buyingOpens } = launchModeOf(env);
  res
    .status(403)
    .set('Content-Type', 'application/json')
    .send(
      JSON.stringify({
        name: 'BuyingClosed',
        message: `Buying opens ${buyingOpens}.`,
        status: 403,
        statusText: 'Forbidden',
        data: { code: BUYING_CLOSED_CODE, buyingOpens },
      })
    )
    .end();
};

module.exports = {
  BUYING_CLOSED_CODE,
  isBuyingClosed,
  isRefusedWhileClosed,
  launchMode,
  sendBuyingClosed,
};
