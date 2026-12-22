/**
 * CapeSwap anti-scam layer 1 (ANTI_SCAM_WEIGHT_MATCH): the package's weight going out and coming
 * back, on the order's metadata (only this server writes it):
 *
 *   outbound  the CapeSwap label's parcel weight (when the seller bought one), and the weight on
 *             the seller's drop-off receipt (typed when they mark it shipped)
 *   return    the weight on the buyer's drop-off receipt (typed when they ship the return), and
 *             the seller's own scale when the return arrives, before they open it
 *
 * Protection suite (PROTECT_WEIGHT_AUDIT): for UPS the label company can also be asked for the
 * weight UPS measured; it is saved as the source 'carrier' and beats the others. For USPS,
 * receipts and the seller's scale are what there is. A return more than 4 oz AND more than 15% away from the
 * outbound weight is flagged (src/config/configAntiScam.js): the admin claims page and the
 * seller's return check show a warning.
 */
const config = require('../../../src/config/configAntiScam');
const core = require('../../../src/util/capeswapAntiScamCore');
const weightAudit = require('../capeswapProtection/weightAudit');
const { sendWeightEmail } = require('../capeswapProtection/ownerEmails');

const KEY = config.weight.key;

const log = entry => {
  console.log(`[capeswap-anti-scam] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const idOf = id => (typeof id === 'string' ? id : id?.uuid || null);

/**
 * Saves one weight on an order. Answers the new saved value.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {Object} params.tx the order (Integration API)
 * @param {{ side, source, oz, by }} params.reading
 * @param {Object?} params.env, params.sender (tests)
 */
const saveWeightReading = async ({
  client,
  tx,
  reading,
  now = new Date(),
  env = process.env,
  sender,
}) => {
  const metadata = tx?.attributes?.metadata;
  const next = core.withWeightReading(metadata?.[KEY] || null, {
    ...reading,
    at: now.toISOString(),
  });
  // Protection suite 3.3: WEIGHT_MISMATCH, worked out each time a weight comes in
  const audit = weightAudit.auditPatch(metadata, next, { env, now });
  await client.post('transactions/update_metadata', {
    id: idOf(tx.id),
    metadata: { [KEY]: next, ...audit },
  });
  if (weightAudit.isNewFlag(audit)) {
    log({ event: 'weight-mismatch', side: reading.side, source: reading.source });
    // Not awaited: the person who typed the weight never waits for the owner's email
    sendWeightEmail({
      audit: audit[weightAudit.KEY],
      transactionId: idOf(tx.id),
      env,
      sender,
    }).catch(() => null);
  }
  log({
    event: 'weight-saved',
    side: reading.side,
    source: reading.source,
    flagged: next.weightMismatchFlag,
  });
  return next;
};

/**
 * What one person sees of an order's weights:
 *   seller, admin   everything, with the flag
 *   buyer           only the receipt weight they typed
 * Null when nothing was saved.
 */
const weightsViewOf = (meta, role) => {
  const saved = meta?.[KEY];
  if (!saved) {
    return null;
  }
  const state = core.weightsStateOf(saved);
  if (role === 'customer') {
    const own = state.readings.find(r => r.side === 'return' && r.source === 'buyer-receipt');
    return { buyerReceiptOz: own ? own.oz : null };
  }
  return {
    outboundWeightOz: state.outboundWeightOz,
    outboundSource: state.outboundSource,
    returnWeightOz: state.returnWeightOz,
    returnSource: state.returnSource,
    weightMismatchFlag: state.weightMismatchFlag,
    diffOz: state.diffOz,
    diffPercent: state.diffPercent,
    readings: state.readings.map(r => ({
      side: r.side,
      source: r.source,
      oz: r.oz,
      at: r.at || null,
    })),
  };
};

module.exports = { KEY, log, saveWeightReading, weightsViewOf };
