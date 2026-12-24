/**
 * CapeSwap memberships: POST /api/capeswap/stripe-membership-webhook
 *
 * Stripe's notices about Premium and Gold. It turns the perks on when someone joins, keeps them
 * in step with the subscription, takes them away at the right time (server/api-util/
 * capeswapMembership/core.js says when) and sends the member's emails.
 *
 * - Stripe signs every notice; the signature is checked with the endpoint's secret, the server
 *   setting STRIPE_MEMBERSHIP_WEBHOOK_SECRET ("whsec_..."). Without it nothing happens (503).
 * - Mounted before staging's password (Stripe can't type it), and the body is read as sent,
 *   because the signature is made from the exact bytes (server/index.js).
 * - It reads the subscription again from Stripe (read-only key CAPESWAP_STRIPE_BILLING_KEY) and
 *   writes the account (Integration API). If either can't be reached, it answers 500 so Stripe
 *   sends the notice again later (Stripe tries for up to 3 days).
 * - Everyone can read an account's metadata, so only the perks' yes or no goes there. The billing
 *   record goes in privateData (server/api-util/capeswapMembership/record.js).
 * - It never charges, refunds or cancels anything.
 */
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { idOf } = require('../api-util/capeswapFirsts/integration');
const { isSignedByStripe } = require('./capeswapStripeAccountWebhook');
const core = require('../api-util/capeswapMembership/core');
const members = require('../api-util/capeswapMembership/members');
const { hasPublicCopy, readMembership } = require('../api-util/capeswapMembership/record');
const { stripeReaderFor } = require('../api-util/capeswapMembership/stripeReader');
const { sendMembershipEmail } = require('../api-util/capeswapMembership/emails');

const PATH = '/api/capeswap/stripe-membership-webhook';
const SECRET_VAR = 'STRIPE_MEMBERSHIP_WEBHOOK_SECRET';

// The notices the Stripe endpoint must send (set these when making the endpoint)
const EVENTS = [
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.paused',
  'customer.subscription.resumed',
  'invoice.paid',
  'invoice.payment_failed',
  'invoice.upcoming',
  'charge.refunded',
];

