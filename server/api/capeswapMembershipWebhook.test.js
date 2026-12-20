/**
 * CapeSwap memberships webhook: joining turns the perks on and sends the welcome email; cancel,
 * unpaid and refund take the perks away at the right time; yearly plans get a renewal reminder.
 * Stripe, Sharetribe and the email service are stand-ins.
 */
const crypto = require('crypto');
const { webhook, handleEvent, PATH, EVENTS } = require('./capeswapMembershipWebhook');
const { forgetListForTests } = require('../api-util/capeswapMembership/members');
const { planOfProduct, subscriptionInfo } = require('../api-util/capeswapMembership/core');

const SECRET = 'whsec_test_membership';
const NOW = Date.UTC(2026, 11, 20, 12, 0, 0);
const NOW_S = Math.floor(NOW / 1000);
const DAY = 24 * 60 * 60;
const USER_ID = '6b3f0000-1111-4222-8333-444455556666';
const OTHER_ID = '6b3f0000-1111-4222-8333-777788889999';
const ENV = {
  STRIPE_MEMBERSHIP_WEBHOOK_SECRET: SECRET,
  REACT_APP_MEMBERSHIP_MANAGE_URL: 'https://billing.stripe.com/p/login/test_portal123',
  REACT_APP_STRIPE_PUBLISHABLE_KEY: 'pk_test_123',
};

const PRODUCTS = {
  premium: { id: 'prod_premium', name: 'CapeSwap Premium', metadata: {} },
  gold: { id: 'prod_gold', name: 'CapeSwap Gold', metadata: {} },
};

// ---------- stand-ins ----------

const makeClient = () => {
  const users = {
    [USER_ID]: {
      id: { uuid: USER_ID },
      attributes: {
        email: 'pat@example.com',
        profile: { firstName: 'Pat', metadata: {} },
      },
    },
    [OTHER_ID]: {
      id: { uuid: OTHER_ID },
      attributes: { email: 'sam@example.com', profile: { firstName: 'Sam', metadata: {} } },
    },
  };
  const writes = [];
  const client = {
    users,
    writes,
    failNext: null,
    get: async (path, query) => {
      if (client.failNext) {
        const error = new Error('down');
        error.status = client.failNext;
        client.failNext = null;
        throw error;
      }
      if (path === 'users/show') {
        const user = users[query.id];
        if (!user) {
          const error = new Error('not found');
          error.status = 404;
          throw error;
        }
        return { data: JSON.parse(JSON.stringify(user)) };
      }
      if (path === 'users/query') {
        return { data: Object.values(users), meta: { totalPages: 1 } };
      }
      throw new Error(`unexpected ${path}`);
    },
    post: async (path, body) => {
      expect(path).toBe('users/update_profile');
      writes.push(body);
      const user = users[body.id];
      user.attributes.profile.metadata = { ...user.attributes.profile.metadata, ...body.metadata };
      return { data: user };
    },
  };
  return client;
};

const sub = (
  id,
  { plan = 'premium', interval = 'month', amount = 1000, status = 'active', ...rest } = {}
) => ({
  id,
  customer: 'cus_pat123',
  status,
  current_period_end: NOW_S + (interval === 'year' ? 365 : 30) * DAY,
  cancel_at_period_end: false,
  cancel_at: null,
  items: {
    data: [
      {
        price: {
          unit_amount: amount,
          currency: 'usd',
          recurring: { interval },
          product: PRODUCTS[plan],
        },
      },
    ],
  },
  ...rest,
});

const makeReader = () => {
  const reader = {
    subscriptions: {},
    customers: { cus_pat123: { id: 'cus_pat123', email: 'Pat@Example.com' } },
    invoices: {},
    subscription: async id => reader.subscriptions[id] || null,
    customer: async id => reader.customers[id] || null,
    paidInvoices: async customer => reader.invoices[customer] || [],
  };
  return reader;
};

const makeSender = () => {
  const sent = [];
  return { sent, name: 'test', dryRun: false, send: async m => sent.push(m) && { ok: true } };
};

const metaOf = (client, id = USER_ID) => client.users[id].attributes.profile.metadata;

let client;
let reader;
let sender;
beforeEach(() => {
  forgetListForTests();
  client = makeClient();
  reader = makeReader();
  sender = makeSender();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
});

const run = (event, now = NOW) => handleEvent(event, { now, env: ENV, client, reader, sender });
const checkoutEvent = (subscriptionId, extra = {}) => ({
  id: 'evt_1',
  type: 'checkout.session.completed',
  created: NOW_S,
  data: {
    object: {
      mode: 'subscription',
      subscription: subscriptionId,
      customer: 'cus_pat123',
      client_reference_id: USER_ID,
      customer_details: { email: 'pat@example.com' },
      ...extra,
    },
  },
});
const subEvent = (type, id) => ({ id: 'evt_s', type, created: NOW_S, data: { object: { id } } });

