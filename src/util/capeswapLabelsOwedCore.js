/**
 * CapeSwap labels, seller pays (Brandon's pick, December 16, 2026): what a seller owes for
 * CapeSwap labels. Plain CommonJS, so the server can read it too.
 *
 * A label's cost comes off the seller's NEXT sale, in a price line only the seller sees (it
 * can't come off the order the label is for: that order's payout is fixed once the buyer pays).
 *
 * What a seller owes is never saved anywhere. It is worked out each time from the seller's own
 * sales, so it can't drift:
 *
 *   owed = what their labels cost - what label lines on their sales took
 *
 * - A label counts from the moment it is bought (metadata.capeswapLabel.costCents), also when
 *   its order is later cancelled or refunded: the label was used to ship the seller's item
 *   (Brandon, December 16, 2026).
 * - A cancelled label (metadata.capeswapLabelRefund) doesn't count while the carrier checks it,
 *   nor once it was refunded. It counts again if the refund is turned down (the label was used).
 *   When a label is refunded after a sale already paid for it, what that sale took counts
 *   toward the seller's later labels (creditCents).
 * - The carrier's extra charges for a label (metadata.capeswapLabelExtraCharges, typed in by
 *   CapeSwap from the label company's bill) count too, also when the label was cancelled.
 * - A label line (code line-item/capeswap-labels, "CapeSwap labels from earlier orders") is a
 *   price line only the seller's side carries, so it lowers the payout. When its order is
 *   refunded in full (cancelled, or its payment ran out), Sharetribe adds a reversal line that
 *   undoes it, so those labels are owed again.
 * - What the lines took pays the oldest labels first.
 */
const labelsCore = require('./capeswapLabelsCore');

// The price line that takes labels off a sale (the server makes it; the seller's breakdown
// shows it)
const LABELS_LINE_CODE = 'line-item/capeswap-labels';

// Sharetribe's JSON gives ids as text; the website's SDK gives { uuid }
const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const amountOf = item => {
  const amount = item && item.lineTotal && item.lineTotal.amount;
  return Number.isInteger(amount) ? amount : 0;
};

/**
 * What label lines took from one sale, in cents (0 or more): its label line and, once the sale
 * was refunded, the reversal that undid it.
 *
 * @param {Object} tx an order
 * @returns {number}
 */
const takenOn = tx => {
  const items = (tx && tx.attributes && tx.attributes.lineItems) || [];
  const net = items
    .filter(item => item && item.code === LABELS_LINE_CODE)
    .reduce((sum, item) => sum + amountOf(item), 0);
  return net < 0 ? -net : 0;
};

/**
 * What one sale's CapeSwap label costs the seller, in cents (0 when it has none, or when it was
 * cancelled and the refund wasn't turned down).
 *
 * @param {Object} tx an order
 * @returns {number}
 */
const chargeOn = tx => {
  const metadata = tx && tx.attributes && tx.attributes.metadata;
  const label = labelsCore.labelOf(metadata);
  if (!label) {
    return 0;
  }
  // The carrier's extra charges are owed even when the label was cancelled
  const extra = labelsCore.extraCentsOf(metadata);
  const refund = labelsCore.refundOf(metadata);
  if (refund && refund.status !== 'ERROR') {
    return extra;
  }
  const cost = Number.isInteger(label.costCents) && label.costCents > 0 ? label.costCents : 0;
  return cost + extra;
};

const boughtAtOf = tx => {
  const label = labelsCore.labelOf(tx && tx.attributes && tx.attributes.metadata);
  return (label && label.boughtAt) || '';
};

/**
 * What a seller owes for CapeSwap labels.
 *
 * @param {Array<Object>} sales the seller's orders (every one they sold)
 * @returns {{ owedCents: number, creditCents: number, chargedCents: number, takenCents: number,
 *   labels: Array<{ txId: string, chargeCents: number, remainingCents: number }> }}
 *   labels: every sale with a label cost, oldest label first, with what is still owed on it.
 *   creditCents: what sales took beyond the labels' cost (a label refunded after a sale paid
 *   for it), which counts toward later labels
 */
const owedOf = sales => {
  let takenCents = 0;
  const charged = [];
  (sales || []).forEach(tx => {
    takenCents += takenOn(tx);
    const chargeCents = chargeOn(tx);
    if (chargeCents > 0) {
      charged.push({ txId: idOf(tx.id), chargeCents, boughtAt: boughtAtOf(tx) });
    }
  });
  charged.sort((a, b) =>
    a.boughtAt === b.boughtAt
      ? `${a.txId}`.localeCompare(`${b.txId}`)
      : `${a.boughtAt}`.localeCompare(`${b.boughtAt}`)
  );
  let left = takenCents;
  const labels = charged.map(({ txId, chargeCents }) => {
    const paid = Math.min(left, chargeCents);
    left -= paid;
    return { txId, chargeCents, remainingCents: chargeCents - paid };
  });
  const chargedCents = labels.reduce((sum, l) => sum + l.chargeCents, 0);
  return {
    owedCents: Math.max(0, chargedCents - takenCents),
    creditCents: Math.max(0, takenCents - chargedCents),
    chargedCents,
    takenCents,
    labels,
  };
};

/**
 * One order's label in what owedOf worked out, or null.
 *
 * @param {Object} owed from owedOf
 * @param {string} txId
 * @returns {{ txId, chargeCents, remainingCents }|null}
 */
const labelOwedOn = (owed, txId) =>
  ((owed && owed.labels) || []).find(label => label.txId === idOf(txId)) || null;

module.exports = {
  LABELS_LINE_CODE,
  takenOn,
  chargeOn,
  owedOf,
  labelOwedOn,
};
