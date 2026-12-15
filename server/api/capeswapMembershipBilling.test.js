/**
 * CapeSwap new 12, feature 8: a member's renewal date and past charges, with a fake Stripe.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { isNew12On } = require('../api-util/capeswapNew12/switches');
const { billingKeyOf } = require('../api-util/capeswapNew12/stripeBilling');
const core = require('../../src/util/capeswapMembershipBillingCore');
const { billing } = require('./capeswapMembershipBilling');

const KEY = 'rk_test_abcdefghijklmnop';
const ENV = { NEW12_MEMBERSHIP_BILLING_ENABLED: 'true', CAPESWAP_STRIPE_BILLING_KEY: KEY };
const at = iso => Date.parse(iso) / 1000;

const subscription = (extra = {}) => ({
  id: 'sub_1',
  status: 'active',
  current_period_end: at('2027-01-14T00:00:00Z'),
  cancel_at_period_end: false,
  cancel_at: null,
  plan: {
    amount: 1000,
    currency: 'usd',
    interval: 'month',
    product: { id: 'prod_1', name: 'Premium monthly' },
  },
  ...extra,
});
const invoice = (paidAt, extra = {}) => ({
  status: 'paid',
  amount_paid: 1000,
  currency: 'usd',
  created: at(paidAt),
  status_transitions: { paid_at: at(paidAt) },
  hosted_invoice_url: 'https://invoice.stripe.com/i/acct_1/test_x',
  ...extra,
});

const fakeRes = () => {
  const res = { statusCode: null, body: null };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.set = () => res;
  res.json = body => {
    res.body = body;
    return res;
  };
  res.end = () => res;
  return res;
};

// A fake Stripe: answers by address, and keeps what was asked
const fakeStripe = ({ customers = [{ id: 'cus_AAAA1' }], subs = [], invoices = [] } = {}) => {
  const asked = [];
  const transport = jest.fn(async (url, options) => {
    asked.push({ url, headers: options.headers });
    const path = new URL(url).pathname;
    const data = path.endsWith('/customers')
      ? customers
      : path.endsWith('/subscriptions')
      ? subs
      : path.endsWith('/invoices')
      ? invoices
      : [];
    return { ok: true, status: 200, json: async () => ({ data }) };
  });
  return { transport, asked };
};

const signedIn = (attributes = { email: 'fan@example.com', emailVerified: true }) =>
  requireUser.mockResolvedValue({ userId: 'u1', isAdmin: false, user: { attributes } });

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('turning Stripe records into what the member sees', () => {
  it('says when a running membership renews, and its price', () => {
    expect(core.membershipOf(subscription())).toEqual({
      name: 'Premium monthly',
      interval: 'month',
      amount: 1000,
      currency: 'USD',
      status: 'renews',
      renewsOn: '2027-01-14T00:00:00.000Z',
      endsOn: null,
    });
  });

  it('says when a cancelled one ends instead', () => {
    const ending = core.membershipOf(subscription({ cancel_at_period_end: true }));
    expect(ending.status).toBe('ends');
    expect(ending.endsOn).toBe('2027-01-14T00:00:00.000Z');
    expect(ending.renewsOn).toBeNull();
    const scheduled = core.membershipOf(subscription({ cancel_at: at('2026-12-31T00:00:00Z') }));
    expect(scheduled.endsOn).toBe('2026-12-31T00:00:00.000Z');
  });

  it('says when the last payment did not go through, and leaves out ended ones', () => {
    expect(core.membershipOf(subscription({ status: 'past_due' })).status).toBe('pastDue');
    expect(core.membershipOf(subscription({ status: 'canceled' }))).toBeNull();
    expect(core.membershipOf(subscription({ status: 'incomplete_expired' }))).toBeNull();
  });

  it('reads the newer Stripe shape too (dates on the item)', () => {
    const newer = core.membershipOf({
      status: 'active',
      items: {
        data: [
          {
            current_period_end: at('2027-02-01T00:00:00Z'),
            price: { unit_amount: 10000, currency: 'usd', recurring: { interval: 'year' } },
          },
        ],
      },
    });
    expect(newer).toMatchObject({
      interval: 'year',
      amount: 10000,
      renewsOn: '2027-02-01T00:00:00.000Z',
      name: null,
    });
  });

  it('lists paid charges newest first, at most 12, with only Stripe receipt links', () => {
    const many = Array.from({ length: 14 }, (_, i) =>
      invoice(`2026-${`${(i % 12) + 1}`.padStart(2, '0')}-0${(i % 9) + 1}T00:00:00Z`)
    );
    const { charges } = core.billingOf([], [...many, invoice('2026-12-10T00:00:00Z')]);
    expect(charges).toHaveLength(12);
    expect(charges[0].paidAt).toBe('2026-12-10T00:00:00.000Z');
    expect(core.chargeOf(invoice('2026-01-01T00:00:00Z', { status: 'open' }))).toBeNull();
    expect(
      core.chargeOf(invoice('2026-01-01T00:00:00Z', { hosted_invoice_url: 'https://evil.test/x' }))
        .receiptUrl
    ).toBeNull();
  });
});

describe('the switch and the key', () => {
  it('stays off without a read-only key, whatever the switch says', () => {
    expect(isNew12On('membershipBilling', { NEW12_MEMBERSHIP_BILLING_ENABLED: 'true' })).toBe(
      false
    );
    expect(isNew12On('membershipBilling', ENV)).toBe(true);
    // A full secret key is not taken: this only ever reads
    expect(billingKeyOf({ CAPESWAP_STRIPE_BILLING_KEY: 'sk_test_abcdefghijklmnop' })).toBeNull();
    expect(
      isNew12On('membershipBilling', {
        ...ENV,
        CAPESWAP_STRIPE_BILLING_KEY: 'sk_test_abcdefghijklmnop',
      })
    ).toBe(false);
  });
});

describe('GET /api/capeswap/membership-billing', () => {
  it('answers 404 while off, without asking Stripe', async () => {
    const stripe = fakeStripe();
    signedIn();
    const res = fakeRes();
    await billing({}, res, { env: {}, transport: stripe.transport });
    expect(res.statusCode).toBe(404);
    expect(stripe.transport).not.toHaveBeenCalled();
  });

  it('finds the member by email and answers their membership and charges', async () => {
    const stripe = fakeStripe({
      subs: [subscription()],
      invoices: [invoice('2026-11-14T00:00:00Z'), invoice('2026-12-14T00:00:00Z')],
    });
    signedIn();
    const res = fakeRes();
    await billing({}, res, { env: ENV, transport: stripe.transport });
    expect(res.body.ok).toBe(true);
    expect(res.body.found).toBe(true);
    expect(res.body.memberships).toHaveLength(1);
    expect(res.body.memberships[0].renewsOn).toBe('2027-01-14T00:00:00.000Z');
    expect(res.body.charges.map(c => c.paidAt)).toEqual([
      '2026-12-14T00:00:00.000Z',
      '2026-11-14T00:00:00.000Z',
    ]);
    const customersCall = new URL(stripe.asked[0].url);
    expect(customersCall.pathname).toBe('/v1/customers');
    expect(customersCall.searchParams.get('email')).toBe('fan@example.com');
    expect(stripe.asked[0].headers.Authorization).toBe(`Bearer ${KEY}`);
    // Every call reads; none of them is anything but GET
    expect(stripe.transport.mock.calls.every(([, o]) => o.method === 'GET')).toBe(true);
  });

  it('answers "not found" when Stripe has no customer with that email', async () => {
    const stripe = fakeStripe({ customers: [] });
    signedIn();
    const res = fakeRes();
    await billing({}, res, { env: ENV, transport: stripe.transport });
    expect(res.body).toEqual({ ok: true, found: false, memberships: [], charges: [] });
    expect(stripe.transport).toHaveBeenCalledTimes(1);
  });

  it('asks Stripe nothing for an account whose email is not confirmed', async () => {
    const stripe = fakeStripe();
    signedIn({ email: 'fan@example.com', emailVerified: false });
    const res = fakeRes();
    await billing({}, res, { env: ENV, transport: stripe.transport });
    expect(res.body.found).toBe(false);
    expect(res.body.needsEmailCheck).toBe(true);
    expect(stripe.transport).not.toHaveBeenCalled();
  });

  it('answers "failed" when Stripe says no, and logs no email', async () => {
    signedIn();
    const res = fakeRes();
    await billing({}, res, {
      env: ENV,
      transport: async () => ({ ok: false, status: 401, json: async () => ({}) }),
    });
    expect(res.statusCode).toBe(502);
    expect(res.body.error).toBe('failed');
    const logged = console.log.mock.calls.map(c => c.join(' ')).join('\n'); // eslint-disable-line no-console
    expect(logged).not.toContain('fan@example.com');
  });
});
