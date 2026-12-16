/**
 * CapeSwap labels, Build 3: prices (rates) for one order, and buying the label for one of them.
 *
 * Prices are asked for only when the seller clicks "See prices", never when a page loads. Only
 * the carriers in configCapeSwapLabels.js (USPS and UPS) are asked, and only their prices are
 * shown.
 */
const configLabels = require('../../../src/config/configCapeSwapLabels');
const { orderNote } = require('./orders');

const CACHE_MS = 10 * 60 * 1000;
// The account's carrier account ids, for a few minutes: { [accountKey]: { at, ids } }
const accountsCache = new Map();

// The label company's carrier name ("USPS") -> CapeSwap's ('usps'), for the carriers in use
const carrierOfProvider = provider => {
  const name = `${provider || ''}`.trim().toLowerCase();
  const found = Object.entries(configLabels.carriers).find(([, shippoName]) => shippoName === name);
  return found ? found[0] : null;
};

const centsOf = amount => {
  const n = Number(amount);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
};

/**
 * The ids of the account's USPS and UPS carrier accounts (only those are asked for prices).
 *
 * @param {Object} shippo a label client
 * @param {string?} accountKey which account (Build 6: the seller's), for the short memory
 * @returns {Promise<string[]>}
 */
const carrierAccountIds = async (shippo, accountKey = 'main', now = Date.now()) => {
  const kept = accountsCache.get(accountKey);
  if (kept && now - kept.at < CACHE_MS && kept.ids.length) {
    return kept.ids;
  }
  const ids = [];
  for (const shippoName of Object.values(configLabels.carriers)) {
    const accounts = await shippo.carrierAccounts(shippoName);
    accounts
      .filter(a => a && a.active !== false && `${a.carrier || ''}`.toLowerCase() === shippoName)
      .forEach(a => {
        if (typeof a.object_id === 'string') {
          ids.push(a.object_id);
        }
      });
  }
  accountsCache.set(accountKey, { at: now, ids });
  return ids;
};

/**
 * One price, as the seller sees it, or null when it isn't from a carrier in use.
 */
const shapeRate = rate => {
  const carrier = carrierOfProvider(rate?.provider);
  const amountCents = centsOf(rate?.amount);
  if (!carrier || amountCents === null || typeof rate?.object_id !== 'string') {
    return null;
  }
  if (`${rate.currency || 'USD'}`.toUpperCase() !== 'USD') {
    return null;
  }
  return {
    rateId: rate.object_id,
    carrier,
    service: `${rate.servicelevel?.name || rate.servicelevel?.token || ''}`.trim(),
    serviceToken: `${rate.servicelevel?.token || ''}`,
    amountCents,
    days: Number.isInteger(rate.estimated_days) ? rate.estimated_days : null,
    durationTerms: typeof rate.duration_terms === 'string' ? rate.duration_terms : '',
  };
};

const isInvalid = address =>
  !!address && typeof address === 'object' && address.validation_results?.is_valid === false;

/**
 * The parcel, for the label company.
 */
const parcelOf = parcel => ({
  length: `${parcel.lengthIn}`,
  width: `${parcel.widthIn}`,
  height: `${parcel.heightIn}`,
  distance_unit: 'in',
  weight: `${parcel.weightLb}`,
  mass_unit: 'lb',
});

/**
 * Prices for one order.
 *
 * @param {Object} params
 * @param {Object} params.shippo a label client
 * @param {string} params.txId the order
 * @param {Object} params.from address_from (orders.js fromAddressOf)
 * @param {Object} params.to address_to (orders.js toAddressOf)
 * @param {Object} params.parcel from checkParcel
 * @param {string[]} params.carrierAccounts from carrierAccountIds
 * @param {Object?} params.extra the label company's "extra" (Build 4: signature, insurance)
 * @returns {Promise<{ rates: Array, shipmentId: string }|{ problem: string }>} problem:
 *   'buyer-address', 'ship-from-address' or 'no-rates'
 */
const getRates = async ({ shippo, txId, from, to, parcel, carrierAccounts, extra = null }) => {
  const shipment = await shippo.createShipment({
    address_from: from,
    address_to: { ...to, validate: true },
    parcels: [parcelOf(parcel)],
    carrier_accounts: carrierAccounts,
    metadata: orderNote(txId),
    ...(extra ? { extra } : {}),
  });
  if (isInvalid(shipment?.address_to)) {
    return { problem: 'buyer-address' };
  }
  if (isInvalid(shipment?.address_from)) {
    return { problem: 'ship-from-address' };
  }
  const rates = (shipment?.rates || [])
    .map(shapeRate)
    .filter(Boolean)
    .sort((a, b) => a.amountCents - b.amountCents);
  if (!rates.length) {
    return { problem: 'no-rates' };
  }
  return { rates, shipmentId: shipment.object_id };
};

/**
 * Buys the label for a price the seller picked. The price must come from a shipment made for
 * this very order (its note says so).
 *
 * @param {Object} params
 * @param {Object} params.shippo a label client
 * @param {string} params.txId
 * @param {string} params.rateId
 * @param {Function?} params.checkShipment (shipment) => problem or null (Build 4)
 * @param {Date?} params.now
 * @returns {Promise<{ label: Object }|{ problem: string }>} problem: 'rate-gone',
 *   'extras-missing' (Build 4) or 'label-refused'
 */
const buyLabelFor = async ({ shippo, txId, rateId, checkShipment = null, now = new Date() }) => {
  let rate;
  try {
    rate = await shippo.getRate(rateId);
  } catch (e) {
    if (e?.code === 'refused') {
      return { problem: 'rate-gone' };
    }
    throw e;
  }
  const shaped = shapeRate(rate);
  const shipmentId = typeof rate?.shipment === 'string' ? rate.shipment : null;
  if (!shaped || !shipmentId) {
    return { problem: 'rate-gone' };
  }
  const shipment = await shippo.getShipment(shipmentId);
  if (shipment?.metadata !== orderNote(txId)) {
    return { problem: 'rate-gone' };
  }
  const shipmentProblem = checkShipment ? checkShipment(shipment) : null;
  if (shipmentProblem) {
    return { problem: shipmentProblem };
  }
  const bought = await shippo.buyLabel({ rateId, metadata: orderNote(txId) });
  if (
    bought?.status !== 'SUCCESS' ||
    typeof bought.object_id !== 'string' ||
    typeof bought.tracking_number !== 'string' ||
    !bought.tracking_number
  ) {
    return { problem: 'label-refused', status: bought?.status || null };
  }
  return {
    label: {
      labelId: bought.object_id,
      carrier: shaped.carrier,
      service: shaped.service,
      trackingNumber: bought.tracking_number,
      costCents: shaped.amountCents,
      currency: 'USD',
      boughtAt: now.toISOString(),
      test: bought.test === true,
    },
  };
};

// Tests only
const clearCarrierCacheForTests = () => accountsCache.clear();

module.exports = {
  carrierOfProvider,
  carrierAccountIds,
  shapeRate,
  getRates,
  buyLabelFor,
  parcelOf,
  clearCarrierCacheForTests,
};
