/**
 * CapeSwap labels, Build 3: prices (rates) for one order, and buying the label for one of them.
 *
 * Prices are asked for only when the seller opens the label box (or asks again after changing
 * the box), never when a page loads. Only
 * the carriers in configCapeSwapLabels.js (USPS and UPS) are asked, and only their prices are
 * shown.
 */
const { ozFromParcel } = require('../../../src/util/capeswapAntiScamCore');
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
 * The first parcel of a label company's shipment: { lengthIn, widthIn, heightIn, weightLb,
 * weightOz }, or null.
 */
const parcelSavedOf = shipment => {
  const parcel = Array.isArray(shipment?.parcels) ? shipment.parcels[0] : null;
  if (!parcel || typeof parcel !== 'object') {
    return null;
  }
  const weightOz = ozFromParcel(parcel);
  const inches = `${parcel.distance_unit || 'in'}`.toLowerCase() === 'in';
  const n = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
  return {
    ...(inches
      ? { lengthIn: n(parcel.length), widthIn: n(parcel.width), heightIn: n(parcel.height) }
      : {}),
    weightLb: weightOz ? Math.round((weightOz / 16) * 100) / 100 : null,
    weightOz,
  };
};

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
 * @param {string?} params.note the shipment's note instead of the order's (Shipping price
 *   helper: a price for a listing, which no order's label can be bought with)
 * @param {boolean?} params.checkTo false: the address_to isn't checked (the helper's sample
 *   place)
 * @returns {Promise<{ rates: Array, shipmentId: string }|{ problem: string }>} problem:
 *   'buyer-address', 'ship-from-address' or 'no-rates'
 */
