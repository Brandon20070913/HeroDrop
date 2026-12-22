/**
 * CapeSwap protection suite: POST /api/capeswap/stripe-dispute-webhook
 *
 * Stripe's notices about bank disputes (chargebacks). What happens then is in
 * server/api-util/capeswapProtection/chargebacks.js: the claim and the payout are frozen, so a
 * buyer can't get both a CapeSwap refund and their money back from the bank.
 *
 * - Stripe signs every notice; the signature is checked with the endpoint's secret, the server
 *   setting STRIPE_DISPUTE_WEBHOOK_SECRET ("whsec_...").
 * - 404 while PROTECT_CHARGEBACKS is off (or has no secret): nothing is read or changed.
 * - Mounted before staging's password (Stripe can't type it), and the body is read as sent,
 *   because the signature is made from the exact bytes (server/index.js).
 * - When Sharetribe or the storage can't be reached it answers 500, and Stripe sends the notice
 *   again later (for up to 3 days).
 * - It never refunds, pays or answers a dispute.
 */
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { isSignedByStripe } = require('./capeswapStripeAccountWebhook');
const { isProtectionOn, webhookSecretOf } = require('../api-util/capeswapProtection/settings');
const chargebacks = require('../api-util/capeswapProtection/chargebacks');

const PATH = '/api/capeswap/stripe-dispute-webhook';
// The notices the Stripe endpoint must send (choose these when making the endpoint)
const EVENTS = ['charge.dispute.created', 'charge.dispute.updated', 'charge.dispute.closed'];

const webhook = async (
  req,
  res,
  { env = process.env, now = Date.now(), client, transport, sender } = {}
) => {
  if (!isProtectionOn('chargebacks', env)) {
    return res.status(404).end();
  }
  const rawBody = req.body;
  const signature = req.get?.('stripe-signature');
  if (!isSignedByStripe(rawBody, signature, webhookSecretOf(env), Math.floor(now / 1000))) {
    chargebacks.log({ event: 'bad-signature' });
    return res.status(400).end();
  }
  let event = null;
  try {
    event = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : `${rawBody}`);
  } catch (e) {
    return res.status(400).end();
  }
  if (!EVENTS.includes(event?.type)) {
    return res.status(200).json({ received: true });
  }
  try {
    const result = await chargebacks.handleDispute({
      event,
      client: client || getIntegrationClient(),
      env,
      now,
      transport,
      sender,
    });
    chargebacks.log({ event: event.type, result, live: event.livemode === true });
    return res.status(200).json({ received: true });
  } catch (e) {
    chargebacks.log({
      event: event.type,
      result: 'failed',
      status: e?.status || null,
      message: `${e?.message || ''}`.slice(0, 40),
    });
    return res.status(500).end();
  }
};

module.exports = { PATH, EVENTS, webhook };
