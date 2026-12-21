/**
 * CapeSwap anti-scam layer 4 (ANTI_SCAM_LABEL_RETURNS): an approved return ships only on a
 * CapeSwap prepaid label, from the buyer's address on the order to the seller's "Ship from"
 * address. The seller (or an admin) makes it with one button; nobody types a tracking number.
 *
 *   The box: the outbound CapeSwap label's box (same size and weight), else the listing's box,
 *   else the size and weight the seller types.
 *   Over $500: the label needs a signature and insurance for the full item price, as outbound.
 *   The label file is kept like an uploaded label (private storage), so the buyer opens it the
 *   same way; its carrier and tracking number are saved beside it and become the return's
 *   tracking when the buyer says they dropped it off. Tracking updates come from the label
 *   company, as for an outbound CapeSwap label.
 *
 * Who pays: the label is bought on CapeSwap's label account. The return policy says the seller
 * pays for the return label; charging it to the seller waits for the seller-pays deduction
 * (CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED) and a developer review. Its cost is saved on the
 * order (costCents) so it can be charged later.
 *
 * Labels are test labels until CapeSwap labels are allowed live (CAPESWAP_LABELS_ALLOW_LIVE).
 */
const config = require('../../../src/config/configAntiScam');
const labelsCore = require('../../../src/util/capeswapLabelsCore');
const sealedSettings = require('../../../src/config/configSealedProtection');
const configLabels = require('../../../src/config/configCapeSwapLabels');
const { itemPriceCentsOf } = require('../../../src/util/capeswapShipPhotoCore');
const storage = require('../capeswapFirsts/privateStorage');
const { labelsShippo } = require('../capeswapLabels/setup');
const { fromAddressOf, toAddressOf } = require('../capeswapLabels/orders');
const {
  buyLabelFor,
  carrierAccountIds,
  getRates,
  getRatesWithExtras,
} = require('../capeswapLabels/rates');

const K = sealedSettings.keys;