const log = entry => {
  // What happened only. Never a person, an email, an ID or an amount.
  console.log(`[capeswap-membership] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * Applies one subscription's news to its member. Returns what happened.
 *
 * @param {Object} ctx { client, reader, now, env, sender }
 * @param {Object} params { subscriptionId, userId?, email?, changes?, sendEmail: 'joined'|'renewal'?,
 *   isPayment? (the notice says that a payment went through) }
 */
const applySubscription = async (ctx, params) => {
  const { client, reader, now } = ctx;
  const subscription = await reader.subscription(params.subscriptionId);
  const info = core.subscriptionInfo(subscription);
  if (!info) {
    return 'no-subscription';
  }
  if (!info.plan) {
    return 'not-membership';
  }
  let email = params.email;
  if (!email && !params.userId && info.customer) {
    email = (await reader.customer(info.customer))?.email || null;
  }
  const user = await members.findMember(client, {
    userId: params.userId,
    customer: info.customer,
    email,
    now,
    env: ctx.env,
  });
  if (!user) {
    return 'no-member';
  }
  return members.oneAtATime(idOf(user.id), async () => {
    // Read the account again inside the queue: an earlier notice may have just changed it
    const fresh = (await client.get('users/show', { id: idOf(user.id) }))?.data || user;
    const metadata = fresh.attributes?.profile?.metadata || {};
    const { membership, isBroken } = readMembership(ctx.env, fresh);
    const record = membership[info.plan] || null;
    const perksNow = metadata[members.PERK_KEYS[info.plan]];
    const changes = { ...(params.changes ? params.changes(record, info) : {}) };

    // Which email this notice sends, at most once per subscription (joined) or period (renewal)
    const attributes = fresh.attributes || {};
    let sendKind = null;
    if (params.sendEmail === 'joined' && record?.confirmedFor !== info.id) {
      sendKind = 'joined';
      changes.confirmedFor = info.id;
    }
    const renewalKey = `${info.id}:${info.periodEnd}`;
    const wantsRenewal =
      params.sendEmail === 'renewal' &&
      info.interval === 'year' &&
      !info.cancelAtPeriodEnd &&
      !info.cancelAt &&
      record?.remindedFor !== renewalKey;
    if (wantsRenewal) {
      sendKind = 'renewal';
      changes.remindedFor = renewalKey;
    }

    const next = core.nextRecord(record, info, changes, now);
    if (!next) {
      return 'other-subscription';
    }
    if (isBroken && next.perks && perksNow !== true && !params.isPayment) {
      // The member's record was deleted or changed, so a refund on it may be missing. Perks that
      // are off then come back only with a payment.
      return `${info.plan}-off-record-broken`;
    }
    if (sendKind && !next.perks) {
      // No welcome or reminder for a membership that has no perks (refunded, unpaid)
      sendKind = null;
      delete next[params.sendEmail === 'joined' ? 'confirmedFor' : 'remindedFor'];
    }
    const changed =
      !core.isSameRecord(record, next) || perksNow !== next.perks || hasPublicCopy(fresh);
    if (changed) {
      await members.saveMembership(client, fresh, info.plan, next, ctx.env);
    }
    if (sendKind) {
      const result = await sendMembershipEmail({
        kind: sendKind,
        to: attributes.email,
        plan: info.plan,
        firstName: attributes.profile?.firstName,
        record: next,
        dedupeKey: sendKind === 'joined' ? info.id : renewalKey,
        sender: ctx.sender,
        env: ctx.env,
      });
      log({
        event: `email-${sendKind}`,
        plan: info.plan,
        sent: result.sent,
        reason: result.reason || null,
      });
    }
    return `${info.plan}-${next.perks ? 'on' : 'off'}${changed ? '' : '-unchanged'}`;
  });
};

/**
 * Handles one checked Stripe event.
 * @returns {Promise<string>} what happened, for the log and the tests
 * @throws when Stripe or Sharetribe can't be reached (the caller answers 500)
 */
const handleEvent = async (
  event,
  { now = Date.now(), env = process.env, client, reader, sender } = {}
) => {
  const type = event?.type;
  const object = event?.data?.object || {};
  if (!EVENTS.includes(type)) {
    return 'ignored';
  }
  const integration = client || getIntegrationClient();
  const stripe = reader || stripeReaderFor(env);
  if (!integration || !stripe) {
    const error = new Error('setup-needed');
    error.status = 503;
    throw error;
  }
  const ctx = { client: integration, reader: stripe, now, env, sender };

  if (type === 'checkout.session.completed') {
    if (
      object.mode !== 'subscription' ||
      !core.isId('subscription', core.idOf(object.subscription))
    ) {
      return 'not-subscription';
    }
    return applySubscription(ctx, {
      subscriptionId: core.idOf(object.subscription),
      userId: object.client_reference_id,
      email: object.customer_details?.email || object.customer_email || null,
      sendEmail: 'joined',
      isPayment: true,
    });
  }

  if (type.startsWith('customer.subscription.')) {
    return applySubscription(ctx, { subscriptionId: object.id });
  }

  if (type === 'invoice.paid' || type === 'invoice.payment_failed') {
    const subscriptionId = core.subscriptionOfInvoice(object);
    if (!subscriptionId) {
      return 'not-subscription';
    }
    // When it was paid (a late copy of an older payment's notice must not undo a refund)
    const paidAt =
      [object.status_transitions?.paid_at, event.created].find(Number.isFinite) ||
      Math.floor(now / 1000);
    return applySubscription(ctx, {
      subscriptionId,
      isPayment: type === 'invoice.paid',
      // A payment after a refund turns the perks back on
      changes: record =>
        type === 'invoice.paid' && Number.isFinite(record?.refundedAt) && paidAt > record.refundedAt
          ? { refundedAt: null }
          : {},
    });
  }

  if (type === 'invoice.upcoming') {
    const subscriptionId = core.subscriptionOfInvoice(object);
    return subscriptionId
      ? applySubscription(ctx, { subscriptionId, sendEmail: 'renewal' })
      : 'not-subscription';
  }

  if (type === 'charge.refunded') {
    // Only a full refund ends the perks. A partial refund (a goodwill credit) changes nothing.
    if (object.refunded !== true) {
      return 'partial-refund';
    }
    const customer = core.idOf(object.customer);
    const invoice = core.invoiceOfCharge(object, await stripe.paidInvoices(customer));
    const subscriptionId = core.subscriptionOfInvoice(invoice);
    if (!subscriptionId) {
      return 'not-membership-payment';
    }
    const refundedAt = Number.isFinite(event.created) ? event.created : Math.floor(now / 1000);
    return applySubscription(ctx, {
      subscriptionId,
      changes: (record, info) =>
        record?.subscription === info.id || !record ? { refundedAt } : {},
    });
  }
  return 'ignored';
};

const webhook = async (
  req,
  res,
  { now = Date.now(), env = process.env, client, reader, sender } = {}
) => {
  const secret = `${env[SECRET_VAR] || ''}`.trim();
  if (!secret) {
    log({ event: 'no-secret' });
    return res.status(503).end();
  }
  const rawBody = req.body;
  if (!isSignedByStripe(rawBody, req.get?.('stripe-signature'), secret, Math.floor(now / 1000))) {
    log({ event: 'bad-signature' });
    return res.status(400).end();
  }
  let event = null;
  try {
    event = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : `${rawBody}`);
  } catch (e) {
    return res.status(400).end();
  }
  try {
    const result = await handleEvent(event, { now, env, client, reader, sender });
    log({ event: event?.type || 'unknown', result, live: event?.livemode === true });
    return res.status(200).json({ received: true });
  } catch (e) {
    // Stripe sends it again later
    log({ event: event?.type || 'unknown', result: 'failed', status: e?.status || null });
    return res.status(e?.status === 503 ? 503 : 500).end();
  }
};

module.exports = { PATH, SECRET_VAR, EVENTS, webhook, handleEvent };
