/**
 * Klarna at checkout (CHECKOUT_KLARNA): "Pay another way".
 *
 * POST /api/capeswap/klarna/pay-another-way { id }
 *
 * A buyer picked Klarna, so their order holds the item while it waits for the Klarna payment
 * (up to 30 minutes). If Klarna says no, or the buyer changes their mind, they can end the wait
 * here at once, so the item is free again and they can pay with a card.
 *
 * For the signed-in buyer of that order only. Before the wait is ended, the server first tries
 * to finish the order: if the Klarna payment did go through after all, the order is paid and
 * nothing is ended. Only an order that really is unpaid is ended, with the process's own step
 * (cancel-klarna-payment, which only CapeSwap's server can run). That step is Sharetribe's: it
 * cancels the payment that was prepared and puts the item back on sale.
 *
 * It works whether the switch is on or off, so an order that was started before the switch was
 * turned off can still be ended. It does nothing to any order that is not waiting for Klarna.
 *
 * Answers:
 *   { ok: true, state: 'paid' }    the Klarna payment went through: the order is paid
 *   { ok: true, state: 'ended' }   the wait is over and nothing was charged
 */
const configBuying = require('../../src/config/configCapeSwapBuying');
const core = require('../../src/util/capeswapKlarnaCore');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { finishOrder } = require('../api-util/capeswapKlarna/watch');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const newLimit = () =>
  createUserLimit({
    perMinute: configBuying.klarna.perMinute,
    perDay: configBuying.klarna.perDay,
  });
let limit = newLimit();

const log = entry => {
  // What happened only. Never a person, an order or an amount.
  console.log(`[capeswap-klarna] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

// Sharetribe's ids come as plain text here, or as { uuid }
const idOf = id => (id && typeof id === 'object' ? id.uuid : id) || null;

// An order that no longer waits: it ended unpaid, or it was paid (and may have moved on since)
const stateAfterWait = lastTransition =>
  core.UNDONE_KLARNA_STEPS.includes(lastTransition) ? 'ended' : 'paid';

const payAnotherWay = async (req, res, options = {}) => {
  const id = req.body?.id;
  if (!isUuid(id)) {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  if (!limit(res, who.userId)) {
    return null;
  }
  const client = 'client' in options ? options.client : getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }

  const read = () => client.get('transactions/show', { id, include: 'customer' });
  try {
    const shown = await read();
    const customerId = idOf(shown?.data?.relationships?.customer?.data?.id);
    const last = shown?.data?.attributes?.lastTransition;
    // Somebody else's order, or an order that never was a Klarna order: nothing to tell
    if (!customerId || customerId !== who.userId || !core.isKlarnaStep(last)) {
      return sendError(res, 'not-found');
    }
    if (!core.isWaitingKlarnaStep(last)) {
      return sendOk(res, { state: stateAfterWait(last) });
    }

    // The payment may have gone through after all: then the order is finished, not ended
    const tried = await finishOrder({ client, txId: id });
    if (tried === 'finished') {
      log({ event: 'pay-another-way', result: 'paid' });
      return sendOk(res, { state: 'paid' });
    }
    if (tried === 'over') {
      const again = await read();
      return sendOk(res, { state: stateAfterWait(again?.data?.attributes?.lastTransition) });
    }

    try {
      await client.post('transactions/transition', {
        id,
        transition: core.CANCEL_KLARNA_PAYMENT,
        params: {},
      });
    } catch (e) {
      // The order moved on by itself in the meantime (paid, or it ran out)
      const again = await read();
      const lastNow = again?.data?.attributes?.lastTransition;
      if (core.isWaitingKlarnaStep(lastNow)) {
        throw e;
      }
      return sendOk(res, { state: stateAfterWait(lastNow) });
    }
    log({ event: 'pay-another-way', result: 'ended' });
    return sendOk(res, { state: 'ended' });
  } catch (e) {
    log({ event: 'pay-another-way-failed', status: e?.status || null });
    return sendError(res, e?.status === 404 ? 'not-found' : 'failed');
  }
};

// Tests only
const resetKlarnaLimitForTests = () => {
  limit = newLimit();
};

module.exports = { payAnotherWay, resetKlarnaLimitForTests };