const log = entry => {
  // What happened only: never a person, an address or a tracking number
  console.log(`[capeswap-anti-scam] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const idOf = id => (typeof id === 'string' ? id : id?.uuid || null);

const returnNote = txId => `${config.labelReturns.labelNotePrefix}${txId}`;

/**
 * The box for the return label: { parcel, from } or null.
 *
 * @param {Object} meta the order's metadata
 * @param {Object?} listing
 * @param {Object?} typed what the seller typed ({ lengthIn, widthIn, heightIn, weightLb })
 */
const returnParcelOf = (meta, listing, typed) => {
  if (typed && typeof typed === 'object' && Object.keys(typed).length) {
    const checked = labelsCore.checkParcel(typed);
    return checked.ok ? { parcel: checked.parcel, from: 'typed' } : { problem: checked.field };
  }
  const outbound = meta?.[labelsCore.LABEL_KEY]?.parcel;
  if (outbound) {
    const checked = labelsCore.checkParcel(outbound);
    if (checked.ok) {
      return { parcel: checked.parcel, from: 'outbound-label' };
    }
  }
  const start = labelsCore.startingParcel(listing?.attributes?.publicData, null);
  if (start.from === 'listing' || start.from === 'helper') {
    const checked = labelsCore.checkParcel(start);
    if (checked.ok) {
      return { parcel: checked.parcel, from: start.from };
    }
  }
  return null;
};

/**
 * The return label saved on an order, when it is a CapeSwap one: { carrier, trackingNumber,
 * service, test } or null.
 */
const capeswapReturnLabelOf = meta => {
  const saved = meta?.[K.returnLabel]?.capeswap;
  return saved && typeof saved.trackingNumber === 'string' && saved.trackingNumber
    ? {
        carrier: saved.carrier,
        trackingNumber: saved.trackingNumber,
        service: saved.service || '',
        test: saved.test === true,
      }
    : null;
};

const emailOf = user => {
  const email = user?.attributes?.email;
  return typeof email === 'string' && email.includes('@') ? email : null;
};

/**
 * Makes and saves the CapeSwap return label of one order.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {Object} params.order from claims orders.loadOrder ({ tx, listing, providerId, customer, provider })
 * @param {string} params.by 'seller' or 'admin'
 * @param {Object?} params.typedParcel the box the seller typed, when the order has none
 * @returns {Promise<{ saved: Object }|{ problem: string }>}
 */
const buyReturnLabel = async ({
  client,
  order,
  by,
  typedParcel = null,
  env = process.env,
  transport,
  now = new Date(),
}) => {
  const { tx, listing } = order;
  const txId = idOf(tx.id);
  const meta = tx.attributes?.metadata || {};

  // The seller's "Ship from" address is where the return goes
  const seller = await client.get('users/show', { id: order.providerId });
  const shipFrom = labelsCore.shipFromOf(seller?.data?.attributes?.profile?.privateData);
  if (!shipFrom) {
    return { problem: 'no-return-address' };
  }
  if (!labelsCore.hasShipFromPhone(shipFrom)) {
    return { problem: 'no-return-address-phone' };
  }
  const box = returnParcelOf(meta, listing, typedParcel);
  if (!box || box.problem) {
    return { problem: box?.problem ? 'box-field' : 'box-needed', field: box?.problem || null };
  }

  // From the buyer (the order's address; USPS wants a phone or an email from the sender)
  const buyer = toAddressOf(tx);
  const buyerEmail = emailOf(order.customer);
  const from = { ...buyer, ...(!buyer.phone && buyerEmail ? { email: buyerEmail } : {}) };
  const to = fromAddressOf(shipFrom, { email: emailOf(seller?.data) });

  const itemPriceCents = itemPriceCentsOf(tx);
  const extras = labelsCore.needsSignatureAndInsurance(itemPriceCents);
  if (labelsCore.isTooValuableToInsure(itemPriceCents)) {
    return { problem: 'too-valuable' };
  }
  const shippo = labelsShippo({ env, transport });
  const carrierAccounts = await carrierAccountIds(shippo, 'main');
  if (!carrierAccounts.length) {
    return { problem: 'no-carriers' };
  }
  const note = returnNote(txId);
  const request = { shippo, txId, note, from, to, parcel: box.parcel, carrierAccounts };
  const rated = extras
    ? await getRatesWithExtras({
        ...request,
        itemPriceCents,
        contents: listing?.attributes?.title,
      })
    : await getRates(request);
  if (rated.problem) {
    log({ event: 'return-rates-refused', reason: rated.problem, extras });
    return { problem: rated.problem };
  }
  const pick = labelsCore.pickRate(rated.rates);
  if (!pick) {
    return { problem: 'no-rates' };
  }
  const bought = await buyLabelFor({
    shippo,
    txId,
    rateId: pick.rateId,
    note,
    extras,
    itemPriceCents,
    now,
  });
  if (bought.problem) {
    log({ event: 'return-label-refused', reason: bought.problem });
    return { problem: bought.problem };
  }
  const label = bought.label;

  // The file, kept like an uploaded label
  const fresh = await shippo.getLabel(label.labelId);
  const file = await shippo.fetchLabelFile(fresh?.label_url);
  const isPng = `${file.contentType || ''}`.startsWith('image/png');
  const cleaned = isPng ? storage.cleanPrivatePhoto(file.bytes) : storage.checkLabelPdf(file.bytes);
  const ready = cleaned && typeof cleaned.then === 'function' ? await cleaned : cleaned;
  if (!ready.ok) {
    log({ event: 'return-label-file-refused', reason: ready.error });
    return { problem: 'label-file' };
  }
  const labelKey = await storage.putPrivatePhoto({
    bytes: ready.bytes,
    contentType: ready.contentType,
    purpose: 'return-label',
    env,
  });
  const before = meta[K.returnLabel]?.labelKey;
  const saved = {
    labelKey,
    contentType: ready.contentType,
    at: now.toISOString(),
    by,
    capeswap: {
      labelId: label.labelId,
      carrier: label.carrier,
      service: label.service,
      trackingNumber: label.trackingNumber,
      costCents: label.costCents,
      test: label.test,
      extras: label.extras,
      weightOz: label.parcel?.weightOz || null,
      boxFrom: box.from,
    },
  };
  await client.post('transactions/update_metadata', {
    id: txId,
    metadata: { [K.returnLabel]: saved },
  });
  if (before && before !== labelKey) {
    storage.deletePrivatePhoto(before, { env }).catch(() => null);
  }
  // Tracking updates for the return come to CapeSwap too (the return watch reads them)
  try {
    await shippo.registerTrack({
      carrier: configLabels.carriers[label.carrier],
      number: label.trackingNumber,
      metadata: note,
    });
  } catch (e) {
    log({ event: 'return-track-register-failed', reason: e?.code || 'no-answer' });
  }
  log({
    event: 'return-label-bought',
    carrier: label.carrier,
    test: label.test,
    extras,
    box: box.from,
  });
  return { saved };
};

module.exports = { buyReturnLabel, capeswapReturnLabelOf, returnParcelOf, returnNote };