// ---------- signature and setup ----------

describe('the webhook door', () => {
  const signed = (body, secret = SECRET, t = NOW_S) => {
    const sig = crypto
      .createHmac('sha256', secret)
      .update(`${t}.${body}`)
      .digest('hex');
    return `t=${t},v1=${sig}`;
  };
  const response = () => {
    const res = {
      statusCode: null,
      status: c => ((res.statusCode = c), res),
      end: () => res,
      json: () => res,
    };
    return res;
  };
  const reqOf = (body, header) => ({
    body: Buffer.from(body),
    get: name => (name === 'stripe-signature' ? header : undefined),
  });

  it('has the address and notices the Stripe endpoint needs', () => {
    expect(PATH).toBe('/api/capeswap/stripe-membership-webhook');
    expect(EVENTS).toEqual(
      expect.arrayContaining([
        'checkout.session.completed',
        'customer.subscription.deleted',
        'charge.refunded',
        'invoice.upcoming',
      ])
    );
  });

  it('answers 503 without the secret, 400 for a wrong signature', async () => {
    const body = JSON.stringify(checkoutEvent('sub_aaaaaa1'));
    let res = response();
    await webhook(reqOf(body, signed(body)), res, { now: NOW, env: {}, client, reader, sender });
    expect(res.statusCode).toBe(503);
    res = response();
    await webhook(reqOf(body, signed(body, 'whsec_wrong')), res, {
      now: NOW,
      env: ENV,
      client,
      reader,
      sender,
    });
    expect(res.statusCode).toBe(400);
    res = response();
    await webhook(reqOf(body, signed(body, SECRET, NOW_S - 3600)), res, {
      now: NOW,
      env: ENV,
      client,
      reader,
      sender,
    });
    expect(res.statusCode).toBe(400);
    expect(client.writes).toEqual([]);
  });

  it('answers 200 for a signed notice and 500 when Sharetribe is down, so Stripe retries', async () => {
    reader.subscriptions.sub_aaaaaa1 = sub('sub_aaaaaa1');
    const body = JSON.stringify(checkoutEvent('sub_aaaaaa1'));
    client.failNext = 502;
    let res = response();
    await webhook(reqOf(body, signed(body)), res, { now: NOW, env: ENV, client, reader, sender });
    expect(res.statusCode).toBe(500);
    res = response();
    await webhook(reqOf(body, signed(body)), res, { now: NOW, env: ENV, client, reader, sender });
    expect(res.statusCode).toBe(200);
    expect(metaOf(client).premium).toBe(true);
  });
});

// ---------- joining ----------

describe('joining', () => {
  it('Premium monthly: perks on, the account remembers the subscription, one welcome email', async () => {
    reader.subscriptions.sub_aaaaaa1 = sub('sub_aaaaaa1');
    expect(await run(checkoutEvent('sub_aaaaaa1'))).toBe('premium-on');
    const meta = metaOf(client);
    expect(meta.premium).toBe(true);
    expect(meta.capeswapMembership.customer).toBe('cus_pat123');
    expect(meta.capeswapMembership.premium).toMatchObject({
      subscription: 'sub_aaaaaa1',
      interval: 'month',
      amount: 1000,
      status: 'active',
      perks: true,
      endsOn: null,
      confirmedFor: 'sub_aaaaaa1',
    });
    expect(sender.sent).toHaveLength(1);
    const mail = sender.sent[0];
    expect(mail.to).toBe('pat@example.com');
    expect(mail.subject).toBe('Welcome to CapeSwap Premium');
    expect(mail.text).toContain('Hi Pat,');
    expect(mail.text).toContain('$10 a month');
    expect(mail.text).toContain('renews every month until you cancel');
    expect(mail.text).toContain(
      'https://billing.stripe.com/p/login/test_portal123?prefilled_email=pat%40example.com'
    );
    expect(mail.text).toContain('/account/membership');
    expect(mail.idempotencyKey).toMatch(/^membership-joined-[0-9a-f]{32}$/);

    // Stripe sends the same notice again: no second email, no new write
    const writes = client.writes.length;
    expect(await run(checkoutEvent('sub_aaaaaa1'))).toBe('premium-on-unchanged');
    expect(sender.sent).toHaveLength(1);
    expect(client.writes).toHaveLength(writes);
  });

  it('Gold yearly turns on gold only, and Premium stays as it was', async () => {
    reader.subscriptions.sub_gold001 = sub('sub_gold001', {
      plan: 'gold',
      interval: 'year',
      amount: 30000,
    });
    expect(await run(checkoutEvent('sub_gold001'))).toBe('gold-on');
    expect(metaOf(client).gold).toBe(true);
    expect(metaOf(client).premium).toBeUndefined();
    expect(sender.sent[0].text).toContain('$300 a year');
    expect(sender.sent[0].subject).toBe('Welcome to CapeSwap Gold');
  });

  it('finds the account by the locked email when the link had no user ID', async () => {
    reader.subscriptions.sub_aaaaaa1 = sub('sub_aaaaaa1');
    const event = checkoutEvent('sub_aaaaaa1', {
      client_reference_id: null,
      customer_details: { email: 'PAT@example.com' },
    });
    expect(await run(event)).toBe('premium-on');
    expect(metaOf(client).premium).toBe(true);
  });

  it('a subscription notice before the checkout notice still finds the account (by email)', async () => {
    reader.subscriptions.sub_aaaaaa1 = sub('sub_aaaaaa1');
    expect(await run(subEvent('customer.subscription.created', 'sub_aaaaaa1'))).toBe('premium-on');
    expect(sender.sent).toHaveLength(0);
    expect(await run(checkoutEvent('sub_aaaaaa1'))).toBe('premium-on');
    expect(sender.sent).toHaveLength(1);
  });

  it('changes nothing for a payment that is not a membership, or no account', async () => {
    reader.subscriptions.sub_other01 = sub('sub_other01');
    reader.subscriptions.sub_other01.items.data[0].price.product = {
      id: 'prod_x',
      name: 'Gift card',
      metadata: {},
    };
    expect(await run(checkoutEvent('sub_other01'))).toBe('not-membership');
    reader.subscriptions.sub_aaaaaa1 = sub('sub_aaaaaa1', { customer: 'cus_nobody1' });
    const event = checkoutEvent('sub_aaaaaa1', {
      client_reference_id: null,
      customer_details: { email: 'x@y.com' },
    });
    expect(await run(event)).toBe('no-member');
    expect(
      await run({ type: 'checkout.session.completed', data: { object: { mode: 'payment' } } })
    ).toBe('not-subscription');
    expect(await run({ type: 'payment_intent.succeeded', data: { object: {} } })).toBe('ignored');
    expect(client.writes).toEqual([]);
    expect(sender.sent).toEqual([]);
  });
});

