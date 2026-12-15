/**
 * CapeSwap seller reliability, Build 2: POST /api/capeswap/one-more-day { transactionId }
 *
 * "Need one more day?" on the seller's order page. The seller of a paid order that isn't
 * shipped yet adds 1 business day to its ship-by date, once per order, before that date has
 * passed. The new date is saved in the order's metadata (capeswapShipBy), which only this server
 * can write, so the late count (Build 1) and the order page both use it.
 *
 * The buyer is told twice: a line in the order chat, sent as the seller (the button says so),
 * and an email. Their right to ask CapeSwap to cancel moves to the new date.
 *
 * The ship-by date is not part of the order process (it only shows on the page and in emails), so
 * nothing about the order's steps, payment or payout changes. The process's own reminder email,
 * 3 days after payment, still goes out at the same time. 404 while Build 2 is off.
 */
const { types } = require('sharetribe-flex-sdk');
const shipBy = require('../../src/util/capeswapShipByCore');
const { addBusinessDays } = require('../../src/util/capeswapFirstsCore');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { idOf } = require('../api-util/capeswapFirsts/integration');
const { isReliabilityOn } = require('../api-util/capeswapSellerReliability/switches');
const emails = require('../api-util/capeswapSellerReliability/emails');
const {
  createUserLimit,
  isUuid,
  requireUser,
  send,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const rateLimit = createUserLimit({ perMinute: 5, perDay: 50 });
const CANCEL_TRANSITIONS = ['transition/cancel', 'transition/auto-cancel'];

const log = entry => {
  // What happened only. Never a person or an address.
  console.log(`[capeswap-one-more-day] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * Why the button can't be used on this order now, or null when it can.
 *
 * @param {Object} tx the order (attributes)
 * @param {number} now
 * @returns {'not-paid'|'shipped'|'cancelled'|'pickup'|'used'|'too-late'|null}
 */
const refusalOf = (tx, now) => {
  const a = tx?.attributes || {};
  if (a.protectedData?.deliveryMethod && a.protectedData.deliveryMethod !== 'shipping') {
    return 'pickup';
  }
  if (shipBy.paidAtOf(tx) == null) {
    return 'not-paid';
  }
  if (shipBy.shippedAtOf(tx) != null) {
    return 'shipped';
  }
  if (shipBy.firstStepAt(tx, CANCEL_TRANSITIONS) != null) {
    return 'cancelled';
  }
  if (shipBy.extraDaysOf(a.metadata) >= shipBy.MAX_EXTRA_DAYS) {
    return 'used';
  }
  const base = shipBy.baseShipByDayOf(tx);
  return base && now < shipBy.deadlineMsOf(base) ? null : 'too-late';
};

const save = async (req, res, { now = Date.now(), env = process.env } = {}) => {
  if (!isReliabilityOn('oneMoreDay', env)) {
    return sendError(res, 'not-found');
  }
  const { transactionId } = req.body || {};
  if (!isUuid(transactionId)) {
    return sendError(res, 'bad-request');
  }
  const me = await requireUser(req, res);
  if (!me) {
    return null;
  }
  if (!rateLimit(res, me.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }

  try {
    const shown = await client.get('transactions/show', {
      id: transactionId,
      include: 'provider,customer,listing',
    });
    const tx = shown?.data;
    if (!tx) {
      return sendError(res, 'not-found');
    }
    if (idOf(tx.relationships?.provider?.data?.id) !== me.userId) {
      return sendError(res, 'not-allowed');
    }
    const refusal = refusalOf(tx, now);
    if (refusal) {
      return send(res, 409, { ok: false, error: 'conflict', reason: refusal });
    }

    const base = shipBy.baseShipByDayOf(tx);
    const newShipBy = addBusinessDays(base, 1);
    const saved = tx.attributes?.metadata?.[shipBy.EXTRA_KEY] || {};
    await client.post('transactions/update_metadata', {
      id: transactionId,
      metadata: {
        [shipBy.EXTRA_KEY]: {
          ...saved,
          extraDays: 1,
          addedAt: new Date(now).toISOString(),
          shipBy: newShipBy,
        },
      },
    });

    const date = emails.dayLabel(newShipBy);
    // The chat line, sent with the seller's own session
    let chatSent = false;
    try {
      await me.sdk.messages.send({
        transactionId: new types.UUID(transactionId),
        content: emails.text('oneMoreDay.chat', { date }),
      });
      chatSent = true;
    } catch (e) {
      log({ event: 'chat-failed', status: e?.status || null });
    }

    // The buyer's email
    const included = shown?.included || [];
    const customerId = idOf(tx.relationships?.customer?.data?.id);
    const customer = included.find(r => r?.type === 'user' && idOf(r.id) === customerId);
    const listing = included.find(r => r?.type === 'listing');
    const emailed = await emails.sendEmail({
      to: customer?.attributes?.email,
      email: emails.oneMoreDayEmail({
        firstName: customer?.attributes?.profile?.firstName,
        orderId: transactionId,
        title: listing?.attributes?.title,
        newShipBy,
      }),
      idempotencyKey: `one-more-day-${transactionId}`,
      kind: 'one-more-day',
      env,
    });

    log({ event: 'added', chatSent, emailSent: emailed.sent });
    return sendOk(res, { shipBy: newShipBy, chatSent, emailSent: emailed.sent });
  } catch (e) {
    log({ event: 'failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

module.exports = { save, refusalOf };
