/**
 * Trust rebuild (1-7): GET /api/capeswap/recent-sales, with a fake Sharetribe. Every order here
 * is made up for the test only.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const settings = require('../../src/config/configCapeSwapTrust');
const { recentSales, clearForTests } = require('./capeswapRecentSales');

const LISTING = '00000000-0000-4000-8000-0000000000a1';
const SELLER = '00000000-0000-4000-8000-00000000005e';
const DAY = 86400000;

const COMIC = {
  categoryLevel1: 'comics',
  itemIdentity: { brand: 'Image', line: 'Saga' },
  itemNumber: '1',
};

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

const order = (id, listingId, cents, daysAgo, ending = 'transition/auto-complete') => {
  const at = new Date(Date.now() - daysAgo * DAY).toISOString();
  return {
    id: { uuid: id },
    type: 'transaction',
    attributes: {
      transitions: [
        { transition: 'transition/confirm-payment', createdAt: at },
        { transition: ending, createdAt: at },
      ],
      lineItems: [{ code: 'line-item/item', unitPrice: { amount: cents, currency: 'USD' } }],
    },
    relationships: { listing: { data: { id: { uuid: listingId }, type: 'listing' } } },
  };
};

const soldListing = (id, condition, extra = {}) => ({
  id: { uuid: id },
  type: 'listing',
  attributes: { state: 'closed', publicData: { ...COMIC, condition, ...extra } },
});

const fakeSharetribe = ({ state = 'published', orders = [], included = [] } = {}) => ({
  get: jest.fn(async (path, params) => {
    if (path === 'listings/show') {
      return {
        data: {
          id: { uuid: LISTING },
          type: 'listing',
          attributes: {
            state,
            title: 'Saga 1',
            publicData: { ...COMIC, condition: 'very-good' },
            privateData: { secret: 'never sent' },
          },
          relationships: { author: { data: { id: { uuid: SELLER }, type: 'user' } } },
        },
      };
    }
    if (path === 'transactions/query') {
      return { data: orders, included, meta: { totalPages: 1 } };
    }
    throw new Error(`unexpected ${path} ${JSON.stringify(params)}`);
  }),
});

const threeSales = () => ({
  orders: [
    order('t1', 's1', 4000, 3),
    order('t2', 's2', 5500, 10),
    order('t3', 's3', 4800, 20),
    order('t4', 's4', 9900, 5, 'transition/cancel'),
  ],
  included: [
    soldListing('s1', 'very-good', { box: 'sealed' }),
    soldListing('s2', 'very-good'),
    soldListing('s3', 'very-good'),
    soldListing('s4', 'very-good'),
  ],
});

const ask = async (query = { listingId: LISTING }) => {
  const res = fakeRes();
  await recentSales({ query }, res);
  return res;
};

describe('recent sales route (1-7)', () => {
  let before;
  beforeEach(() => {
    before = settings.switches.recentSales;
    settings.switches.recentSales = true;
    clearForTests();
    requireUser.mockReset();
  });
  afterEach(() => {
    settings.switches.recentSales = before;
    setIntegrationClientForTests(undefined);
  });

  it('answers 404 while the switch is off', async () => {
    settings.switches.recentSales = false;
    expect((await ask()).statusCode).toBe(404);
  });

  it('refuses a listing ID that is not one', async () => {
    setIntegrationClientForTests(fakeSharetribe());
    expect((await ask({ listingId: 'abc' })).statusCode).toBe(400);
  });

  it('says it is not available without the Integration API keys', async () => {
    setIntegrationClientForTests(null);
    const res = await ask();
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, available: false, count: 0, sales: [], range: null });
  });

  it('gives the completed sales and the range, never a cancelled order or a person', async () => {
    setIntegrationClientForTests(fakeSharetribe(threeSales()));
    const res = await ask();
    expect(res.statusCode).toBe(200);
    expect(res.body.available).toBe(true);
    expect(res.body.count).toBe(3);
    expect(res.body.sales.map(s => s.amount)).toEqual([4000, 5500, 4800]);
    expect(res.body.sales[0].facts).toEqual({ condition: 'very-good', box: 'sealed' });
    expect(res.body.range).toEqual({ low: 4000, high: 5500, count: 3, condition: 'very-good' });
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/never sent|s1|t1|00000000-0000-4000-8000-00000000005e/);
  });

  it('stays hidden with fewer than 3 completed sales', async () => {
    const { orders, included } = threeSales();
    setIntegrationClientForTests(fakeSharetribe({ orders: orders.slice(1), included }));
    const res = await ask();
    expect(res.body.count).toBe(0);
    expect(res.body.sales).toEqual([]);
    expect(res.body.range).toBeNull();
  });

  it('answers about a draft only to its seller', async () => {
    setIntegrationClientForTests(fakeSharetribe({ state: 'draft', ...threeSales() }));
    requireUser.mockImplementation(async () => ({ userId: 'someone-else' }));
    expect((await ask()).statusCode).toBe(404);
    requireUser.mockImplementation(async () => ({ userId: SELLER }));
    const res = await ask();
    expect(res.statusCode).toBe(200);
    expect(res.body.range).toEqual({ low: 4000, high: 5500, count: 3, condition: 'very-good' });
  });

  it('reads the orders once for many listing views', async () => {
    const client = fakeSharetribe(threeSales());
    setIntegrationClientForTests(client);
    await ask();
    await ask();
    clearForTests();
    setIntegrationClientForTests(client);
    const reads = client.get.mock.calls.filter(([path]) => path === 'transactions/query');
    expect(reads.length).toBe(1);
  });
});
