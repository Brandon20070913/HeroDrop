/**
 * CapeSwap protection suite, Phase 3.3: the weight going out against the weight coming back
 * (PROTECT_WEIGHT_AUDIT).
 *
 * The weights themselves are kept by the anti-scam layer (server/api-util/capeswapAntiScam/
 * weights.js): the label's, the drop-off receipts', the seller's scale. This adds:
 *
 *   carrierWeightOf   the weight the carrier measured itself. The label company gives it for UPS
 *                     only, and only when asked (POST /tracks with include_package_details); its
 *                     tracking notices never carry it, and USPS never does. It never gives the
 *                     name of who signed.
 *   auditPatch        the note on the order each time a weight is saved: WEIGHT_MISMATCH when
 *                     the return is off by more than the percent or the ounces in the settings
 *
 * A return with that note isn't marked "arrived" by the server, so the timer that refunds the
 * buyer doesn't start, until an admin looked at it (orderGuards.js, returnWatch.js).
 */
const suite = require('../../../src/config/configProtectionSuite');
const core = require('../../../src/util/capeswapOrderProtectionCore');
const scamCore = require('../../../src/util/capeswapAntiScamCore');
const antiScam = require('../../../src/config/configAntiScam');
const { isProtectionOn, numberOf } = require('./settings');

const KEY = suite.weight.key;
const MOVING = ['TRANSIT', 'DELIVERED', 'RETURNED'];

/**
 * The order's audit note after its weights changed, as a metadata patch ({} when nothing is to
 * be written). An admin's "go on" stays while both weights are the ones they looked at.
 *
 * @param {Object?} metadata the order's metadata before
 * @param {Object} nextWeights the new capeswapWeights value
 */
const auditPatch = (metadata, nextWeights, { env = process.env, now = new Date() } = {}) => {
  if (!isProtectionOn('weightAudit', env)) {
    return {};
  }
  const found = core.weightAuditOf(nextWeights, {
    percent: numberOf('weightPercent', env),
    oz: numberOf('weightOz', env),
  });
  if (!found) {
    return {};
  }
  const before = metadata?.[KEY];
  const flag = found.mismatch ? suite.weight.flag : null;
  if (
    before &&
    before.outboundOz === found.outboundOz &&
    before.returnOz === found.returnOz &&
    (before.flag || null) === flag
  ) {
    return {};
  }
  const { mismatch, ...numbers } = found;
  return { [KEY]: { flag, ...numbers, at: now.toISOString() } };
};

/** Did this patch flag the order just now? */
const isNewFlag = patch => patch?.[KEY]?.flag === suite.weight.flag;

/**
 * The weight in the label company's tracking answer, in ounces, or null.
 * weight: [{ value: '2.5', unit: 'LBS' }] (or one object; the docs say it can be partial)
 */
const weightInTrack = track => {
  const list = Array.isArray(track?.weight) ? track.weight : [track?.weight];
  for (const w of list) {
    const oz = w ? scamCore.parseWeightOz(`${w.value} ${`${w.unit || ''}`.toLowerCase()}`) : null;
    if (oz != null) {
      return oz;
    }
  }
  return null;
};

/**
 * Asks for the carrier's own weight of one parcel.
 *
 * @param {Object} params { shippo: a label client, carrier: 'ups', number, note: the tracking
 *   note that says which order it is }
 * @returns {Promise<number|null>} ounces
 */
const carrierWeightOf = async ({ shippo, carrier, number, note }) => {
  if (!suite.weight.carriers.includes(carrier) || !number) {
    return null;
  }
  const track = await shippo.registerTrack({
    carrier,
    number,
    metadata: note,
    packageDetails: true,
  });
  return MOVING.includes(track?.tracking_status?.status) ? weightInTrack(track) : null;
};

const hasCarrierReading = (metadata, side) =>
  (metadata?.[antiScam.weight.key]?.readings || []).some(
    r => r?.side === side && r.source === 'carrier'
  );

module.exports = { KEY, auditPatch, isNewFlag, weightInTrack, carrierWeightOf, hasCarrierReading };