const getRates = async ({
  shippo,
  txId,
  note = null,
  checkTo = true,
  from,
  to,
  parcel,
  carrierAccounts,
  extra = null,
}) => {
  const shipment = await shippo.createShipment({
    address_from: from,
    address_to: checkTo ? { ...to, validate: true } : to,
    parcels: [parcelOf(parcel)],
    carrier_accounts: carrierAccounts,
    metadata: note || orderNote(txId),
    ...(extra ? { extra } : {}),
  });
  if (checkTo && isInvalid(shipment?.address_to)) {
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

// ---------------------------------------------------------------------------------------------
// Build 4: item price over $500: signature confirmation and insurance for the full item price

const dollarsOf = cents => (cents / 100).toFixed(2);

/**
 * The label company's "extra" for an order over $500: a signature, and (with insure) insurance
 * for the full item price from the label company's own insurance.
 */
const extrasFor = ({ itemPriceCents, insure, contents }) => ({
  signature_confirmation: configLabels.signatureType,
  ...(insure
    ? {
        insurance: {
          amount: dollarsOf(itemPriceCents),
          currency: 'USD',
          content: `${contents || 'Collectible'}`.slice(0, 100),
        },
      }
    : {}),
});

const keyOfRate = rate => `${rate.carrier}:${rate.serviceToken}`;

// What the signature and insurance added to each price shown, for saving with the label:
// { [rateId]: { at, signatureCents, insuranceCents } }, kept for an hour
const BREAKDOWN_MS = 60 * 60 * 1000;
const BREAKDOWN_MAX = 5000;
const breakdowns = new Map();
const rememberBreakdown = (rate, now = Date.now()) => {
  for (const [id, kept] of breakdowns) {
    if (now - kept.at > BREAKDOWN_MS || breakdowns.size >= BREAKDOWN_MAX) {
      breakdowns.delete(id);
    } else {
      break;
    }
  }
  breakdowns.set(rate.rateId, {
    at: now,
    signatureCents: rate.signatureCents,
    insuranceCents: rate.insuranceCents,
  });
};

/**
 * Prices for an order over $500: only services with a signature, each insured for the full
 * item price, with what the signature and the insurance each add.
 *
 * Three price requests go out at once for the same box: plain, with a signature, and with a
 * signature and insurance. A service is offered only when all three have it and both the
 * signature and the insurance add to its price (so both are really on the label). The price the
 * seller picks is the one with both.
 *
 * @param {Object} params as getRates, plus:
 * @param {number} params.itemPriceCents
 * @param {string?} params.contents what's in the box, for the insurance (the listing title)
 * @returns {Promise<{ rates: Array, shipmentId: string }|{ problem: string }>} problem as
 *   getRates, or 'no-signature-rates'
 */
const getRatesWithExtras = async params => {
  const { itemPriceCents, contents, ...rest } = params;
  const [plain, signed, full] = await Promise.all([
    getRates(rest),
    getRates({ ...rest, extra: extrasFor({ itemPriceCents, insure: false }) }),
    getRates({ ...rest, extra: extrasFor({ itemPriceCents, insure: true, contents }) }),
  ]);
  const problem = [full, signed, plain].find(r => r.problem && r.problem !== 'no-rates');
  if (problem) {
    return { problem: problem.problem };
  }
  if (!full.rates || !signed.rates || !plain.rates) {
    return { problem: 'no-signature-rates' };
  }
  const plainBy = new Map(plain.rates.map(r => [keyOfRate(r), r]));
  const signedBy = new Map(signed.rates.map(r => [keyOfRate(r), r]));
  const rates = full.rates
    .map(rate => {
      const base = plainBy.get(keyOfRate(rate));
      const withSignature = signedBy.get(keyOfRate(rate));
      if (!rate.serviceToken || !base || !withSignature) {
        return null;
      }
      const signatureCents = withSignature.amountCents - base.amountCents;
      const insuranceCents = rate.amountCents - withSignature.amountCents;
      if (signatureCents <= 0 || insuranceCents <= 0) {
        return null;
      }
      return {
        ...rate,
        baseCents: base.amountCents,
        signatureCents,
        insuranceCents,
        insuredCents: itemPriceCents,
      };
    })
    .filter(Boolean);
  if (!rates.length) {
    return { problem: 'no-signature-rates' };
  }
  rates.forEach(rate => rememberBreakdown(rate));
  return { rates, shipmentId: full.shipmentId };
};

/**
 * Protection suite 3.2: prices with a signature at delivery and no insurance. A service is
 * offered only when the signature adds to its price (so it is really on the label).
 *
 * @param {Object} params as getRates
 * @returns {Promise<{ rates: Array, shipmentId: string }|{ problem: string }>}
 */
const getRatesWithSignature = async params => {
  const [plain, signed] = await Promise.all([
    getRates(params),
    getRates({ ...params, extra: extrasFor({ insure: false }) }),
  ]);
  const problem = [signed, plain].find(r => r.problem && r.problem !== 'no-rates');
  if (problem) {
    return { problem: problem.problem };
  }
  if (!signed.rates || !plain.rates) {
    return { problem: 'no-signature-rates' };
  }
  const plainBy = new Map(plain.rates.map(r => [keyOfRate(r), r]));
  const rates = signed.rates
    .map(rate => {
      const base = plainBy.get(keyOfRate(rate));
      const signatureCents = base ? rate.amountCents - base.amountCents : 0;
      return rate.serviceToken && signatureCents > 0
        ? { ...rate, baseCents: base.amountCents, signatureCents }
        : null;
    })
    .filter(Boolean);
  if (!rates.length) {
    return { problem: 'no-signature-rates' };
  }
  rates.forEach(rate => rememberBreakdown(rate));
  return { rates, shipmentId: signed.shipmentId };
};

const requireSignature = shipment =>
  shipment?.extra?.signature_confirmation === configLabels.signatureType ? null : 'extras-missing';

/**
 * At buying time, for an order over $500: was the price made with a signature and insurance
 * for at least the full item price?
 *
 * @returns {(shipment: Object) => null|'extras-missing'}
 */
const requireExtras = itemPriceCents => shipment => {
  const extra = shipment?.extra || {};
  const insured = Math.round(Number(extra.insurance?.amount) * 100);
  const ok =
    extra.signature_confirmation === configLabels.signatureType &&
    `${extra.insurance?.currency || ''}`.toUpperCase() === 'USD' &&
    Number.isFinite(insured) &&
    insured >= itemPriceCents;
  return ok ? null : 'extras-missing';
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
 * @param {Number?} params.itemPriceCents with extras: the item price (Build 4)
 * @param {boolean?} params.extras the order needs a signature and insurance (Build 4)
 * @param {boolean?} params.signatureOnly the order needs a signature (protection suite 3.2)
 * @param {Date?} params.now
 * @param {string?} params.note the shipment's note instead of the order's (anti-scam layer 4: a
 *   CapeSwap return label)
 * @returns {Promise<{ label: Object }|{ problem: string }>} problem: 'rate-gone',
 *   'extras-missing' (Build 4) or 'label-refused'. The label carries the parcel's size and
 *   weight as the label company has them (anti-scam layer 1: the outbound weight).
 */
const buyLabelFor = async ({
  shippo,
  txId,
  rateId,
  checkShipment = null,
  extras = false,
  signatureOnly = false,
  itemPriceCents = 0,
  now = new Date(),
  note = null,
}) => {
  const shipmentNote = note || orderNote(txId);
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
  if (shipment?.metadata !== shipmentNote) {
    return { problem: 'rate-gone' };
  }
  const check =
    checkShipment ||
    (extras ? requireExtras(itemPriceCents) : signatureOnly ? requireSignature : null);
  const shipmentProblem = check ? check(shipment) : null;
  if (shipmentProblem) {
    return { problem: shipmentProblem };
  }
  // What the signature and the insurance added, as worked out when the prices were shown
  const breakdown = extras || signatureOnly ? breakdowns.get(rateId) || null : null;
  const bought = await shippo.buyLabel({ rateId, metadata: shipmentNote });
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
      // Anti-scam layer 1: the box and its weight, as the label was bought with them
      ...(parcelSavedOf(shipment) ? { parcel: parcelSavedOf(shipment) } : {}),
      extras: extras
        ? {
            signature: configLabels.signatureType,
            insuredCents: itemPriceCents,
            signatureCents: breakdown ? breakdown.signatureCents : null,
            insuranceCents: breakdown
              ? breakdown.insuranceCents
              : centsOf(rate.included_insurance_price) || null,
          }
        : signatureOnly
        ? {
            signature: configLabels.signatureType,
            insuredCents: null,
            signatureCents: breakdown ? breakdown.signatureCents : null,
            insuranceCents: null,
          }
        : null,
    },
  };
};

// Tests only
const clearCarrierCacheForTests = () => {
  accountsCache.clear();
  breakdowns.clear();
};

module.exports = {
  parcelSavedOf,
  extrasFor,
  getRatesWithExtras,
  getRatesWithSignature,
  requireExtras,
  carrierOfProvider,
  carrierAccountIds,
  shapeRate,
  getRates,
  buyLabelFor,
  parcelOf,
  clearCarrierCacheForTests,
};
