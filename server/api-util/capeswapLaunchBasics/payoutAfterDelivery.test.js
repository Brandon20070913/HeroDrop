/**
 * Launch basics, Build 5 (MONEY RULE): the switch, the prepared order process, the seller's
 * tracking number, the hourly look at the carriers, and the rules Ask CapeSwap is given.
 */
const fs = require('fs');
const path = require('path');

jest.mock('../capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../capeswapFirsts/routeHelpers');
const { setIntegrationClientForTests } = require('../capeswapIntegration');
const { isLaunchBasicOn, launchBasicSettings, launchBasicSwitches } = require('./switches');
const { lookOnce, isDeliveredAfterOrder } = require('./deliveryWatch');
const { createShippo, isShippoTestKey } = require('./shippo');
const { save } = require('../../api/capeswapOrderTracking');
const { refundRules } = require('../capeswapAi/policyRules');
const afterDelivery = require('../../../src/config/configPayoutAfterDelivery');
const guarantee = require('../../../src/config/configCapeSwapGuarantee');
const core = require('../../../src/util/capeswapPayoutAfterDeliveryCore');

const ROOT = path.join(__dirname, '../../..');
const ON = {
  LAUNCH_PAYOUT_AFTER_DELIVERY_ENABLED: 'true',
  LAUNCH_PAYOUT_FROM_PROCESS_VERSION: '3',
};

describe('the Build 5 switch', () => {
  it('starts off', () => {
    expect(isLaunchBasicOn('payoutAfterDelivery', {})).toBe(false);
    expect(launchBasicSwitches({}).payoutAfterDelivery).toBe(false);
    expect(launchBasicSettings({})).toEqual({ payoutFromVersion: null });
  });

  it('stays off until the process version is set too', () => {
    expect(
      isLaunchBasicOn('payoutAfterDelivery', { LAUNCH_PAYOUT_AFTER_DELIVERY_ENABLED: 'true' })
    ).toBe(false);
    expect(
      isLaunchBasicOn('payoutAfterDelivery', {
        LAUNCH_PAYOUT_AFTER_DELIVERY_ENABLED: 'true',
        LAUNCH_PAYOUT_FROM_PROCESS_VERSION: 'three',
      })
    ).toBe(false);
    expect(isLaunchBasicOn('payoutAfterDelivery', ON)).toBe(true);
    expect(launchBasicSettings(ON)).toEqual({ payoutFromVersion: 3 });
  });

  it('"false" always wins, and the version alone turns nothing on', () => {
    expect(
      isLaunchBasicOn('payoutAfterDelivery', {
        ...ON,
        LAUNCH_PAYOUT_AFTER_DELIVERY_ENABLED: 'false',
      })
    ).toBe(false);
    expect(
      isLaunchBasicOn('payoutAfterDelivery', { LAUNCH_PAYOUT_FROM_PROCESS_VERSION: '3' })
    ).toBe(false);
    expect(launchBasicSettings({ LAUNCH_PAYOUT_FROM_PROCESS_VERSION: '3' })).toEqual({
      payoutFromVersion: null,
    });
  });
});

