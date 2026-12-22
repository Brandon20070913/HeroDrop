/**
 * CapeSwap protection suite, Phase 3.3: asks for the weight the carrier measured and saves it on
 * the order, for the way out and the way back (see weightAudit.js for where it comes from).
 */
const labelsCore = require('../../../src/util/capeswapLabelsCore');
const sealed = require('../../../src/config/configSealedProtection');
const { labelsShippo, isLabelsOn } = require('../capeswapLabels/setup');
const { orderNote } = require('../capeswapLabels/orders');
const { returnNote } = require('../capeswapAntiScam/returnLabels');
const weights = require('../capeswapAntiScam/weights');
const { isProtectionOn } = require('./settings');
const { carrierWeightOf, hasCarrierReading } = require('./weightAudit');

const idOf = id => (typeof id === 'string' ? id : id?.uuid || null);

// The CapeSwap label of one side of the order: only those are the label company's to ask about
const parcelOf = (metadata, side) => {
  if (side === 'outbound') {
    const label = labelsCore.usableLabelOf(metadata);
    return label
      ? { carrier: label.carrier, number: label.trackingNumber, account: label.account }
      : null;
  }
  const label = metadata?.[sealed.keys.returnLabel]?.capeswap;
  return label?.trackingNumber
    ? { carrier: label.carrier, number: label.trackingNumber, account: null }
    : null;
};

/**
 * Saves the carrier's weight of one side, once. Never throws: without it the receipts and the
 * scale are compared, as before.
 *
 * @param {Object} params { client, tx: the order, side: 'outbound' or 'return', env, transport }
 * @returns {Promise<Object>} the order, with its new weights when there are any
 */
const saveCarrierWeight = async ({
  client,
  tx,
  side,
  env = process.env,
  transport,
  now,
  sender,
}) => {
  const metadata = tx?.attributes?.metadata;
  const parcel = parcelOf(metadata, side);
  if (
    !parcel ||
    !isProtectionOn('weightAudit', env) ||
    !isLabelsOn(env) ||
    hasCarrierReading(metadata, side)
  ) {
    return tx;
  }
  try {
    const txId = idOf(tx.id);
    const oz = await carrierWeightOf({
      shippo: labelsShippo({ env, transport, accountId: parcel.account || null }),
      carrier: parcel.carrier,
      number: parcel.number,
      note: side === 'outbound' ? orderNote(txId) : returnNote(txId),
    });
    if (oz == null) {
      return tx;
    }
    let written = null;
    await weights.saveWeightReading({
      client: {
        post: (path, body) => {
          written = body.metadata;
          return client.post(path, body);
        },
      },
      tx,
      reading: { side, source: 'carrier', oz, by: 'carrier' },
      env,
      sender,
      ...(now ? { now } : {}),
    });
    return {
      ...tx,
      attributes: { ...tx.attributes, metadata: { ...metadata, ...written } },
    };
  } catch (e) {
    weights.log({ event: 'carrier-weight-failed', side, reason: e?.code || e?.status || null });
    return tx;
  }
};

module.exports = { saveCarrierWeight };
