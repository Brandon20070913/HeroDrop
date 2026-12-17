/**
 * Klarna at checkout (CHECKOUT_KLARNA): finish the orders whose buyer paid at Klarna and never
 * came back to CapeSwap (closed the tab, lost the connection, switched device).
 *
 * A Klarna order waits in "klarna-pending-payment" while the buyer is on Klarna's page. When the
 * buyer comes back, their browser finishes the order (the step confirm-klarna-payment). When
 * they don't, nobody would, and the order would run out after 30 minutes with the buyer's
 * money returned. So this job finishes it:
 *
 *   - One handler for the shared event watcher (server/api-util/capeswapEvents/): it notes
 *     every order that starts waiting for Klarna, and forgets it when it is paid or over.
 *   - A sweep, once a minute: for each waiting order that is at least 90 seconds old, it asks
 *     Sharetribe to run the step operator-confirm-klarna-payment. Sharetribe asks Stripe
 *     whether the payment went through. If it did, the order is paid ("purchased") and both
 *     sides get the usual emails. If it did not, the step is refused, nothing changes, and the
 *     order is looked at again a minute later until it is paid or runs out.
 *   - At its first sweep, and every 10 minutes after, it also asks Sharetribe for the orders
 *     that wait right now, so nothing is missed after a restart.
 *
 * The payment itself is only ever touched by Sharetribe's own Stripe actions, inside the
 * process's steps. Nothing here talks to Stripe. Every part is safe to run twice. The log says
 * what happened with counts only: never a person, an order or an amount.
 */
const settings = require('../../../src/config/configCapeSwapBuying');
const core = require('../../../src/util/capeswapKlarnaCore');
const { isBuyingOn } = require('../capeswapBuying/switches');

const rules = () => settings.klarna || {};
const PER_PAGE = 100;
// The waiting orders are read from Sharetribe again this often
const REREAD_MS = 10 * 60 * 1000;
// An order that was noted this long ago and still waits is forgotten (the process ends the
// wait itself after 30 minutes; this is only so the list can never grow for ever)
const FORGET_MS = 3 * 60 * 60 * 1000;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const log = entry => {
  // What happened only. Never a person, an order or an amount.
  console.log(`[capeswap-klarna] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const klarnaWatchWanted = (env = process.env) => isBuyingOn('checkoutKlarna', env);

/**
 * Try to finish one waiting Klarna order.
 *
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {string} options.txId
 * @returns {Promise<'finished'|'waiting'|'over'>} finished: this call made it paid. waiting:
 *   not paid (yet). over: it is no longer waiting (the buyer finished it, or it ran out).
 * @throws when Sharetribe can't be asked at all
 */
const finishOrder = async ({ client, txId }) => {
  try {
    await client.post('transactions/transition', {
      id: txId,
      transition: core.OPERATOR_CONFIRM_KLARNA_PAYMENT,
      params: {},
    });
    return 'finished';
  } catch (e) {
    // Refused. Either the payment has not gone through (the order still waits), or the order
    // moved on by itself in the meantime. The order's own last step says which.
    const shown = await client.get('transactions/show', { id: txId });
    const last = shown?.data?.attributes?.lastTransition;
    return core.isWaitingKlarnaStep(last) ? 'waiting' : 'over';
  }
};

/**
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {Function?} options.now
 * @returns {{ name, eventTypes, handle, sweep, waitingCount }} a handler for the event
 *   watcher, with the sweep that tries to finish the waiting orders
 */
const createKlarnaHandler = ({ client, now = () => Date.now() }) => {
  // order id -> when it started waiting (milliseconds)
  const waiting = new Map();
  let lastReread = null;
  let sweeping = false;

  const note = (txId, since) => {
    if (!waiting.has(txId)) {
      waiting.set(txId, Number.isFinite(since) ? since : now());
    }
  };

  const handle = async events => {
    for (const event of events) {
      const { resource, resourceId, createdAt } = event?.attributes || {};
      const txId = idOf(resource?.id) || idOf(resourceId);
      const last = resource?.attributes?.lastTransition;
      if (!txId || typeof last !== 'string') {
        continue;
      }
      if (core.isWaitingKlarnaStep(last)) {
        note(txId, Date.parse(createdAt));
      } else if (core.isKlarnaStep(last)) {
        waiting.delete(txId);
      }
    }
    return {};
  };

  // The orders that wait right now, as Sharetribe has them
  const reread = async () => {
    const response = await client.get('transactions/query', {
      lastTransitions: core.REQUEST_KLARNA_PAYMENT,
      perPage: PER_PAGE,
    });
    (response?.data || []).forEach(tx => {
      const txId = idOf(tx?.id);
      if (txId) {
        note(txId, Date.parse(tx?.attributes?.lastTransitionedAt));
      }
    });
    lastReread = now();
  };

  /**
   * One sweep. Never throws.
   *
   * @returns {Promise<Object>} counts: { looked, finished, waiting, over, failed }
   */
  const sweep = async () => {
    if (sweeping) {
      return { busy: true };
    }
    sweeping = true;
    const counts = { looked: 0, finished: 0, waiting: 0, over: 0, failed: 0 };
    try {
      if (lastReread == null || now() - lastReread >= REREAD_MS) {
        try {
          await reread();
        } catch (e) {
          log({ event: 'reread-failed', status: e?.status || null });
        }
      }
      const firstLookMs = (Number(rules().firstLookSeconds) || 90) * 1000;
      const max = Number(rules().sweepMax) || 40;
      const due = [...waiting.entries()]
        .filter(([, since]) => now() - since >= firstLookMs)
        .slice(0, max);
      for (const [txId, since] of due) {
        counts.looked += 1;
        try {
          const result = await finishOrder({ client, txId });
          counts[result] += 1;
          if (result !== 'waiting' || now() - since >= FORGET_MS) {
            waiting.delete(txId);
          }
        } catch (e) {
          // Sharetribe could not be asked: the order stays on the list for the next sweep
          counts.failed += 1;
        }
      }
      if (counts.finished > 0 || counts.over > 0 || counts.failed > 0) {
        log({ event: 'sweep', ...counts });
      }
      return counts;
    } finally {
      sweeping = false;
    }
  };

  return {
    name: 'klarna',
    eventTypes: ['transaction/transitioned'],
    handle,
    sweep,
    waitingCount: () => waiting.size,
  };
};

/**
 * Start the sweep for a handler. Called from the event watcher's start (capeswapEvents/).
 *
 * @param {Object} handler from createKlarnaHandler
 * @returns {{ stop: Function }}
 */
const startKlarnaSweep = handler => {
  const everyMs = (Number(rules().sweepSeconds) || 60) * 1000;
  const first = setTimeout(() => handler.sweep(), Math.min(everyMs, 30 * 1000));
  const interval = setInterval(() => handler.sweep(), everyMs);
  // Never keep the process alive just for this
  first.unref && first.unref();
  interval.unref && interval.unref();
  return {
    stop: () => {
      clearTimeout(first);
      clearInterval(interval);
    },
  };
};

module.exports = {
  finishOrder,
  klarnaWatchWanted,
  createKlarnaHandler,
  startKlarnaSweep,
};
