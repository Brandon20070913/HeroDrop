/**
 * CapeSwap 20 Firsts: what the buyer chose at checkout, checked by the server before the order
 * is made. The browser's word is never taken as it is.
 *
 * Pick Your Arrival (12): the order's protectedData.shipAfter ("YYYY-MM-DD") is kept only while
 * the feature is on and the day is one the buyer could pick (capeswapFirstsCore.js
 * shipAfterRange). The server adds the words for the seller's emails: shipAfterLabel
 * ("Mon, Dec 21") and shipByLabel (3 business days later, "Thu, Dec 24"). Anything else is
 * dropped, so the order ships as usual.
 */
const configFirsts = require('../../../src/config/configFirsts');
const core = require('../../../src/util/capeswapFirstsCore');
const { isFirstOn } = require('./switches');

const rulesFor = today => ({
  today,
  maxDays: configFirsts.shipAfterMaxDays,
  cancelDays: configFirsts.autoCancelDays,
  marginDays: configFirsts.shipAfterMarginDays,
  businessDays: configFirsts.shipBusinessDays,
});

/**
 * The order's protected data with a checked "Ship after" day, or without one.
 *
 * @param {Object?} protectedData from the browser
 * @param {Object} [options] { now, env } for tests
 * @returns {Object?}
 */
const cleanShipAfter = (protectedData, { now = Date.now(), env = process.env } = {}) => {
  if (!protectedData || typeof protectedData !== 'object') {
    return protectedData;
  }
  const { shipAfter, shipAfterLabel, shipByLabel, ...rest } = protectedData;
  if (shipAfter === undefined && shipAfterLabel === undefined && shipByLabel === undefined) {
    return protectedData;
  }
  if (!isFirstOn('pickArrival', env)) {
    return rest;
  }
  // The buyer's today can be a day behind or ahead of the server's (time zones)
  const serverToday = core.wallClock(new Date(now), 'UTC').day;
  const allowed = [-1, 0, 1].some(offset =>
    core.isShipAfterAllowed(shipAfter, rulesFor(core.addCalendarDays(serverToday, offset)))
  );
  if (!allowed) {
    return rest;
  }
  const shipBy = core.addBusinessDays(shipAfter, configFirsts.shipBusinessDays);
  return {
    ...rest,
    shipAfter,
    shipAfterLabel: core.dayLabel(shipAfter),
    shipByLabel: core.dayLabel(shipBy),
  };
};

/**
 * The request's body params with the buyer's checkout choices checked.
 *
 * @param {Object} bodyParams { transition, params: { protectedData, ... } }
 * @param {Object} [options] { now, env } for tests
 * @returns {Object}
 */
const withCheckedChoices = (bodyParams, options) => {
  const protectedData = bodyParams?.params?.protectedData;
  if (!protectedData) {
    return bodyParams;
  }
  return {
    ...bodyParams,
    params: { ...bodyParams.params, protectedData: cleanShipAfter(protectedData, options) },
  };
};

module.exports = { cleanShipAfter, withCheckedChoices };
