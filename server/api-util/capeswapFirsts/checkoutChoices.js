/**
 * CapeSwap 20 Firsts: what the buyer chose at checkout, checked by the server before the order
 * is made. The browser's word is never taken as it is.
 *
 * Pick Your Arrival (12): the order's protectedData.shipAfter ("YYYY-MM-DD") is kept only while
 * the feature is on and the day is one the buyer could pick (capeswapFirstsCore.js
 * shipAfterRange). The server adds the words for the seller's emails: shipAfterLabel
 * ("Mon, Dec 21") and shipByLabel (3 business days later, "Thu, Dec 24"). Anything else is
 * dropped, so the order ships as usual.
 *
 * Add a Protector (13): the order's protectedData.protectorType is set by the server only, from
 * the listing, when the order has a protector line, so the order page and the emails can say
 * "Pop protector" even if the seller changes the listing later.
 */
const configFirsts = require('../../../src/config/configFirsts');
const { PROTECTOR_LINE_CODE } = require('../../../src/util/capeswapFirstsCore');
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
  // protectorType is the server's to set (protectedDataWithProtector)
  const { shipAfter, shipAfterLabel, shipByLabel, protectorType, ...rest } = protectedData;
  const changed = [shipAfter, shipAfterLabel, shipByLabel, protectorType].some(
    v => v !== undefined
  );
  if (!changed) {
    return protectedData;
  }
  if (shipAfter === undefined) {
    return rest;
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

/**
 * The order's protected data with the protector's type, when the order has a protector line.
 *
 * @param {Object?} protectedData the checked protected data of the request
 * @param {Array} lineItems the order's line items, worked out by the server
 * @param {Object} listing the listing (its publicData.protectorType)
 * @returns {Object} { protectedData } to add to the request's params, or {}
 */
const protectorProtectedDataMaybe = (protectedData, lineItems, listing) => {
  const hasProtector = (lineItems || []).some(l => l.code === PROTECTOR_LINE_CODE);
  const protectorType = listing?.attributes?.publicData?.protectorType;
  return hasProtector && protectorType
    ? { protectedData: { ...(protectedData || {}), protectorType } }
    : {};
};

module.exports = { cleanShipAfter, withCheckedChoices, protectorProtectedDataMaybe };