// ---------- cancel, unpaid, refund ----------

describe('when the perks stop', () => {
  beforeEach(async () => {
    reader.subscriptions.sub_aaaaaa1 = sub('sub_aaaaaa1');
    await run(checkoutEvent('sub_aaaaaa1'));
  });

  it('cancelled at the end of the period: the perks stay until Stripe ends it', async () => {
    reader.subscriptions.sub_aaaaaa1 = sub('sub_aaaaaa1', { cancel_at_period_end: true });
    expect(await run(subEvent('customer.subscription.updated', 'sub_aaaaaa1'))).toBe('premium-on');
    const record = metaOf(client).capeswapMembership.premium;
    expect(metaOf(client).premium).toBe(true);
    expect(record.endsOn).toBe(new Date((NOW_S + 30 * DAY) * 1000).toISOString());
    expect(record.renewsOn).toBeNull();

    reader.subscriptions.sub_aaaaaa1 = sub('sub_aaaaaa1', { status: 'canceled' });
    expect(await run(subEvent('customer.subscription.deleted', 'sub_aaaaaa1'))).toBe('premium-off');
    expect(metaOf(client).premium).toBe(false);
    expect(metaOf(client).capeswapMembership.premium.perks).toBe(false);
  });

  it('a failed payment keeps the perks while Stripe retries; unpaid takes them away', async () => {
    reader.subscriptions.sub_aaaaaa1 = sub('sub_aaaaaa1', { status: 'past_due' });
    await run({
      type: 'invoice.payment_failed',
      created: NOW_S,
      data: { object: { subscription: 'sub_aaaaaa1' } },
    });
    expect(metaOf(client).premium).toBe(true);
    reader.subscriptions.sub_aaaaaa1 = sub('sub_aaaaaa1', { status: 'unpaid' });
    await run(subEvent('customer.subscription.updated', 'sub_aaaaaa1'));
    expect(metaOf(client).premium).toBe(false);
  });

  it('a full refund takes the perks away at once; a later payment brings them back', async () => {
    reader.invoices.cus_pat123 = [
      {
        id: 'in_aaaaaa1',
        charge: 'ch_aaaaaa1',
        payment_intent: 'pi_aaaaaa1',
        subscription: 'sub_aaaaaa1',
      },
    ];
    const refund = {
      type: 'charge.refunded',
      created: NOW_S + 60,
      data: {
        object: {
          id: 'ch_aaaaaa1',
          customer: 'cus_pat123',
          payment_intent: 'pi_aaaaaa1',
          refunded: false,
        },
      },
    };
    expect(await run(refund)).toBe('partial-refund');
    expect(metaOf(client).premium).toBe(true);

    refund.data.object.refunded = true;
    expect(await run(refund)).toBe('premium-off');
    expect(metaOf(client).premium).toBe(false);
    expect(metaOf(client).capeswapMembership.premium.refundedAt).toBe(NOW_S + 60);

    // The subscription is still active at Stripe: an update must not hand the perks back
    expect(await run(subEvent('customer.subscription.updated', 'sub_aaaaaa1'))).toBe(
      'premium-off-unchanged'
    );
    expect(metaOf(client).premium).toBe(false);

    // The next month's payment goes through: perks on again
    await run({
      type: 'invoice.paid',
      created: NOW_S + 30 * DAY,
      data: { object: { subscription: 'sub_aaaaaa1' } },
    });
    expect(metaOf(client).premium).toBe(true);
    expect(metaOf(client).capeswapMembership.premium.refundedAt).toBeNull();
  });

  it('a refund found through the newer invoice shape (parent.subscription_details)', async () => {
    reader.invoices.cus_pat123 = [
      {
        id: 'in_aaaaaa1',
        payment_intent: 'pi_aaaaaa1',
        parent: { subscription_details: { subscription: 'sub_aaaaaa1' } },
      },
    ];
    const refund = {
      type: 'charge.refunded',
      created: NOW_S + 60,
      data: {
        object: {
          id: 'ch_zzzzzz9',
          customer: 'cus_pat123',
          payment_intent: 'pi_aaaaaa1',
          refunded: true,
        },
      },
    };
    expect(await run(refund)).toBe('premium-off');
  });

  it('an older subscription ending does not end the newer one', async () => {
    reader.subscriptions.sub_bbbbbb2 = sub('sub_bbbbbb2', { status: 'canceled' });
    expect(await run(subEvent('customer.subscription.deleted', 'sub_bbbbbb2'))).toBe(
      'other-subscription'
    );
    expect(metaOf(client).premium).toBe(true);
    expect(metaOf(client).capeswapMembership.premium.subscription).toBe('sub_aaaaaa1');
  });
});