describe('the prepared order process (ext/launch-basics/default-purchase)', () => {
  const folder = path.join(ROOT, 'ext/launch-basics/default-purchase');
  const edn = fs.readFileSync(path.join(folder, 'process.edn'), 'utf8');
  const live = fs.readFileSync(
    path.join(ROOT, 'ext/transaction-processes/default-purchase/process.edn'),
    'utf8'
  );

  it("waits Brandon's number of days after delivery, the same as the report window", () => {
    const block = edn.slice(edn.indexOf(':transition/auto-mark-received-after-carrier-delivered'));
    const period = block.match(/:fn\/period \["P(\d+)D"\]/);
    expect(Number(period[1])).toBe(afterDelivery.afterDeliveryDays);
    expect(afterDelivery.afterDeliveryDays).toBe(3);
    expect(guarantee.reportDays).toBe(afterDelivery.afterDeliveryDays);
  });

  it('keeps the 14-day timer from "shipped" as the fallback', () => {
    const block = edn.slice(
      edn.indexOf('{:name :transition/auto-mark-received,'),
      edn.indexOf('{:name :transition/dispute,')
    );
    expect(block).toContain('[:time/first-entered-state :state/delivered]');
    expect(block).toContain('"P14D"');
  });

  it('has every new step the website and server use, with a payout only where it should', () => {
    Object.values(core.TRANSITIONS).forEach(name => expect(edn).toContain(`{:name :${name},`));
    // Exactly two more steps send a payout than today: the buyer's "received" and the timer
    const payouts = text => text.split(':action/stripe-create-payout').length - 1;
    expect(payouts(edn)).toBe(payouts(live) + 2);
    const blockOf = name => edn.slice(edn.indexOf(`{:name :${name},`)).split('\n  {:name')[0];
    expect(blockOf(core.TRANSITIONS.MARK_CARRIER_DELIVERED)).not.toContain('stripe');
    expect(blockOf(core.TRANSITIONS.AUTO_MARK_RECEIVED)).toContain(':action/stripe-create-payout');
    expect(blockOf(core.TRANSITIONS.MARK_RECEIVED)).toContain(':action/stripe-create-payout');
  });

  it('has an email for every notification, and changes nothing that is live', () => {
    const templates = [...edn.matchAll(/:template :([a-z-]+)\}/g)].map(m => m[1]);
    expect(templates.length).toBeGreaterThan(30);
    [...new Set(templates)].forEach(name => {
      expect(fs.existsSync(path.join(folder, 'templates', name, `${name}-html.html`))).toBe(true);
      expect(fs.existsSync(path.join(folder, 'templates', name, `${name}-subject.txt`))).toBe(true);
    });
    expect(live).not.toContain('carrier-delivered');
  });
});

describe('Shippo', () => {
  it('asks for one tracking number with the key, and reads its status', async () => {
    const transport = jest.fn(async () => ({
      ok: true,
      json: async () => ({ tracking_status: { status: 'DELIVERED', status_date: '2027-03-04' } }),
    }));
    const shippo = createShippo({ env: { SHIPPO_API_KEY: 'shippo_test_abc' }, transport });
    expect(await shippo.getTrack({ carrier: 'usps', number: '9400 1' })).toEqual({
      status: 'DELIVERED',
      statusDate: '2027-03-04',
    });
    const [url, options] = transport.mock.calls[0];
    expect(url).toBe('https://api.goshippo.com/tracks/usps/9400%201');
    expect(options.headers.Authorization).toBe('ShippoToken shippo_test_abc');
  });

  it('is off without a key, and knows a test key', () => {
    expect(createShippo({ env: {} })).toBeNull();
    expect(isShippoTestKey({ SHIPPO_API_KEY: 'shippo_test_abc' })).toBe(true);
    expect(isShippoTestKey({ SHIPPO_API_KEY: 'shippo_live_abc' })).toBe(false);
  });
});

