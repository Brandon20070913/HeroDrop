/**
 * Trust rebuild (6-4): GET /api/capeswap/leaderboards, with a fake Sharetribe. Every order and
 * member here is made up for the test only.
 */
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const settings = require('../../src/config/configCapeSwapTrust');
const { leaderboards, clearCacheForTests } = require('./capeswapLeaderboards');

const NOW = Date.parse('2026-12-10T12:00:00Z');
const DAY = 86400000;

const fakeRes = () => {
  const res = { statusCode: null, body: null, headers: {} };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.set = (name, value) => {
    res.headers[name] = value;
    return res;
  };
  res.json = body => {
    res.body = body;
    return res;
  };
  return res;
};

const order = (sellerId, buyerId, when, ending = 'transition/auto-complete', extra = []) => {
  const at = new Date(when).toISOString();
  return {
    id: { uuid: `${sellerId}-${buyerId}-${when}` },
    type: 'transaction',
    attributes: {
      transitions: [
        { transition: 'transition/confirm-payment', createdAt: at },
        ...extra.map(([transition, t]) => ({ transition, createdAt: new Date(t).toISOString() })),
        { transition: ending, createdAt: at },
      ],
      lineItems: [{ code: 'line-item/item', unitPrice: { amount: 123456, currency: 'USD' } }],
      payinTotal: { amount: 123456, currency: 'USD' },
    },
    relationships: {
      provider: { data: { id: { uuid: sellerId }, type: 'user' } },
      customer: { data: { id: { uuid: buyerId }, type: 'user' } },
    },
  };
};

const member = (id, { claims90 = 0, showName = false } = {}) => ({
  id: { uuid: id },
  type: 'user',
  attributes: {
    banned: false,
    deleted: false,
    email: `${id}@example.com`,
    profile: {
      displayName: `Name ${id}`,
      abbreviatedName: 'NM',
      publicData: showName ? { showNameOnBoards: true } : {},
      metadata:
        claims90 === null ? {} : { sellerTrust: { sales: 9, positivePercent: 95, claims90 } },
      privateData: { secret: 'never sent' },
    },
  },
  relationships: { profileImage: { data: null } },
});

const inDecember = day => Date.parse(`2026-12-0${day}T15:00:00Z`);

// This month: "goodseller" sold to three collectors (one of them twice), "claimseller" has a
// claim against them, "shown" asked to be named, "hidden" did not, "nopay" left an accepted offer unpaid last
// summer (only seen in their own orders).
const monthOrders = () => [
  order('goodseller', 'shown', inDecember(2)),
  order('goodseller', 'shown', inDecember(3)),
  order('goodseller', 'hidden', inDecember(4)),
  order('goodseller', 'nopay', inDecember(5)),
  order('othershop', 'shown', inDecember(6)),
  order('othershop', 'hidden', inDecember(6), 'transition/cancel'),
  order('claimseller', 'hidden', inDecember(7)),
  order('claimseller', 'shown', inDecember(7)),
  order('claimseller', 'nopay', inDecember(8)),
];

const MEMBERS = [
  member('goodseller'),
  member('othershop'),
  member('claimseller', { claims90: 1 }),
  member('shown', { claims90: null, showName: true }),
  member('hidden', { claims90: null }),
  member('nopay', { claims90: null }),
];

const fakeSharetribe = (orders = monthOrders()) => ({
  get: jest.fn(async (path, params) => {
    if (path !== 'transactions/query') {
      throw new Error(`unexpected ${path}`);
    }
    if (params.customerId) {
      // One buyer's own orders over the last year
      const own = orders.filter(tx => tx.relationships.customer.data.id.uuid === params.customerId);
      const failed =
        params.customerId === 'nopay'
          ? [order('someone', 'nopay', NOW - 150 * DAY, 'transition/expire-offer-hold')]
          : [];
      return { data: [...own, ...failed], meta: { totalPages: 1 } };
    }
    return { data: orders, included: MEMBERS, meta: { totalPages: 1 } };
  }),
});

const ask = async (now = NOW) => {
  const res = fakeRes();
  await leaderboards({ query: {} }, res, { now: () => now });
  return res;
};

describe('leaderboards route (6-4)', () => {
  let before;
  beforeEach(() => {
    before = { ...settings.switches };
    settings.switches.leaderboards = true;
    settings.switches.ranks = true;
    clearCacheForTests();
  });
  afterEach(() => {
    Object.assign(settings.switches, before);
    setIntegrationClientForTests(undefined);
  });

  it('answers 404 while the switch, or the ranks, are off', async () => {
    setIntegrationClientForTests(fakeSharetribe());
    settings.switches.leaderboards = false;
    expect((await ask()).statusCode).toBe(404);
    settings.switches.leaderboards = true;
    settings.switches.ranks = false;
    expect((await ask()).statusCode).toBe(404);
  });

  it('says it is not available without the Integration API keys', async () => {
    setIntegrationClientForTests(null);
    const res = await ask();
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, available: false, sellers: [], collectors: [] });
  });

  it('lists clean sellers and collectors, and never a hidden buyer or an amount', async () => {
    setIntegrationClientForTests(fakeSharetribe());
    const res = await ask();
    expect(res.statusCode).toBe(200);
    expect(res.body.month).toBe('2026-12');
    // claimseller has a claim against them; repeat deals with "shown" count once
    expect(res.body.sellers).toEqual([
      {
        id: 'goodseller',
        name: 'Name goodseller',
        initials: 'NM',
        image: null,
        rank: null,
        sales: 3,
        matchedPercent: 95,
      },
      {
        id: 'othershop',
        name: 'Name othershop',
        initials: 'NM',
        image: null,
        rank: null,
        sales: 1,
        matchedPercent: 95,
      },
    ]);
    // "nopay" failed a deal in the last year
    expect(res.body.collectors).toEqual([
      { id: 'shown', name: 'Name shown', initials: 'NM', image: null, rank: null, orders: 3 },
      { hidden: true, orders: 2 },
    ]);
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/Name hidden|"id":"hidden"|1234|example\.com|never sent|nopay/);
    expect(res.headers['Cache-Control']).toBe('no-store');
  });

  it('works the boards out once an hour, and starts again when the month changes', async () => {
    const client = fakeSharetribe();
    setIntegrationClientForTests(client);
    const monthReads = () =>
      client.get.mock.calls.filter(([, params]) => !params.customerId).length;
    await ask();
    await ask(NOW + 30 * 60 * 1000);
    expect(monthReads()).toBe(1);
    await ask(NOW + 61 * 60 * 1000);
    expect(monthReads()).toBe(2);

    // Just after midnight on January 1 in New York: December's deals don't count
    const res = await ask(Date.parse('2027-01-01T05:00:30Z'));
    expect(monthReads()).toBe(3);
    expect(res.body.month).toBe('2027-01');
    expect(res.body.sellers).toEqual([]);
    expect(res.body.collectors).toEqual([]);
  });
});
