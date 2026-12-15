/**
 * CapeSwap seller reliability, Build 4: POST /api/capeswap/stripe-account-webhook
 *
 * Stripe's notice that a seller's payout bank account or card was added, changed or removed
 * (Connect events account.external_account.created / .updated / .deleted). The seller gets an
 * email right away. It never says which bank or which numbers.
 *
 * - Stripe signs every notice; the signature is checked with the endpoint's secret, the server
 *   setting STRIPE_ACCOUNT_WEBHOOK_SECRET ("whsec_..."). Without it, or with a wrong signature,
 *   nothing happens.
 * - It is mounted before staging's password (Stripe can't type it) and reads the body as sent,
 *   because the signature is made from the exact bytes (server/index.js).
 * - The Stripe account ("acct_...") is matched to the CapeSwap member by reading the members with
 *   their Stripe accounts (Integration API), kept for an hour.
 * - A new bank account often comes as two notices (added, then the old one removed); one email
 *   covers both: at most one per account every 10 minutes.
 *
 * It only reads and emails. Nothing about payouts, orders or money changes. 404 while Build 4 is
 * off.
 */
const crypto = require('crypto');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { idOf } = require('../api-util/capeswapFirsts/integration');
const { isReliabilityOn } = require('../api-util/capeswapSellerReliability/switches');
const { sendAccountChangeEmail } = require('../api-util/capeswapSellerReliability/accountEmails');

const PATH = '/api/capeswap/stripe-account-webhook';
const SECRET_VAR = 'STRIPE_ACCOUNT_WEBHOOK_SECRET';
const TOLERANCE_SECONDS = 5 * 60;
const EVENTS = {
  'account.external_account.created': 'payout-created',
  'account.external_account.updated': 'payout-updated',
  'account.external_account.deleted': 'payout-deleted',
};
const GROUP_SECONDS = 10 * 60;
const CACHE_MS = 60 * 60 * 1000;
const RESCAN_MS = 5 * 60 * 1000;
const PER_PAGE = 100;
const MAX_PAGES = 50;
const ACCOUNT_PATTERN = /^acct_[A-Za-z0-9]+$/;

const log = entry => {
  // What happened only. Never an account, a person or an address.
  console.log(`[capeswap-stripe-account] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * Is this Stripe's signature for this body?
 *
 * @param {Buffer|string} rawBody exactly as received
 * @param {string} header the Stripe-Signature header: "t=1700000000,v1=abc...,v1=def..."
 * @param {string} secret "whsec_..."
 * @param {number} nowSeconds
 * @returns {boolean}
 */
const isSignedByStripe = (rawBody, header, secret, nowSeconds) => {
  if (!secret || typeof header !== 'string' || rawBody == null) {
    return false;
  }
  const parts = header.split(',').map(p => p.trim().split('='));
  const t = Number((parts.find(([k]) => k === 't') || [])[1]);
  const signatures = parts.filter(([k, v]) => k === 'v1' && v).map(([, v]) => v);
  if (!Number.isFinite(t) || Math.abs(nowSeconds - t) > TOLERANCE_SECONDS || !signatures.length) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${t}.`)
    .update(Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(`${rawBody}`))
    .digest();
  return signatures.some(sig => {
    const given = Buffer.from(sig, 'hex');
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  });
};

// acct_... -> member ID, read from Sharetribe
let accounts = { map: new Map(), at: 0 };

const readAccounts = async client => {
  const map = new Map();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('users/query', {
      include: 'stripeAccount',
      perPage: PER_PAGE,
      page,
    });
    const included = res?.included || [];
    (res?.data || []).forEach(user => {
      const ref = idOf(user?.relationships?.stripeAccount?.data?.id);
      const account = included.find(r => r?.type === 'stripeAccount' && idOf(r.id) === ref);
      const stripeAccountId = account?.attributes?.stripeAccountId;
      if (stripeAccountId) {
        map.set(stripeAccountId, idOf(user.id));
      }
    });
    if (page >= (res?.meta?.totalPages || 1)) {
      break;
    }
  }
  return map;
};

const memberOfAccount = async (client, stripeAccountId, now) => {
  const fresh = now - accounts.at < CACHE_MS;
  if (fresh && accounts.map.has(stripeAccountId)) {
    return accounts.map.get(stripeAccountId);
  }
  // A new seller may not be in the list yet: read it again, but not more than every 5 minutes
  if (!fresh || now - accounts.at > RESCAN_MS) {
    accounts = { map: await readAccounts(client), at: now };
  }
  return accounts.map.get(stripeAccountId) || null;
};

/**
 * Handles one checked Stripe event. Never throws.
 *
 * @returns {Promise<string>} what happened, for the log and the tests
 */
const handleEvent = async (event, { now = Date.now(), env = process.env, client, sender } = {}) => {
  const kind = EVENTS[(event?.type)];
  const stripeAccountId = event?.account;
  if (!kind) {
    return 'ignored';
  }
  if (!ACCOUNT_PATTERN.test(`${stripeAccountId || ''}`)) {
    return 'no-account';
  }
  const integration = client || getIntegrationClient();
  if (!integration) {
    return 'setup-needed';
  }
  const memberId = await memberOfAccount(integration, stripeAccountId, now);
  if (!memberId) {
    return 'no-member';
  }
  const user = (await integration.get('users/show', { id: memberId }))?.data;
  const { email, banned, deleted, profile } = user?.attributes || {};
  if (!user || banned || deleted) {
    return 'no-member';
  }
  const created = Number.isFinite(event.created) ? event.created : Math.floor(now / 1000);
  const result = await sendAccountChangeEmail({
    to: email,
    kind,
    firstName: profile?.firstName,
    at: created * 1000,
    dedupeKey: `${stripeAccountId}:${Math.floor(created / GROUP_SECONDS)}`,
    sender,
    env,
  });
  return result.sent ? 'sent' : result.reason || 'not-sent';
};

const webhook = async (req, res, { now = Date.now(), env = process.env, client, sender } = {}) => {
  if (!isReliabilityOn('accountEmails', env)) {
    return res.status(404).end();
  }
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
    const result = await handleEvent(event, { now, env, client, sender });
    log({ event: event?.type || 'unknown', result });
  } catch (e) {
    log({ event: event?.type || 'unknown', result: 'failed', status: e?.status || null });
  }
  // Stripe only needs to know it arrived
  return res.status(200).json({ received: true });
};

// Tests only: forget the members read from Sharetribe
const forgetAccountsForTests = () => {
  accounts = { map: new Map(), at: 0 };
};

module.exports = { PATH, webhook, handleEvent, isSignedByStripe, forgetAccountsForTests };