describe('POST /api/capeswap/order-tracking', () => {
  const TX = '00000000-0000-4000-8000-0000000000f1';
  const SELLER = '00000000-0000-4000-8000-0000000000a1';
  const BUYER = '00000000-0000-4000-8000-0000000000b1';
  const NOW = Date.parse('2027-03-01T15:00:00.000Z');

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
  const fakeClient = (
    lastTransition = 'transition/confirm-payment',
    deliveryMethod = 'shipping'
  ) => {
    const posts = [];
    return {
      posts,
      get: jest.fn(async () => ({
        data: {
          id: TX,
          attributes: { lastTransition, protectedData: { deliveryMethod } },
          relationships: { provider: { data: { id: SELLER } } },
        },
      })),
      post: jest.fn(async (p, body) => {
        posts.push({ path: p, body });
        return { data: {} };
      }),
    };
  };
  const run = async (client, body, { userId = SELLER, env = ON } = {}) => {
    setIntegrationClientForTests(client);
    requireUser.mockResolvedValue({ userId });
    const res = fakeRes();
    await save({ body }, res, { now: NOW, env });
    return res;
  };
  afterEach(() => {
    setIntegrationClientForTests(null);
    requireUser.mockReset();
  });

  it("saves the seller's tracking number on the order", async () => {
    const client = fakeClient();
    const res = await run(client, {
      transactionId: TX,
      carrier: 'usps',
      number: '9400 1000 0000 0000 0000 00',
    });
    expect(res.statusCode).toBe(200);
    expect(client.posts).toEqual([
      {
        path: 'transactions/update_metadata',
        body: {
          id: TX,
          metadata: {
            capeswapTracking: {
              carrier: 'usps',
              number: '9400100000000000000000',
              savedAt: '2027-03-01T15:00:00.000Z',
            },
          },
        },
      },
    ]);
  });

  it('is not there while Build 5 is off', async () => {
    const client = fakeClient();
    const res = await run(
      client,
      { transactionId: TX, carrier: 'usps', number: '9400100000000000000000' },
      { env: {} }
    );
    expect(res.statusCode).toBe(404);
    expect(client.get).not.toHaveBeenCalled();
  });

  it("doesn't let the buyer (or anyone else) save it", async () => {
    const client = fakeClient();
    const res = await run(
      client,
      { transactionId: TX, carrier: 'usps', number: '9400100000000000000000' },
      { userId: BUYER }
    );
    expect(res.statusCode).toBe(404);
    expect(client.posts).toEqual([]);
  });

  it('only for shipped orders that are not delivered yet', async () => {
    const pickup = await run(fakeClient('transition/confirm-payment', 'pickup'), {
      transactionId: TX,
      carrier: 'usps',
      number: '9400100000000000000000',
    });
    expect(pickup.statusCode).toBe(409);
    const done = await run(fakeClient('transition/operator-mark-carrier-delivered'), {
      transactionId: TX,
      carrier: 'usps',
      number: '9400100000000000000000',
    });
    expect(done.statusCode).toBe(409);
    const shipped = await run(fakeClient('transition/mark-delivered'), {
      transactionId: TX,
      carrier: 'usps',
      number: '9400100000000000000000',
    });
    expect(shipped.statusCode).toBe(200);
  });

  it("takes Shippo's pretend numbers only while the server has a test key", async () => {
    const body = { transactionId: TX, carrier: 'usps', number: 'SHIPPO_DELIVERED' };
    expect((await run(fakeClient(), body)).statusCode).toBe(400);
    const client = fakeClient();
    const res = await run(client, body, { env: { ...ON, SHIPPO_API_KEY: 'shippo_test_abc' } });
    expect(res.statusCode).toBe(200);
    expect(client.posts[0].body.metadata.capeswapTracking.carrier).toBe('shippo');
  });

  it('answers "bad request" for a number that is not one', async () => {
    const res = await run(fakeClient(), { transactionId: TX, carrier: 'usps', number: 'hi!' });
    expect(res.statusCode).toBe(400);
    expect(res.body.reason).toBe('number');
  });
});

