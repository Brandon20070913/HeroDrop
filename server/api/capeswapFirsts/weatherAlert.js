/**
 * CapeSwap 20 Firsts: Heat & Rain Alert (14), for the seller's order page.
 *
 *   GET  /api/firsts/weather?transactionId=...
 *        For the seller of an order that is ready to ship (paid, to be shipped, in the US). Checks
 *        the next 4 days of forecast at the buyer's ZIP and the seller's ship-from ZIP and answers
 *        { alert: { heat, rain } | null, needsShipFromZip }. When an alert shows, it is saved in
 *        the order's metadata.weatherAlert, so the buyer's order page can say "Your seller is
 *        timing this shipment around the weather."
 *   POST /api/firsts/weather/ship-from   { zip }
 *        Saves the seller's ship-from ZIP in their private data (shipFromZip), once.
 *
 * Only map points go to the weather service (zipPoints.js), never an address. Outside the US, or
 * when the forecast fails, the answer has no alert and the page shows nothing. Both addresses
 * answer "not found" while the feature is off.
 */
const core = require('../../../src/util/capeswapFirstsCore');
const { isFirstOn } = require('../../api-util/capeswapFirsts/switches');
const { getIntegrationClient } = require('../../api-util/capeswapIntegration');
const { idOf } = require('../../api-util/capeswapFirsts/integration');
const { cleanZip, pointOfZip } = require('../../api-util/capeswapFirsts/zipPoints');
const { createForecastCache, weatherAlertFor } = require('../../api-util/capeswapFirsts/weather');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../../api-util/capeswapFirsts/routeHelpers');

const FEATURE = 'weatherAlert';
// (CapeSwap offers, Build 6: an accepted offer's payment is a paid step too)
const READY_TO_SHIP_STEPS = require('../../../src/util/capeswapOffersCore').PAID_STEPS;
const US_NAMES = ['US', 'USA', 'UNITED STATES', 'UNITED STATES OF AMERICA'];
const checkLimit = createUserLimit({ perMinute: 10, perDay: 300 });
const zipLimit = createUserLimit({ perMinute: 5, perDay: 30 });
const defaultForecast = createForecastCache();

const log = entry => {
  // What happened only. Never a person, a place or a ZIP.
  console.log(`[capeswap-firsts-weather] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const isUsAddress = address =>
  !!address && US_NAMES.includes(`${address.country || ''}`.trim().toUpperCase());

// The alert as saved, without when it was checked
const sameAlert = (a, b) =>
  JSON.stringify({ heat: a?.heat || null, rain: a?.rain || null }) ===
  JSON.stringify({ heat: b?.heat || null, rain: b?.rain || null });

/**
 * GET /api/firsts/weather?transactionId=...
 */
const check = async (req, res, { now = Date.now(), forecast = defaultForecast } = {}) => {
  if (!isFirstOn(FEATURE)) {
    return sendError(res, 'not-found');
  }
  const transactionId = req.query?.transactionId;
  if (!isUuid(transactionId)) {
    return sendError(res, 'bad-request');
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  try {
    const who = await requireUser(req, res);
    if (!who || !checkLimit(res, who.userId)) {
      return null;
    }
    const shown = await client.get('transactions/show', { id: transactionId, include: 'provider' });
    const tx = shown?.data;
    if (!tx || idOf(tx.relationships?.provider?.data?.id) !== who.userId) {
      // Only the seller: anyone else gets the answer for an order that doesn't exist
      return sendError(res, 'not-found');
    }
    const { lastTransition, protectedData = {}, metadata = {} } = tx.attributes || {};
    const address = protectedData.shippingDetails?.address;
    const buyerPoint =
      READY_TO_SHIP_STEPS.includes(lastTransition) &&
      protectedData.deliveryMethod === 'shipping' &&
      isUsAddress(address)
        ? pointOfZip(address.postalCode)
        : null;
    if (!buyerPoint) {
      return sendOk(res, { alert: null, needsShipFromZip: false });
    }
    const sellerPoint = pointOfZip(who.user?.attributes?.profile?.privateData?.shipFromZip);
    const [buyer, seller] = await Promise.all([
      forecast(buyerPoint),
      sellerPoint ? forecast(sellerPoint) : Promise.resolve(null),
    ]);
    const needsShipFromZip = !sellerPoint;
    if (!buyer) {
      log({ event: 'no-forecast' });
      return sendOk(res, { alert: null, needsShipFromZip });
    }
    const today = core.wallClock(new Date(now), buyer.timeZone).day;
    const alert = weatherAlertFor({ today, shipAfter: protectedData.shipAfter, buyer, seller });
    if (alert && !sameAlert(alert, metadata.weatherAlert)) {
      const weatherAlert = { ...alert, checkedAt: new Date(now).toISOString() };
      await client.post('transactions/update_metadata', {
        id: transactionId,
        metadata: { weatherAlert },
      });
      log({ event: 'alert', heat: !!alert.heat, rain: !!alert.rain });
    }
    return sendOk(res, { alert, needsShipFromZip });
  } catch (e) {
    log({ event: 'check-failed', status: e?.status || null });
    // A failed check shows nothing on the page
    return sendOk(res, { alert: null, needsShipFromZip: false });
  }
};

/**
 * POST /api/firsts/weather/ship-from   { zip }
 */
const saveShipFrom = async (req, res) => {
  if (!isFirstOn(FEATURE)) {
    return sendError(res, 'not-found');
  }
  const zip = cleanZip(req.body?.zip);
  if (!zip || !pointOfZip(zip)) {
    return sendError(res, 'bad-request', { reason: 'zip' });
  }
  try {
    const who = await requireUser(req, res);
    if (!who || !zipLimit(res, who.userId)) {
      return null;
    }
    await who.sdk.currentUser.updateProfile({ privateData: { shipFromZip: zip } });
    log({ event: 'ship-from-saved' });
    return sendOk(res, { zip });
  } catch (e) {
    log({ event: 'ship-from-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

module.exports = { check, saveShipFrom };
