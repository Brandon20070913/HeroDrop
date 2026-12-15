/**
 * CapeSwap seller reliability, Build 4: the emails when an account changes, the Settings notice
 * and Stripe's payout notice.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const crypto = require('crypto');
const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const {
  maskEmail,
  accountChangeEmail,
} = require('../api-util/capeswapSellerReliability/accountEmails');
const { notice } = require('./capeswapAccountNotice');
const {
  webhook,
  handleEvent,
  isSignedByStripe,
  forgetAccountsForTests,
} = require('./capeswapStripeAccountWebhook');

const ON = { RELIABILITY_ACCOUNT_EMAILS_ENABLED: 'true' };
const SECRET = 'whsec_test_secret';
const NOW = Date.parse('2026-12-14T20:04:00Z');
const MEMBER = '00000000-0000-4000-8000-0000000000a1';

const fakeRes = () => {
  const res = { statusCode: 200, body: null, headers: {} };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.set = (k, v) => {
    res.headers[k] = v;
    return res;
  };
  res.json = body => {
    res.body = body;
    return res;
  };
  res.end = () => res;
  return res;
};
const fakeSender = () => {
  const sent = [];
  return { sent, send: jest.fn(async email => (sent.push(email), { ok: true })) };
};

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  forgetAccountsForTests();
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('the emails', () => {
  it('masks a new email address', () => {
    expect(maskEmail('jane.doe@example.com')).toBe('j•••@e•••.com');
    expect(maskEmail('not an address')).toBe(null);
  });

  it('say what changed and when, and where to write if it was not them', () => {
    const email = accountChangeEmail({ kind: 'password', firstName: 'Sam', at: NOW });
    expect(email.subject).toBe('Your CapeSwap password was changed');
    expect(email.text).toContain('Hi Sam,');
    expect(email.text).toContain('changed on Dec 14, 2026, 3:04 PM EST');
    expect(email.text).toContain("If this wasn't you, email support@capeswap.com right away.");
  });

  it('never show a full address, a bank or a number', () => {
    const email = accountChangeEmail({
      kind: 'email',
      at: NOW,
      newEmail: 'jane.doe@example.com',
    });
    expect(email.text).toContain('j•••@e•••.com');
    expect(email.text).not.toContain('jane.doe');
    expect(email.html).not.toContain('jane.doe');
    const payout = accountChangeEmail({ kind: 'payout-updated', at: NOW });
    // The only number is the date
    expect(payout.text.replace('Dec 14, 2026, 3:04 PM', '')).not.toMatch(/\d/);
  });
});

describe('POST /api/capeswap/account-notice', () => {
  const me = attributes => ({
    userId: MEMBER,
    user: { id: { uuid: MEMBER }, attributes: { profile: { firstName: 'Sam' }, ...attributes } },
  });

  it('is not there while the build is off', async () => {
    const res = fakeRes();
    await notice({ body: { kind: 'password' } }, res, { env: {} });
    expect(res.statusCode).toBe(404);
  });

  it('emails the member after a password change', async () => {
    requireUser.mockResolvedValue(me({ email: 'sam@example.com' }));
    const sender = fakeSender();
    const res = fakeRes();
    await notice({ body: { kind: 'password' } }, res, { now: NOW, env: ON, sender });
    expect(res.body).toEqual({ ok: true, sent: true });
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0].to).toBe('sam@example.com');
    expect(sender.sent[0].idempotencyKey).toMatch(/^account-password-[0-9a-f]{32}$/);
  });

  it('emails the old address when a new one is waiting to be confirmed', async () => {
    requireUser.mockResolvedValue(
      me({ email: 'sam@example.com', pendingEmail: 'new.sam@example.org' })
    );
    const sender = fakeSender();
    await notice({ body: { kind: 'email' } }, fakeRes(), { now: NOW, env: ON, sender });
    expect(sender.sent[0].to).toBe('sam@example.com');
    expect(sender.sent[0].text).toContain('n•••@e•••.org');

    // Nothing waiting: nothing to tell
    requireUser.mockResolvedValue(me({ email: 'sam@example.com', pendingEmail: null }));
    const none = fakeSender();
    await notice({ body: { kind: 'email' } }, fakeRes(), { now: NOW, env: ON, sender: none });
    expect(none.sent).toHaveLength(0);
  });

  it('only knows password and email', async () => {
    const res = fakeRes();
    await notice({ body: { kind: 'payout-created' } }, res, { now: NOW, env: ON });
    expect(res.statusCode).toBe(400);
  });
});

describe("Stripe's payout notice", () => {
  const sign = (body, t = Math.floor(NOW / 1000), secret = SECRET) =>
    `t=${t},v1=${crypto
      .createHmac('sha256', secret)
      .update(`${t}.${body}`)
      .digest('hex')}`;
  const event = (type = 'account.external_account.updated') => ({
    id: 'evt_1',
    type,
    account: 'acct_1Seller',
    created: Math.floor(NOW / 1000),
    data: { object: { object: 'bank_account', last4: '6789', routing_number: '110000000' } },
  });
  const client = () => ({
    get: jest.fn(async path =>
      path === 'users/query'
        ? {
            data: [
              {
                id: MEMBER,
                relationships: { stripeAccount: { data: { id: 'sa-1' } } },
              },
            ],
            included: [
              {
                id: 'sa-1',
                type: 'stripeAccount',
                attributes: { stripeAccountId: 'acct_1Seller' },
              },
            ],
            meta: { totalPages: 1 },
          }
        : { data: { id: MEMBER, attributes: { email: 'sam@example.com', profile: {} } } }
    ),
  });

  it("checks Stripe's signature", () => {
    const body = JSON.stringify(event());
    const now = Math.floor(NOW / 1000);
    expect(isSignedByStripe(Buffer.from(body), sign(body), SECRET, now)).toBe(true);
    expect(isSignedByStripe(Buffer.from(body), sign(body, now, 'whsec_other'), SECRET, now)).toBe(
      false
    );
    expect(isSignedByStripe(Buffer.from(`${body} `), sign(body), SECRET, now)).toBe(false);
    // Too old
    expect(isSignedByStripe(Buffer.from(body), sign(body, now - 600), SECRET, now)).toBe(false);
  });

  it('emails the seller without the bank details', async () => {
    const sender = fakeSender();
    const result = await handleEvent(event(), { now: NOW, env: ON, client: client(), sender });
    expect(result).toBe('sent');
    expect(sender.sent[0].to).toBe('sam@example.com');
    expect(sender.sent[0].subject).toBe('Your CapeSwap payout details changed');
    expect(sender.sent[0].text).not.toContain('6789');
    expect(sender.sent[0].text).not.toContain('110000000');
  });

  it('uses one email for a bank account added and the old one removed', async () => {
    const sender = fakeSender();
    const c = client();
    await handleEvent(event('account.external_account.created'), {
      now: NOW,
      env: ON,
      client: c,
      sender,
    });
    await handleEvent(event('account.external_account.deleted'), {
      now: NOW,
      env: ON,
      client: c,
      sender,
    });
    expect(sender.sent[0].idempotencyKey).toBe(sender.sent[1].idempotencyKey);
    // The member list is read once
    expect(c.get.mock.calls.filter(([path]) => path === 'users/query')).toHaveLength(1);
  });

  it('ignores other notices and unknown accounts', async () => {
    const sender = fakeSender();
    expect(
      await handleEvent({ ...event(), type: 'payout.paid' }, { env: ON, client: client(), sender })
    ).toBe('ignored');
    expect(
      await handleEvent(
        { ...event(), account: 'acct_Someone' },
        { env: ON, client: client(), sender }
      )
    ).toBe('no-member');
    expect(sender.sent).toHaveLength(0);
  });

  it('answers Stripe only with a good signature, and not while the build is off', async () => {
    const body = JSON.stringify(event());
    const req = header => ({ body: Buffer.from(body), get: () => header });

    const off = fakeRes();
    await webhook(req(sign(body)), off, { now: NOW, env: {} });
    expect(off.statusCode).toBe(404);

    const noSecret = fakeRes();
    await webhook(req(sign(body)), noSecret, { now: NOW, env: ON });
    expect(noSecret.statusCode).toBe(503);

    const env = { ...ON, STRIPE_ACCOUNT_WEBHOOK_SECRET: SECRET };
    const bad = fakeRes();
    await webhook(req('t=1,v1=00'), bad, { now: NOW, env });
    expect(bad.statusCode).toBe(400);

    const sender = fakeSender();
    const good = fakeRes();
    await webhook(req(sign(body)), good, { now: NOW, env, client: client(), sender });
    expect(good.statusCode).toBe(200);
    expect(good.body).toEqual({ received: true });
    expect(sender.sent).toHaveLength(1);
  });
});