describe('the hourly look at the carriers', () => {
  const PAID_AT = '2027-02-01T10:00:00.000Z';
  const order = (
    id,
    { version = 3, carrier = 'usps', last = 'transition/mark-delivered', method = 'shipping' } = {}
  ) => ({
    id: { uuid: id },
    attributes: {
      createdAt: '2027-02-01T09:58:00.000Z',
      transitions: [
        { transition: 'transition/request-payment', createdAt: '2027-02-01T09:58:00.000Z' },
        { transition: 'transition/confirm-payment', createdAt: PAID_AT },
      ],
      processName: 'default-purchase',
      processVersion: version,
      lastTransition: last,
      protectedData: { deliveryMethod: method },
      metadata: carrier ? { capeswapTracking: { carrier, number: `N${id}0000000` } } : {},
    },
  });
  const run = async (orders, statuses) => {
    const posts = [];
    const client = {
      get: jest.fn(async () => ({ data: orders, meta: { totalPages: 1 } })),
      post: jest.fn(async (p, body) => {
        posts.push({ path: p, body });
        return {};
      }),
    };
    const getTrack = jest.fn(async ({ number }) => {
      const status = statuses[number];
      if (status instanceof Error) {
        throw status;
      }
      if (status && typeof status === 'object') {
        return status;
      }
      return { status: status || 'TRANSIT', statusDate: '2027-02-04T15:00:00Z' };
    });
    const counts = await lookOnce({ client, getTrack, fromVersion: 3, log: () => {} });
    return { counts, posts, client, getTrack };
  };

  it('moves an order on when its tracking says DELIVERED, and only then', async () => {
    const { counts, posts, client } = await run([order('a'), order('b')], {
      Na0000000: 'DELIVERED',
      Nb0000000: 'TRANSIT',
    });
    expect(posts).toEqual([
      {
        path: 'transactions/transition',
        body: { id: 'a', transition: 'transition/operator-mark-carrier-delivered', params: {} },
      },
    ]);
    expect(counts).toEqual({ checked: 2, delivered: 1, reused: 0, skipped: 0, failed: 0 });
    expect(client.get).toHaveBeenCalledWith('transactions/query', {
      lastTransitions: 'transition/mark-delivered,transition/operator-mark-delivered',
      processNames: 'default-purchase',
      perPage: 100,
      page: 1,
    });
  });

  it("leaves an order alone while the buyer's bank decides about the payment", async () => {
    const disputed = status => {
      const o = order('a');
      o.attributes.metadata.capeswapChargeback = { id: 'dp_test1234567890', status };
      return o;
    };
    const delivered = { Na0000000: 'DELIVERED' };
    expect((await run([disputed('needs_response')], delivered)).posts).toEqual([]);
    expect((await run([disputed('lost')], delivered)).posts).toEqual([]);
    // Won: the order goes on as usual
    expect((await run([disputed('won')], delivered)).posts).toHaveLength(1);
  });

  it('leaves alone older versions, other carriers, no tracking and pickups', async () => {
    const { counts, posts, getTrack } = await run(
      [
        order('a', { version: 2 }),
        order('b', { carrier: 'other' }),
        order('c', { carrier: null }),
        order('d', { method: 'pickup' }),
      ],
      {}
    );
    expect(getTrack).not.toHaveBeenCalled();
    expect(posts).toEqual([]);
    expect(counts.skipped).toBe(4);
  });

  it('carries on after one order fails', async () => {
    const { counts, posts } = await run([order('a'), order('b')], {
      Na0000000: new Error('Shippo is slow'),
      Nb0000000: 'DELIVERED',
    });
    expect(counts).toEqual({ checked: 2, delivered: 1, reused: 0, skipped: 0, failed: 1 });
    expect(posts.map(p => p.body.id)).toEqual(['b']);
  });

  it("doesn't move an order on with a number delivered before the order was placed", async () => {
    const { counts, posts } = await run([order('a'), order('b'), order('c')], {
      // An older parcel's number: delivered the day before this order was paid
      Na0000000: { status: 'DELIVERED', statusDate: '2027-01-31T12:00:00Z' },
      // No date from the carrier: nothing proves it, so the 14-day timer stays
      Nb0000000: { status: 'DELIVERED', statusDate: null },
      Nc0000000: { status: 'DELIVERED', statusDate: '2027-02-03T12:00:00Z' },
    });
    expect(posts.map(p => p.body.id)).toEqual(['c']);
    expect(counts).toEqual({ checked: 3, delivered: 1, reused: 2, skipped: 0, failed: 0 });
  });

  it("lets Shippo's pretend numbers through (their dates are old on purpose)", () => {
    expect(
      isDeliveredAfterOrder(
        order('a').attributes,
        { carrier: 'shippo', number: 'SHIPPO_DELIVERED' },
        { status: 'DELIVERED', statusDate: '2016-01-01T00:00:00Z' }
      )
    ).toBe(true);
  });

  it('reads every page before it moves any order on', async () => {
    const pages = [[order('a'), order('b')], [order('c')]];
    const calls = [];
    const client = {
      get: jest.fn(async (p, query) => {
        calls.push(`get ${query.page}`);
        return { data: pages[query.page - 1], meta: { totalPages: 2 } };
      }),
      post: jest.fn(async (p, body) => {
        calls.push(`move ${body.id}`);
        return {};
      }),
    };
    const getTrack = async () => ({ status: 'DELIVERED', statusDate: '2027-02-04T15:00:00Z' });
    const counts = await lookOnce({ client, getTrack, fromVersion: 3, log: () => {} });
    expect(calls).toEqual(['get 1', 'get 2', 'move a', 'move b', 'move c']);
    expect(counts.delivered).toBe(3);
  });
});

describe('Ask CapeSwap is told the rule that is on', () => {
  it('says when an order completes, before and after Build 5', () => {
    expect(refundRules({})).toContain(
      'An order is complete when the buyer marks it received, or 14 days after the seller marks it shipped, whichever comes first.'
    );
    expect(refundRules(ON)).toContain(
      "An order is complete when the buyer marks it received, or 3 days after tracking shows it delivered, whichever comes first. If tracking never shows it delivered, it's complete 14 days after the seller marks it shipped."
    );
  });
});
