/**
 * CapeSwap labels, Build 5: a label's tracking status, saved on the order.
 *
 * Saved in the order's metadata, capeswapLabelTracking (see src/util/capeswapLabelsCore.js):
 * the status, its date and the first delivered date. Nothing else from the carrier is kept (no
 * places, no addresses, no names).
 *
 * A tracking update ONLY saves that. It never starts an order step (no transition), never
 * marks an order shipped or delivered, and never starts or changes a payout.
 */
const configLabels = require('../../../src/config/configCapeSwapLabels');
const core = require('../../../src/util/capeswapLabelsCore');

// The label company's test carrier: its numbers SHIPPO_TRANSIT, SHIPPO_DELIVERED, ... answer
// that status in test mode
const TEST_CARRIER = 'shippo';

/**
 * The carrier and number to follow for this order: the label's, or (an admin's test) the
 * label company's test number.
 *
 * @param {Object} label from labelOf
 * @param {Object?} saved from labelTrackingOf
 * @returns {{ carrier: string, number: string }}
 */
const trackedNumberOf = (label, saved) =>
  label.test && saved?.testNumber
    ? { carrier: TEST_CARRIER, number: saved.testNumber }
    : { carrier: configLabels.carriers[label.carrier], number: label.trackingNumber };

/**
 * The tracking to save after a status from the label company, or null when nothing changed (or
 * the status is older than the one saved).
 *
 * @param {Object?} previous from labelTrackingOf
 * @param {Object} track the label company's track (tracking_status: { status, status_date })
 * @param {Object} options
 * @param {Date} options.now
 * @param {string?} options.testNumber for an admin's test
 * @returns {Object|null}
 */
const nextTracking = (previous, track, { now, testNumber = null }) => {
  const latest = track?.tracking_status || {};
  const status = core.TRACKING_STATUSES.includes(latest.status) ? latest.status : 'UNKNOWN';
  const statusDate =
    typeof latest.status_date === 'string' && !Number.isNaN(Date.parse(latest.status_date))
      ? new Date(latest.status_date).toISOString()
      : null;
  const keepTest = testNumber || previous?.testNumber || null;

  if (previous) {
    const sameNumber = (previous.testNumber || null) === keepTest;
    const older =
      sameNumber &&
      previous.statusDate &&
      statusDate &&
      Date.parse(statusDate) < Date.parse(previous.statusDate);
    const same = sameNumber && previous.status === status && previous.statusDate === statusDate;
    if (older || same) {
      return null;
    }
  }

  // The first delivered date stays (a test number starts over)
  const startOver = previous && (previous.testNumber || null) !== keepTest;
  const earlierDelivered = startOver ? null : previous?.deliveredAt || null;
  const deliveredAt =
    earlierDelivered || (status === 'DELIVERED' ? statusDate || now.toISOString() : null);

  return {
    status,
    statusDate,
    deliveredAt,
    updatedAt: now.toISOString(),
    ...(keepTest ? { testNumber: keepTest } : {}),
  };
};

/**
 * Saves the tracking on the order (metadata only). Tries twice.
 *
 * @returns {Promise<boolean>}
 */
const saveTracking = async (client, txId, tracking) => {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await client.post('transactions/update_metadata', {
        id: txId,
        metadata: { [core.TRACKING_KEY]: tracking },
      });
      return true;
    } catch (e) {
      // try once more
    }
  }
  return false;
};

/**
 * Asks the label company for the order's latest tracking and saves it when it changed.
 *
 * @param {Object} params
 * @param {Object} params.shippo a label client
 * @param {Object} params.client the Integration API client
 * @param {string} params.txId
 * @param {Object} params.label from labelOf
 * @param {Object?} params.saved from labelTrackingOf
 * @param {Date} params.now
 * @returns {Promise<{ tracking: Object|null, saved: boolean }>} tracking: what the order has now
 */
const refreshTracking = async ({ shippo, client, txId, label, saved, now }) => {
  const { carrier, number } = trackedNumberOf(label, saved);
  const track = await shippo.getTrack(carrier, number);
  const next = nextTracking(saved, track, { now });
  if (!next) {
    return { tracking: saved, saved: false };
  }
  const ok = await saveTracking(client, txId, next);
  return { tracking: ok ? next : saved, saved: ok };
};

module.exports = {
  TEST_CARRIER,
  trackedNumberOf,
  nextTracking,
  saveTracking,
  refreshTracking,
};