// ---------- yearly renewal reminder ----------

describe('the yearly renewal reminder', () => {
  const upcoming = id => ({
    type: 'invoice.upcoming',
    created: NOW_S,
    data: { object: { subscription: id } },
  });

  it('goes once before each yearly renewal, with the date, price and the cancel link', async () => {
    reader.subscriptions.sub_year001 = sub('sub_year001', { interval: 'year', amount: 10000 });
    await run(checkoutEvent('sub_year001'));
    expect(await run(upcoming('sub_year001'))).toBe('premium-on');
    expect(sender.sent).toHaveLength(2);
    const mail = sender.sent[1];
    expect(mail.subject).toMatch(/^Your CapeSwap Premium membership renews on December 20, 2027$/);
    expect(mail.text).toContain('renews on December 20, 2027 for $100');
    expect(mail.text).toContain('renews every year until you cancel');
    expect(mail.text).toContain('https://billing.stripe.com/p/login/test_portal123');
    await run(upcoming('sub_year001'));
    expect(sender.sent).toHaveLength(2);
  });

  it('not for monthly plans, nor for a membership that is already cancelled', async () => {
    reader.subscriptions.sub_aaaaaa1 = sub('sub_aaaaaa1');
    await run(checkoutEvent('sub_aaaaaa1'));
    await run(upcoming('sub_aaaaaa1'));
    expect(sender.sent).toHaveLength(1);

    reader.subscriptions.sub_year002 = sub('sub_year002', {
      plan: 'gold',
      interval: 'year',
      amount: 30000,
      cancel_at_period_end: true,
    });
    await run(checkoutEvent('sub_year002'));
    const before = sender.sent.length;
    await run(upcoming('sub_year002'));
    expect(sender.sent).toHaveLength(before);
  });
});

// ---------- rules ----------

describe('the rules', () => {
  it('knows the plan by the product metadata, else by its name', () => {
    expect(planOfProduct({ name: 'Anything', metadata: { capeswap_plan: 'gold' } })).toBe('gold');
    expect(planOfProduct({ name: 'CapeSwap Premium', metadata: {} })).toBe('premium');
    expect(planOfProduct({ name: 'CapeSwap Gold' })).toBe('gold');
    expect(planOfProduct({ name: 'Gift card' })).toBeNull();
    expect(planOfProduct('prod_123')).toBeNull();
  });

  it('reads a subscription', () => {
    expect(subscriptionInfo(sub('sub_year001', { interval: 'year', amount: 10000 }))).toMatchObject(
      {
        id: 'sub_year001',
        customer: 'cus_pat123',
        plan: 'premium',
        interval: 'year',
        amount: 10000,
        currency: 'USD',
        status: 'active',
      }
    );
    expect(subscriptionInfo({ id: 'nope' })).toBeNull();
  });
});
