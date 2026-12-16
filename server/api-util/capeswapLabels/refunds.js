/**
 * CapeSwap labels, seller pays (December 16, 2026): cancelling a label that wasn't used.
 *
 * The label company calls it a refund. It answers QUEUED or PENDING first; the carrier then
 * checks the label wasn't used, which takes up to 14 business days, and it turns SUCCESS
 * (refunded) or ERROR (turned down: the label was used). A cancelled label can't be used to mail
 * anything.
 *
 * The state is saved on the order (metadata.capeswapLabelRefund, src/util/capeswapLabelsCore.js),
 * which only this server writes. While it is QUEUED or PENDING the label's cost isn't owed; once
 * it is ERROR it is owed again (src/util/capeswapLabelsOwedCore.js).
 *
 * Logs carry ids and statuses only: never a person, an address or a tracking number.
 */
const core = require('../../../src/util/capeswapLabelsCore');

// A refund still being decided is asked about again at most this often
const REFRESH_AFTER_MS = 6 * 60 * 60 * 1000;

const isOpen = refund => !!refund && (refund.status === 'QUEUED' || refund.status === 'PENDING');

const statusOf = (answer, fallback) =>
  core.REFUND_STATUSES.includes(answer?.status) ? answer.status : fallback;

/**
 * Saves the refund on the order (other metadata keys stay as they are). Tries twice.
 *
 * @returns {Promise<boolean>}
 */
const saveRefund = async (client, txId, refund) => {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await client.post('transactions/update_metadata', {
        id: txId,
        metadata: { [core.REFUND_KEY]: refund },
      });
      return true;
    } catch (e) {
      // try once more
    }
  }
  return false;
};

/**
 * Cancels the order's label and saves that on the order.
 *
 * @param {Object} params
 * @param {Object} params.shippo the label company client (for the label's account)
 * @param {Object} params.client the Integration API client
 * @param {string} params.txId
 * @param {Object} params.label from labelOf
 * @param {'seller'|'auto'} params.by
 * @param {Date} params.now
 * @param {Function} params.log
 * @returns {Promise<{ refund: Object, saved: boolean }>}
 * @throws the label company's LabelError (refused: it won't take the label back)
 */
const askRefund = async ({ shippo, client, txId, label, by, now = new Date(), log }) => {
  const answer = await shippo.requestRefund(label.labelId);
  const at = now.toISOString();
  const refund = {
    refundId: typeof answer?.object_id === 'string' ? answer.object_id : null,
    status: statusOf(answer, 'QUEUED'),
    askedAt: at,
    checkedAt: at,
    by,
  };
  const saved = await saveRefund(client, txId, refund);
  if (!saved && log) {
    // Asked but not on the order: the ids let CapeSwap put it there by hand
    log({ event: 'refund-save-failed', order: txId, refund: refund.refundId });
  }
  return { refund, saved };
};

/**
 * Should this cancelled label's refund be asked about again?
 *
 * @param {Object|null} refund from refundOf
 * @param {Date} now
 */
const needsRefresh = (refund, now = new Date()) => {
  if (!isOpen(refund) || !refund.refundId) {
    return false;
  }
  const checked = refund.checkedAt ? Date.parse(refund.checkedAt) : NaN;
  return isNaN(checked) || now.getTime() - checked >= REFRESH_AFTER_MS;
};

/**
 * Asks where a cancelled label's refund is and saves the answer on the order.
 *
 * @returns {Promise<Object>} the refund as it is now (saved or not)
 */
const refreshRefund = async ({ shippo, client, txId, refund, now = new Date() }) => {
  const answer = await shippo.getRefund(refund.refundId);
  const next = { ...refund, status: statusOf(answer, refund.status), checkedAt: now.toISOString() };
  await saveRefund(client, txId, next);
  return next;
};

/**
 * Asks again about the seller's cancelled labels that are still being decided, at most `max`,
 * and writes the answers into `sales` (so what is owed can be worked out with them). A failure
 * leaves a refund as it was: while it is being decided the label isn't owed anyway.
 *
 * @param {Object} params
 * @param {Array<Object>} params.sales the seller's orders (changed in place)
 * @param {Object} params.client the Integration API client
 * @param {Function} params.shippoFor accountId => the label company client
 * @param {Date?} params.now
 * @param {number?} params.max
 * @param {Function?} params.log
 * @returns {Promise<number>} how many were asked about
 */
const refreshOpenRefunds = async ({ sales, client, shippoFor, now = new Date(), max = 3, log }) => {
  let asked = 0;
  for (const tx of sales || []) {
    if (asked >= max) {
      break;
    }
    const metadata = tx?.attributes?.metadata;
    const refund = core.refundOf(metadata);
    const label = core.labelOf(metadata);
    if (!label || !needsRefresh(refund, now)) {
      continue;
    }
    asked += 1;
    try {
      const txId = typeof tx.id === 'object' ? tx.id?.uuid : tx.id;
      const next = await refreshRefund({
        shippo: shippoFor(label.account),
        client,
        txId,
        refund,
        now,
      });
      tx.attributes.metadata = { ...metadata, [core.REFUND_KEY]: next };
    } catch (e) {
      if (log) {
        log({ event: 'refund-check-failed', reason: e?.code || 'no-answer' });
      }
    }
  }
  return asked;
};

module.exports = {
  REFRESH_AFTER_MS,
  askRefund,
  needsRefresh,
  refreshRefund,
  refreshOpenRefunds,
};
