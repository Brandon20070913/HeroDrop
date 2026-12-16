/**
 * CapeSwap labels, seller pays (December 16, 2026): an order cancelled before it was marked
 * shipped (CapeSwap cancelled it, or it cancelled itself after 14 days) has its CapeSwap label
 * cancelled too, so the label company refunds it if it wasn't used. One handler for the shared
 * event watcher (server/api-util/capeswapEvents/), which reads Sharetribe's events and
 * remembers where it left off.
 *
 * Its cost isn't owed while the carrier checks the label; if the carrier finds it was used, it
 * is owed again (the seller still owes a used label when its order is refunded: Brandon,
 * December 16, 2026). Orders cancelled after a dispute are left alone: their label was used.
 *
 * Only while CapeSwap labels can run and CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED is on. Safe to
 * run twice for the same order: a label that already has a refund is skipped. Logs carry
 * counts and statuses only.
 */
const core = require('../../../src/util/capeswapLabelsCore');
const { isLabelsOn, labelsShippo, log: labelsLog } = require('./setup');
const { isDeductionOn } = require('./owed');
const { askRefund } = require('./refunds');

// The steps that cancel a paid order that wasn't marked shipped
const CANCEL_TRANSITIONS = ['transition/cancel', 'transition/auto-cancel'];

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const labelsCancelWanted = (env = process.env) => isLabelsOn(env) && isDeductionOn(env);

/**
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {Object?} options.env
 * @param {Function?} options.transport tests only
 * @param {Function?} options.now tests only
 * @returns {{ name, eventTypes, handle }} a handler for the event watcher
 */
const createLabelsCancelHandler = ({
  client,
  env = process.env,
  transport,
  now = () => new Date(),
  log = labelsLog,
}) => ({
  name: 'labels',
  eventTypes: ['transaction/transitioned'],
  handle: async events => {
    let failed = 0;
    let cancelled = 0;
    for (const event of events) {
      const resource = event?.attributes?.resource;
      const txId = idOf(resource?.id) || idOf(event?.attributes?.resourceId);
      if (!txId || !CANCEL_TRANSITIONS.includes(resource?.attributes?.lastTransition)) {
        continue;
      }
      // Off since the event was read, or the key stopped working: it waits for nothing
      if (!labelsCancelWanted(env)) {
        break;
      }
      try {
        // The order as it is now (the event's copy can be older)
        const tx = (await client.get('transactions/show', { id: txId }))?.data;
        const metadata = tx?.attributes?.metadata;
        const label = core.labelOf(metadata);
        if (!label || core.refundOf(metadata)) {
          continue;
        }
        const { refund } = await askRefund({
          shippo: labelsShippo({ env, transport, accountId: label.account }),
          client,
          txId,
          label,
          by: 'auto',
          now: now(),
          log,
        });
        cancelled += 1;
        log({ event: 'label-cancelled', by: 'auto', status: refund.status });
      } catch (e) {
        if (e?.code === 'refused') {
          // The label company won't take it back (used, or too old): nothing to try again
          log({ event: 'auto-cancel-refused', status: e.status || null });
          continue;
        }
        failed += 1;
        log({ event: 'auto-cancel-failed', reason: e?.code || null, status: e?.status || null });
      }
    }
    return { ...(cancelled > 0 ? { cancelled } : {}), ...(failed > 0 ? { failed } : {}) };
  },
});

module.exports = { CANCEL_TRANSITIONS, labelsCancelWanted, createLabelsCancelHandler };
