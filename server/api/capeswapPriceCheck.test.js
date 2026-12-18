/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): GET /api/capeswap/price-check and
 * GET /api/capeswap/price-check/sold, with a fake Sharetribe. Every order, listing and person
 * here is made up for the test only.
 */
jest.mock('../api-util/sdk', () => ({
  ...jest.requireActual('../api-util/sdk'),
  getSdk: jest.fn(),
}));
// The real sources, with a note of every kind that was asked
jest.mock('../api-util/capeswapPriceCheck/sources', () => {
  const actual = jest.requireActual('../api-util/capeswapPriceCheck/sources');
  const askedKinds = [];
  return {
    ...actual,
    askedKinds,
    createPriceSources: options =>
      actual.createPriceSources(options).map(source => ({
        ...source,
        read: about => {
          askedKinds.push(source.kind);
          return source.read(about);
        },
      })),
  };
});

const { getSdk } = require('../api-util/sdk');
const { askedKinds } = require('../api-util/capeswapPriceCheck/sources');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const { setListingStatsForTests } = require('../api-util/capeswapListingStats');
const priceCheckServer = require('../api-util/capeswapPriceCheck');
const settings = require('../../src/config/configCapeSwapBuying');
const core = require('../../src/util/capeswapPriceCheckCore');
const { priceCheck, sold, clearForTests } = require('./capeswapPriceCheck');

const DAY = 86400000;
// The time is held still, so "3 days ago" is the same day for the test and for the server
const NOW = Date.parse('2026-12-16T12:00:00.000Z');
const LISTING = '00000000-0000-4000-8000-0000000000a1';
const SELLER = '00000000-0000-4000-8000-0000000000c1';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const KEY_VARS = ['SHARETRIBE_INTEGRATION_CLIENT_ID', 'SHARETRIBE_INTEGRATION_CLIENT_SECRET'];
const SOLD_KEY = settings.priceCheck.soldKey;
const HISTORY_KEY = settings.priceCheck.historyKey;

const usd = amount => ({ amount, currency: 'USD' });
const daysAgo = days => new Date(Date.now() - days * DAY).toISOString();
const dayOf = days => daysAgo(days).slice(0, 10);

const COMIC = {
  categoryLevel1: 'comics',
  itemIdentity: { brand: 'Marvel', line: 'The Amazing Spider-Man (1963)', edition: '' },
  itemNumber: '300',
  universe: 'marvel',
  condition: 'very-good',
};
const GRADED = { ...COMIC, gradingCompany: 'cgc', gradeScore: '9.8', certNumber: '4363925-001' };
const HOODIE = { categoryLevel1: 'apparel', universe: 'dc', condition: 'good' };

// Things that must never be sent to a browser
const SECRETS = [
  BUYER,
  SELLER,
  'Jane Buyer',
  'jane.buyer@example.com',
  '1 Hero Lane',
  '90210',
  'Sam Seller',
  'only the seller reads this',
];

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
  res.end = () => res;
  return res;
};

// ================ The fake Integration API: the orders ================ //

const order = (id, listingId, cents, days, options = {}) => {
  const { ending = ['transition/auto-complete'], metadata = {} } = options;
  const steps = [
    { transition: 'transition/confirm-payment', createdAt: daysAgo(days + 16) },
    { transition: 'transition/mark-delivered', createdAt: daysAgo(days + 14) },
    ...ending.map((transition, i) => ({ transition, createdAt: daysAgo(days - i / 24) })),
  ];
  return {
    id,
    type: 'transaction',
    attributes: {
      lastTransition: steps[steps.length - 1].transition,
      transitions: steps,
      lineItems: [
        { code: 'line-item/item', unitPrice: usd(cents), quantity: 1, lineTotal: usd(cents) },
        { code: 'line-item/shipping-fee', unitPrice: usd(800), quantity: 1, lineTotal: usd(800) },
      ],
      protectedData: {
        buyerEmail: 'jane.buyer@example.com',
        shippingDetails: {
          name: 'Jane Buyer',
          address: { line1: '1 Hero Lane', postalCode: '90210' },
        },
      },
      metadata,
    },
    relationships: {
      listing: { data: { id: listingId, type: 'listing' } },
      customer: { data: { id: BUYER, type: 'user' } },
      provider: { data: { id: SELLER, type: 'user' } },
    },
  };
};

const soldListing = (id, publicData = COMIC, title = `Sold copy ${id}`) => ({
  id,
  type: 'listing',
  attributes: {
    title,
    state: 'closed',
    price: usd(5000),
    publicData,
    privateData: { note: 'only the seller reads this' },
  },
  relationships: { images: { data: [{ id: `image-of-${id}`, type: 'image' }] } },
});
const image = id => ({
  id: `image-of-${id}`,
  type: 'image',
  attributes: {
    variants: {
      [priceCheckServer.PHOTO_VARIANT]: {
        url: `https://cdn.example.test/${id}/card.jpg`,
        width: 400,
        height: 400,
      },
    },
  },
});

// Sales of one item: [cents, days ago] each, every one its own order and its own listing
const salesOf = (list, publicData = COMIC, tag = 'sale') => ({
  orders: list.map(([cents, days], i) =>
    order(`order-${tag}-${i + 1}`, `sold-listing-${tag}-${i + 1}`, cents, days)
  ),
  included: list.flatMap((_, i) => [
    soldListing(`sold-listing-${tag}-${i + 1}`, publicData),
    image(`sold-listing-${tag}-${i + 1}`),
  ]),
});
const together = (...worlds) => ({
  orders: worlds.flatMap(w => w.orders),
  included: worlds.flatMap(w => w.included),
});

const fakeSharetribe = ({ orders = [], included = [] } = {}) => ({
  get: jest.fn(async path => {
    if (path === 'transactions/query') {
      return { data: orders, included, meta: { totalPages: 1 } };
    }
    throw new Error(`unexpected GET ${path}`);
  }),
  post: jest.fn(async path => {
    throw new Error(`unexpected POST ${path}`);
  }),
});

// ================ The fake Marketplace API: what the visitor may see ================ //

const listingOf = (publicData = COMIC, options = {}) => {
  const {
    id = LISTING,
    state = 'published',
    price = 5000,
    metadata = {},
    deleted = false,
  } = options;
  return {
    id: { uuid: id },
    type: 'listing',
    attributes: {
      title: options.title || 'Amazing Spider-Man #300 first Venom',
      state,
      deleted,
      price: usd(price),
      publicData,
      metadata,
    },
    relationships: { author: { data: { id: { uuid: SELLER }, type: 'user' } } },
  };
};

const refused = status => Object.assign(new Error(`status ${status}`), { status });

// listing: what anyone may see. own: what only the signed-in seller may see (a draft).
const fakeSdk = ({ listing = null, own = null, others = [] } = {}) => ({
  listings: {
    show: jest.fn(async ({ id }) => {
      if (listing && listing.id.uuid === id.uuid) {
        return { data: { data: listing } };
      }
      throw refused(404);
    }),
    query: jest.fn(async () => ({ data: { data: others } })),
  },
  ownListings: {
    show: jest.fn(async ({ id }) => {
      if (own && own.id.uuid === id.uuid) {
        return { data: { data: own } };
      }
      throw refused(403);
    }),
  },
});

let asks = 0;
const ask = async (handler, query, sdk = fakeSdk()) => {
  asks += 1;
  const res = fakeRes();
  // Every ask comes from another visitor, so the per-visitor brake stays out of the way
  await handler({ query, sdk, ip: `visitor-${asks}` }, res);
  return res;
};
const askPriceCheck = (sdk, query = { listingId: LISTING }) => ask(priceCheck, query, sdk);
const askSold = (query = {}) => ask(sold, query);

const hearts = count =>
  setListingStatsForTests({
    heartsFor: ids => ids.reduce((all, id) => ({ ...all, [id]: count }), {}),
  });

let envBefore;
let logged;
let clock;
beforeEach(() => {
  clock = jest.spyOn(Date, 'now').mockReturnValue(NOW);
  envBefore = { PRICE_CHECK: process.env.PRICE_CHECK };
  KEY_VARS.forEach(name => {
    envBefore[name] = process.env[name];
  });
  process.env.PRICE_CHECK = 'true';
  clearForTests();
  priceCheckServer.clearForTests();
  askedKinds.length = 0;
  getSdk.mockReset();
  getSdk.mockImplementation(req => req.sdk);
  hearts(0);
  logged = jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  logged.mockRestore();
  clock.mockRestore();
  Object.entries(envBefore).forEach(([name, value]) => {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  });
  setIntegrationClientForTests(undefined);
  setListingStatsForTests(null);
  clearForTests();
  priceCheckServer.clearForTests();
});

const SIX_SALES = [[5200, 3], [4000, 10], [9000, 40], [4800, 100], [5000, 200], [6100, 300]];

// ================ The switch ================ //

describe('Price Check routes: the switch', () => {
  it.each([[undefined], ['false'], ['yes'], ['1'], ['on'], [''], ['truee']])(
    'answer 404 while PRICE_CHECK is %p',
    async value => {
      if (value === undefined) {
        delete process.env.PRICE_CHECK;
      } else {
        process.env.PRICE_CHECK = value;
      }
      const client = fakeSharetribe(salesOf(SIX_SALES));
      setIntegrationClientForTests(client);
      const sdk = fakeSdk({ listing: listingOf() });
      const one = await askPriceCheck(sdk);
      expect(one.statusCode).toBe(404);
      expect(one.body).toEqual({ ok: false, error: 'not-found' });
      const list = await askSold();
      expect(list.statusCode).toBe(404);
      expect(list.body).toEqual({ ok: false, error: 'not-found' });
      // Nothing was read
      expect(client.get).not.toHaveBeenCalled();
      expect(sdk.listings.show).not.toHaveBeenCalled();
      expect(getSdk).not.toHaveBeenCalled();
    }
  );

  it('answer 404 while off also for a listing ID that is not one', async () => {
    delete process.env.PRICE_CHECK;
    expect((await askPriceCheck(fakeSdk(), { listingId: 'abc' })).statusCode).toBe(404);
  });

  it.each([['true'], ['TRUE'], [' True ']])('answer while PRICE_CHECK is %p', async value => {
    process.env.PRICE_CHECK = value;
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES)));
    expect((await askPriceCheck(fakeSdk({ listing: listingOf() }))).statusCode).toBe(200);
    expect((await askSold()).statusCode).toBe(200);
  });
});

// ================ One listing's Price Check ================ //

describe('Price Check route: one listing', () => {
  it.each([['abc'], [''], [undefined], ['00000000-0000-4000-8000-0000000000a'], [`${LISTING}x`]])(
    'refuses the listing ID %p',
    async listingId => {
      const client = fakeSharetribe(salesOf(SIX_SALES));
      setIntegrationClientForTests(client);
      const sdk = fakeSdk({ listing: listingOf() });
      const res = await askPriceCheck(sdk, { listingId });
      expect(res.statusCode).toBe(400);
      expect(res.body).toEqual({ ok: false, error: 'bad-request' });
      expect(sdk.listings.show).not.toHaveBeenCalled();
      expect(client.get).not.toHaveBeenCalled();
    }
  );

  it('says it is not available without the Integration API keys', async () => {
    KEY_VARS.forEach(name => {
      delete process.env[name];
    });
    setIntegrationClientForTests(null);
    const sdk = fakeSdk({ listing: listingOf() });
    const res = await askPriceCheck(sdk);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, available: false });
    expect(sdk.listings.show).not.toHaveBeenCalled();
  });

  it('gives the full answer for a live listing with sales', async () => {
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES)));
    hearts(4);
    const history = [
      { at: '2026-10-01T09:00:00.000Z', from: 6500, to: 5500 },
      { at: '2026-11-01T09:00:00.000Z', from: 5500, to: 7000 },
      { at: '2026-11-04T09:00:00.000Z', from: 7000, to: 5000 },
    ];
    const listing = listingOf(
      { ...COMIC, retailPrice: 150, releaseYear: 1988 },
      { metadata: { [HISTORY_KEY]: history } }
    );
    const others = [
      listingOf(COMIC, { id: 'other-1', price: 5600 }),
      listingOf(COMIC, { id: 'other-2', price: 4700 }),
      listingOf(COMIC, { id: LISTING, price: 5000 }),
      listingOf(GRADED, { id: 'other-3', price: 100 }),
    ];
    const res = await askPriceCheck(fakeSdk({ listing, others }));
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      ok: true,
      available: true,
      matched: true,
      canMatch: true,
      graded: false,
      days: 365,
      compare: {
        count: 6,
        middle: 5100,
        low: 4000,
        high: 9000,
        from: dayOf(300),
        to: dayOf(3),
      },
      lastSold: [
        { soldOn: dayOf(3), amount: 5200, facts: { condition: 'very-good' } },
        { soldOn: dayOf(10), amount: 4000, facts: { condition: 'very-good' } },
        { soldOn: dayOf(40), amount: 9000, facts: { condition: 'very-good' } },
        { soldOn: dayOf(100), amount: 4800, facts: { condition: 'very-good' } },
        { soldOn: dayOf(200), amount: 5000, facts: { condition: 'very-good' } },
      ],
      suggested: { low: 4800, high: 6100, count: 6 },
      active: {
        count: 2,
        lowest: 4700,
        search: {
          pub_categoryLevel1: 'comics',
          pub_itemNumber: expect.stringContaining('300'),
        },
      },
      retail: { retailCents: 150, releaseYear: '1988' },
      // The raise on Nov 1 and the drop on Nov 4 count as one drop from the old price
      history: [
        { on: '2026-11-04', from: 5500, to: 5000 },
        { on: '2026-10-01', from: 6500, to: 5500 },
      ],
      hearts: 4,
    });
    // The page works out the label from the middle price and the price it shows
    expect(core.priceLabelOf(5000, res.body.compare.middle)).toBe('inLine');
    expect(core.priceLabelOf(4500, res.body.compare.middle)).toBe('below');
    expect(core.priceLabelOf(5700, res.body.compare.middle)).toBe('above');
  });

  it('is never kept by a browser or a proxy', async () => {
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES)));
    const res = await askPriceCheck(fakeSdk({ listing: listingOf() }));
    expect(res.headers['Cache-Control']).toBe('no-store');
  });

  it('takes the listing ID in capitals too', async () => {
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES)));
    const sdk = fakeSdk({ listing: listingOf() });
    const res = await askPriceCheck(sdk, { listingId: LISTING.toUpperCase() });
    expect(res.statusCode).toBe(200);
    expect(res.body.compare.count).toBe(6);
  });

  it('shows at most 5 last sold, the newest first', async () => {
    const eight = [1, 2, 3, 4, 5, 6, 7, 8].map(days => [5000 + days, days]);
    setIntegrationClientForTests(fakeSharetribe(salesOf(eight)));
    const res = await askPriceCheck(fakeSdk({ listing: listingOf() }));
    expect(res.body.compare.count).toBe(8);
    expect(res.body.lastSold.map(row => row.amount)).toEqual([5001, 5002, 5003, 5004, 5005]);
  });

  it('gives the numbers with 3 sales, and suggests a range only with 5', async () => {
    const worlds = [3, 4, 5].map(count => SIX_SALES.slice(0, count));
    const answers = [];
    for (const list of worlds) {
      clearForTests();
      priceCheckServer.clearForTests();
      setIntegrationClientForTests(fakeSharetribe(salesOf(list)));
      answers.push((await askPriceCheck(fakeSdk({ listing: listingOf() }))).body);
    }
    expect(answers.map(body => body.compare.count)).toEqual([3, 4, 5]);
    expect(answers[0].compare).toMatchObject({ middle: 5200, low: 4000, high: 9000 });
    expect(answers[0].suggested).toBeNull();
    expect(answers[1].suggested).toBeNull();
    expect(answers[2].suggested).toEqual({ low: 4800, high: 5200, count: 5 });
  });

  it('gives no numbers with fewer than 3 sales, but still lists the last sold', async () => {
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES.slice(0, 2))));
    const res = await askPriceCheck(fakeSdk({ listing: listingOf() }));
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({
      available: true,
      matched: true,
      compare: null,
      suggested: null,
    });
    expect(res.body.lastSold).toEqual([
      { soldOn: dayOf(3), amount: 5200, facts: { condition: 'very-good' } },
      { soldOn: dayOf(10), amount: 4000, facts: { condition: 'very-good' } },
    ]);
  });

  it('gives no numbers and an empty list for an item nobody sold yet', async () => {
    setIntegrationClientForTests(
      fakeSharetribe(salesOf(SIX_SALES, { ...COMIC, itemNumber: '301' }))
    );
    const res = await askPriceCheck(fakeSdk({ listing: listingOf() }));
    expect(res.body).toMatchObject({
      available: true,
      matched: true,
      compare: null,
      lastSold: [],
      suggested: null,
      active: null,
      retail: null,
      history: [],
      hearts: null,
    });
  });

  it('counts a sale 364 days back and not one 366 days back', async () => {
    setIntegrationClientForTests(
      fakeSharetribe(salesOf([[5000, 5], [5100, 364], [5200, 366], [5300, 500]]))
    );
    const res = await askPriceCheck(fakeSdk({ listing: listingOf() }));
    expect(res.body.compare).toBeNull();
    expect(res.body.lastSold.map(row => row.amount)).toEqual([5000, 5100]);
  });

  it('never counts a cancelled or refunded order', async () => {
    const world = salesOf(SIX_SALES.slice(0, 2));
    const kept = {
      v: 1,
      key: core.priceCheckKeyOf(listingOf()),
      title: 'A refunded copy',
      category: 'comics',
      universe: 'marvel',
      facts: { condition: 'very-good' },
      priceCents: 7777,
      soldAt: daysAgo(6),
      photo: null,
      savedAt: daysAgo(6),
    };
    world.orders.push(
      order('order-cancelled', 'sold-listing-sale-1', 8888, 5, {
        ending: ['transition/auto-complete', 'transition/cancel'],
      }),
      order('order-refunded', 'sold-listing-sale-1', 7777, 6, {
        ending: ['transition/auto-complete', 'transition/operator-refund'],
        metadata: { [SOLD_KEY]: kept },
      }),
      order('order-open', 'sold-listing-sale-1', 6666, 7, { ending: [] })
    );
    setIntegrationClientForTests(fakeSharetribe(world));
    const res = await askPriceCheck(fakeSdk({ listing: listingOf() }));
    expect(res.body.compare).toBeNull();
    expect(res.body.lastSold.map(row => row.amount)).toEqual([5200, 4000]);
    expect(JSON.stringify(res.body)).not.toMatch(/8888|7777|6666/);
  });

  it('compares a graded listing only with the same grading company and score', async () => {
    const world = together(
      salesOf([[90000, 3], [95000, 10], [99000, 20]], GRADED, 'cgc98'),
      salesOf([[70000, 4], [71000, 5], [72000, 6]], { ...GRADED, gradeScore: '9.6' }, 'cgc96'),
      salesOf([[80000, 7], [81000, 8], [82000, 9]], { ...GRADED, gradingCompany: 'cbcs' }, 'cbcs'),
      salesOf(SIX_SALES, COMIC, 'raw')
    );
    setIntegrationClientForTests(fakeSharetribe(world));
    const graded = await askPriceCheck(fakeSdk({ listing: listingOf(GRADED, { price: 94000 }) }));
    expect(graded.body.graded).toBe(true);
    expect(graded.body.compare).toMatchObject({ count: 3, middle: 95000, low: 90000, high: 99000 });
    expect(graded.body.lastSold.map(row => row.amount)).toEqual([90000, 95000, 99000]);
    expect(graded.body.lastSold[0].facts).toMatchObject({
      gradingCompany: 'cgc',
      gradeScore: '9.8',
    });

    clearForTests();
    const raw = await askPriceCheck(fakeSdk({ listing: listingOf(COMIC) }));
    expect(raw.body.graded).toBe(false);
    expect(raw.body.compare).toMatchObject({ count: 6, low: 4000, high: 9000 });
  });

  it('never shows an estimate as a sale, and never asks the estimator', async () => {
    // Three recent sales of the 9.6: the collection estimator would work out $710 for a 9.8
    // (the same score band). Price Check must not.
    setIntegrationClientForTests(
      fakeSharetribe(
        salesOf([[70000, 4], [71000, 5], [72000, 6]], { ...GRADED, gradeScore: '9.6' })
      )
    );
    const res = await askPriceCheck(fakeSdk({ listing: listingOf(GRADED) }));
    expect(res.body).toMatchObject({ matched: true, graded: true, compare: null, lastSold: [] });
    expect(res.body.suggested).toBeNull();
    expect(res.body).not.toHaveProperty('estimate');
    expect(JSON.stringify(res.body)).not.toMatch(/7[012]000/);
    expect(askedKinds.length).toBeGreaterThan(0);
    expect(askedKinds).not.toContain('estimate');
    expect([...new Set(askedKinds)].sort()).toEqual(['active', 'retail', 'sold']);
  });

  it('never asks the estimator for a listing with plenty of sales either', async () => {
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES)));
    const res = await askPriceCheck(fakeSdk({ listing: listingOf() }));
    expect(res.body.compare.count).toBe(6);
    expect(askedKinds).not.toContain('estimate');
    expect(Object.keys(res.body).sort()).toEqual([
      'active',
      'available',
      'canMatch',
      'compare',
      'days',
      'graded',
      'hearts',
      'history',
      'lastSold',
      'matched',
      'ok',
      'retail',
      'suggested',
    ]);
  });

  it('has no comparisons for a listing without a key, whatever its title', async () => {
    const title = 'Amazing Spider-Man #300 first Venom';
    const world = together(
      salesOf(SIX_SALES, COMIC, 'comic'),
      salesOf([[3000, 1], [3100, 2], [3200, 3]], HOODIE, 'hoodie')
    );
    world.included.forEach(r => {
      if (r.type === 'listing') {
        r.attributes.title = title;
      }
    });
    setIntegrationClientForTests(fakeSharetribe(world));
    hearts(5);
    const others = [
      listingOf(HOODIE, { id: 'other-1', title }),
      listingOf(COMIC, { id: 'other-2' }),
    ];
    // Each with: can a listing of its category have a key at all?
    const cases = [
      [HOODIE, false],
      [{ categoryLevel1: 'cosplay-props', itemNumber: '300', condition: 'good' }, false],
      [{ ...COMIC, categoryLevel1: 'bundles-lots' }, false],
      [{ categoryLevel1: 'comics', condition: 'good' }, true],
      [{ ...COMIC, itemNumber: '' }, true],
      [{ ...COMIC, gradingCompany: 'other', gradeScore: '9.8' }, true],
      [{ ...COMIC, certNumber: '4363925-001' }, true],
    ];
    for (const [publicData, canMatch] of cases) {
      clearForTests();
      const sdk = fakeSdk({
        listing: listingOf({ ...publicData, retailPrice: 6000 }, { title }),
        others,
      });
      const res = await askPriceCheck(sdk);
      expect(res.statusCode).toBe(200);
      expect(res.body).toMatchObject({
        available: true,
        matched: false,
        canMatch,
        compare: null,
        lastSold: [],
        suggested: null,
        active: null,
      });
      // What does not need a key still shows
      expect(res.body.retail).toEqual({ retailCents: 6000, releaseYear: null });
      expect(res.body.hearts).toBe(5);
      expect(sdk.listings.query).not.toHaveBeenCalled();
    }
  });

  it('shows hearts only from 3', async () => {
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES)));
    const answers = [];
    for (const count of [0, 2, 3, 12]) {
      clearForTests();
      hearts(count);
      answers.push((await askPriceCheck(fakeSdk({ listing: listingOf() }))).body.hearts);
    }
    expect(answers).toEqual([null, null, 3, 12]);
  });

  it('shows no hearts before they were counted, or when counting fails', async () => {
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES)));
    setListingStatsForTests({ heartsFor: () => null });
    const notYet = await askPriceCheck(fakeSdk({ listing: listingOf() }));
    expect(notYet.statusCode).toBe(200);
    expect(notYet.body.hearts).toBeNull();
    clearForTests();
    setListingStatsForTests({
      heartsFor: () => {
        throw new Error('broken');
      },
    });
    const broken = await askPriceCheck(fakeSdk({ listing: listingOf() }));
    expect(broken.statusCode).toBe(200);
    expect(broken.body.hearts).toBeNull();
    expect(broken.body.compare.count).toBe(6);
  });

  it("shows nothing for a raise and a drop back within 7 days in the listing's history", async () => {
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES)));
    const history = [
      { at: '2026-11-01T09:00:00.000Z', from: 5000, to: 7000 },
      { at: '2026-11-05T09:00:00.000Z', from: 7000, to: 5000 },
    ];
    const listing = listingOf(COMIC, { metadata: { [HISTORY_KEY]: history } });
    const res = await askPriceCheck(fakeSdk({ listing }));
    expect(res.body.history).toEqual([]);
  });

  it('sends no order, no sold listing and no person', async () => {
    const world = salesOf(SIX_SALES);
    world.orders[0].attributes.metadata = {
      [SOLD_KEY]: {
        v: 1,
        key: core.priceCheckKeyOf(listingOf()),
        title: 'Kept record title',
        category: 'comics',
        universe: 'marvel',
        facts: { condition: 'very-good', buyer: 'Jane Buyer' },
        priceCents: 5200,
        soldAt: daysAgo(3),
        photo: { id: 'image-kept', url: 'https://cdn.example.test/kept/card.jpg' },
        savedAt: daysAgo(3),
        buyerId: BUYER,
        sellerName: 'Sam Seller',
      },
    };
    setIntegrationClientForTests(fakeSharetribe(world));
    hearts(7);
    const others = [listingOf(COMIC, { id: 'other-listing-1', price: 4700 })];
    const res = await askPriceCheck(fakeSdk({ listing: listingOf(), others }));
    expect(res.body.compare.count).toBe(6);
    expect(res.body.active.count).toBe(1);
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(
      /order-|sold-listing-|other-listing-|image-of-|image-kept|txId|valueKey/
    );
    expect(text).not.toMatch(/Sold copy|Kept record title|cdn\.example/);
    SECRETS.forEach(secret => expect(text).not.toContain(secret));
    // The made-up world does hold them
    const source = JSON.stringify(world);
    ['order-sale-1', 'sold-listing-sale-1', BUYER, SELLER, 'Jane Buyer'].forEach(secret => {
      expect(source).toContain(secret);
    });
  });

  it('answers about a closed listing too', async () => {
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES)));
    const res = await askPriceCheck(fakeSdk({ listing: listingOf(COMIC, { state: 'closed' }) }));
    expect(res.statusCode).toBe(200);
    expect(res.body.compare.count).toBe(6);
  });

  it('answers 404 for a listing that does not exist or was deleted', async () => {
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES)));
    const none = await askPriceCheck(fakeSdk());
    expect(none.statusCode).toBe(404);
    expect(none.body).toEqual({ ok: false, error: 'not-found' });
    const deleted = await askPriceCheck(fakeSdk({ listing: listingOf(COMIC, { deleted: true }) }));
    expect(deleted.statusCode).toBe(404);
  });

  it('answers an error, not a made-up answer, when Sharetribe fails', async () => {
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES)));
    const sdk = fakeSdk({ listing: listingOf() });
    sdk.listings.show.mockImplementation(async () => {
      throw refused(500);
    });
    const res = await askPriceCheck(sdk);
    expect(res.statusCode).toBeGreaterThanOrEqual(500);
    expect(res.body).toEqual({ ok: false, error: 'failed' });
  });

  it('never says "not enough sales" when the orders can not be read: nothing shows', async () => {
    const client = fakeSharetribe();
    client.get.mockImplementation(async () => {
      throw refused(503);
    });
    setIntegrationClientForTests(client);
    const others = [listingOf(COMIC, { id: 'other-1', price: 4700 })];
    const sdk = fakeSdk({ listing: listingOf(), others });
    const res = await askPriceCheck(sdk);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, available: false });
    // Not kept: once the orders can be read again, the next view gets the real answer
    client.get.mockImplementation(fakeSharetribe(salesOf(SIX_SALES)).get);
    require('../api-util/capeswapPriceCheck').forgetSoldEntries();
    const again = await askPriceCheck(sdk);
    expect(again.body.available).toBe(true);
    expect(again.body.compare.count).toBe(6);
  });

  it('says graded for a graded listing that has no key', async () => {
    setIntegrationClientForTests(fakeSharetribe());
    const graded = listingOf({ ...COMIC, gradingCompany: 'other', gradeScore: '9.0' });
    const res = await askPriceCheck(fakeSdk({ listing: graded }));
    expect(res.body).toMatchObject({ available: true, matched: false, graded: true });
    expect(res.body.compare).toBeNull();
  });

  it('reads the orders and the listing once for many views', async () => {
    const client = fakeSharetribe(salesOf(SIX_SALES));
    setIntegrationClientForTests(client);
    const sdk = fakeSdk({ listing: listingOf() });
    const first = await askPriceCheck(sdk);
    const second = await askPriceCheck(sdk);
    const third = await askPriceCheck(fakeSdk());
    expect(second.body).toEqual(first.body);
    expect(third.body).toEqual(first.body);
    expect(sdk.listings.show).toHaveBeenCalledTimes(1);
    expect(client.get.mock.calls.filter(([path]) => path === 'transactions/query')).toHaveLength(1);
  });

  it('reads the listing again once its answer was kept long enough', async () => {
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES)));
    const sdk = fakeSdk({ listing: listingOf(COMIC, { price: 5000 }) });
    await askPriceCheck(sdk);
    clock.mockReturnValue(NOW + (settings.priceCheck.listingCacheMinutes - 1) * 60 * 1000);
    await askPriceCheck(sdk);
    expect(sdk.listings.show).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(NOW + (settings.priceCheck.listingCacheMinutes + 1) * 60 * 1000);
    await askPriceCheck(sdk);
    expect(sdk.listings.show).toHaveBeenCalledTimes(2);
  });
});

// ================ A draft: "Price it right" on the sell form ================ //

describe('Price Check route: a draft', () => {
  const draft = () => listingOf(COMIC, { state: 'draft' });
  const sellerSdk = () => fakeSdk({ own: draft() });
  const visitorSdk = () => fakeSdk();

  beforeEach(() => {
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES)));
  });

  it('is answered for its seller, with the suggested range', async () => {
    const sdk = sellerSdk();
    const res = await askPriceCheck(sdk);
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({
      available: true,
      matched: true,
      compare: { count: 6, middle: 5100 },
      suggested: { low: 4800, high: 6100, count: 6 },
    });
    expect(sdk.ownListings.show).toHaveBeenCalledTimes(1);
  });

  it('is not answered for anyone else', async () => {
    const res = await askPriceCheck(visitorSdk());
    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ ok: false, error: 'not-found' });
  });

  it('is not answered for a visitor who is not signed in', async () => {
    const sdk = fakeSdk();
    sdk.ownListings.show.mockImplementation(async () => {
      throw refused(401);
    });
    expect((await askPriceCheck(sdk)).statusCode).toBe(404);
  });

  it('is never kept for others: after the seller asked, a visitor still gets 404', async () => {
    expect((await askPriceCheck(sellerSdk())).statusCode).toBe(200);
    const visitor = visitorSdk();
    const res = await askPriceCheck(visitor);
    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ ok: false, error: 'not-found' });
    // The visitor's own right to see it was checked
    expect(visitor.listings.show).toHaveBeenCalledTimes(1);
    expect(visitor.ownListings.show).toHaveBeenCalledTimes(1);
  });

  it('is checked again every time the seller asks', async () => {
    const sdk = sellerSdk();
    await askPriceCheck(sdk);
    await askPriceCheck(sdk);
    expect(sdk.ownListings.show).toHaveBeenCalledTimes(2);
  });

  it('is not kept for others while it waits for approval either', async () => {
    const waiting = fakeSdk({ own: listingOf(COMIC, { state: 'pendingApproval' }) });
    expect((await askPriceCheck(waiting)).statusCode).toBe(200);
    expect((await askPriceCheck(visitorSdk())).statusCode).toBe(404);
  });

  it('suggests nothing with 4 sales', async () => {
    setIntegrationClientForTests(fakeSharetribe(salesOf(SIX_SALES.slice(0, 4))));
    const res = await askPriceCheck(sellerSdk());
    expect(res.body.compare.count).toBe(4);
    expect(res.body.suggested).toBeNull();
  });
});

// ================ Sold items on search ================ //

describe('Price Check route: sold items', () => {
  const world = () =>
    together(
      // An order is paid 16 days before it completes. The "Sold" list counts its 12 months
      // from the day it was paid for: 348 days back is paid 364 days back, 350 is 366.
      salesOf([[5200, 3], [4000, 10], [5100, 348], [9900, 350]], COMIC, 'comic'),
      salesOf([[3500, 5]], HOODIE, 'hoodie'),
      salesOf(
        [[64900, 7]],
        {
          categoryLevel1: 'lego-sets',
          itemNumber: '75192',
          universe: 'star-wars',
          condition: 'new-sealed',
        },
        'lego'
      )
    );

  it('says it is not available without the Integration API keys', async () => {
    KEY_VARS.forEach(name => {
      delete process.env[name];
    });
    setIntegrationClientForTests(null);
    const res = await askSold();
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ ok: true, available: false });
    expect(res.body.items || []).toEqual([]);
  });

  it('lists what sold in the last 12 months, newest first, by the day it was paid for', async () => {
    setIntegrationClientForTests(fakeSharetribe(world()));
    const res = await askSold();
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({
      ok: true,
      available: true,
      days: 365,
      page: 1,
      pages: 1,
      total: 5,
    });
    expect(res.body.items.map(item => item.amount)).toEqual([5200, 3500, 64900, 4000, 5100]);
    expect(res.body.items[0]).toEqual({
      title: 'Sold copy sold-listing-comic-1',
      category: 'comics',
      universe: 'marvel',
      facts: { condition: 'very-good' },
      amount: 5200,
      // Completed 3 days ago, paid for 16 days before that
      soldOn: dayOf(3 + 16),
      photoUrl: 'https://cdn.example.test/sold-listing-comic-1/card.jpg',
    });
  });

  it('lists items without a key too', async () => {
    setIntegrationClientForTests(fakeSharetribe(world()));
    const res = await askSold({ category: 'apparel' });
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({ category: 'apparel', universe: 'dc', amount: 3500 });
  });

  it('never lists a cancelled or refunded order', async () => {
    const all = world();
    all.orders.push(
      order('order-cancelled', 'sold-listing-comic-1', 8888, 2, {
        ending: ['transition/auto-complete', 'transition/cancel'],
      }),
      order('order-expired', 'sold-listing-comic-1', 7777, 2, {
        ending: ['transition/expire-payment'],
      }),
      // Paid, then cancelled before it completed
      order('order-paid-cancelled', 'sold-listing-comic-1', 6666, 2, {
        ending: ['transition/cancel'],
      })
    );
    setIntegrationClientForTests(fakeSharetribe(all));
    const res = await askSold();
    expect(res.body.total).toBe(5);
    expect(JSON.stringify(res.body)).not.toMatch(/8888|7777|6666/);
  });

  // Pre-launch fix 2: sold from the moment the buyer paid
  it('lists an order that is paid and not completed yet, with its price and paid day', async () => {
    const all = world();
    all.orders.push(order('order-open', 'sold-listing-comic-1', 6666, -15, { ending: [] }));
    setIntegrationClientForTests(fakeSharetribe(all));
    const res = await askSold();
    expect(res.body.total).toBe(6);
    // Paid one day ago: the newest of them all
    expect(res.body.items[0]).toEqual({
      title: 'Sold copy sold-listing-comic-1',
      category: 'comics',
      universe: 'marvel',
      facts: { condition: 'very-good' },
      amount: 6666,
      soldOn: dayOf(1),
      photoUrl: 'https://cdn.example.test/sold-listing-comic-1/card.jpg',
    });
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/order-|image-of-|txId|valueKey|paidOnly|paidAt|"key"|"id"/);
    SECRETS.forEach(secret => expect(text).not.toContain(secret));
  });

  it('keeps Price Check on completed orders only: a paid order is never counted', async () => {
    // Two completed sales of the comic and one order that is only paid for: no label yet
    const all = salesOf([[5200, 3], [4000, 10]], COMIC, 'comic');
    all.orders.push(order('order-open', 'sold-listing-comic-1', 4600, -15, { ending: [] }));
    setIntegrationClientForTests(fakeSharetribe(all));
    const res = await askPriceCheck(fakeSdk({ listing: listingOf(COMIC) }));
    expect(res.statusCode).toBe(200);
    expect(res.body.compare).toBeNull();
    expect(res.body.lastSold.map(sale => sale.amount)).toEqual([5200, 4000]);
    expect(res.body.suggested).toBeNull();
    // The same order shows under "Sold"
    expect((await askSold()).body.items.map(item => item.amount)).toEqual([4600, 5200, 4000]);
  });

  it('gives a few items when asked for a few, and counts them all', async () => {
    setIntegrationClientForTests(fakeSharetribe(world()));
    const few = (await askSold({ limit: '3' })).body;
    expect(few.items.map(item => item.amount)).toEqual([5200, 3500, 64900]);
    expect(few.total).toBe(5);
    expect((await askSold({ limit: '1', keywords: 'hoodie' })).body.items).toHaveLength(1);
    // Anything that is not a small number is the full page
    for (const limit of ['0', '-1', 'abc', '9999', ['2'], { $gt: 0 }]) {
      const body = (await askSold({ limit })).body;
      expect(body.items).toHaveLength(5);
    }
  });

  // Round 2, fix 3: the home shelf's live listings are never also SOLD tiles
  it('leaves out the listings the home shelf shows for sale, and shows each listing once', async () => {
    const LIVE = '6b24ec1e-cb92-49ec-abae-48020d0d8592';
    const SOLD_OUT = '6b1f0000-0000-4000-8000-000000000001';
    setIntegrationClientForTests(
      fakeSharetribe({
        orders: [
          order('order-live', LIVE, 3600, 1),
          order('order-sold-out-1', SOLD_OUT, 2600, 2),
          order('order-sold-out-2', SOLD_OUT, 2500, 4),
        ],
        included: [
          soldListing(LIVE, COMIC, 'TEST comic A'),
          soldListing(SOLD_OUT, COMIC, 'TEST figure'),
          image(LIVE),
          image(SOLD_OUT),
        ],
      })
    );
    expect((await askSold({})).body.items.map(i => i.amount)).toEqual([3600, 2600, 2500]);
    const shelf = (await askSold({
      limit: '3',
      skipListings: `${LIVE.toUpperCase()},not-an-id`,
      onePerListing: '1',
    })).body;
    expect(shelf.items.map(i => i.amount)).toEqual([2600]);
    expect(shelf.total).toBe(1);
    // The listing IDs only come in: none goes out
    expect(Object.keys(shelf.items[0]).sort()).toEqual([
      'amount',
      'category',
      'facts',
      'photoUrl',
      'soldOn',
      'title',
      'universe',
    ]);
    // Not text: nothing is left out
    const odd = (await askSold({ skipListings: [LIVE], onePerListing: { $ne: 0 } })).body;
    expect(odd.items).toHaveLength(3);
  });

  it('filters on the category, the universe, the condition and the words', async () => {
    setIntegrationClientForTests(fakeSharetribe(world()));
    const amounts = async query => (await askSold(query)).body.items.map(item => item.amount);
    expect(await amounts({ category: 'comics' })).toEqual([5200, 4000, 5100]);
    expect(await amounts({ category: 'apparel,lego-sets' })).toEqual([3500, 64900]);
    expect(await amounts({ universe: 'star-wars' })).toEqual([64900]);
    expect(await amounts({ universe: 'dc,star-wars' })).toEqual([3500, 64900]);
    expect(await amounts({ condition: 'good' })).toEqual([3500]);
    expect(await amounts({ category: 'comics', universe: 'dc' })).toEqual([]);
    expect(await amounts({ keywords: 'sold comic-1' })).toEqual([5200]);
    expect(await amounts({ keywords: 'COPY hoodie' })).toEqual([3500]);
    expect(await amounts({ keywords: 'hoodie lego' })).toEqual([]);
    expect(await amounts({ keywords: 'copy', category: 'lego-sets' })).toEqual([64900]);
  });

  it('pages, and keeps the page inside what there is', async () => {
    const perPage = settings.priceCheck.soldPerPage;
    const many = Array.from({ length: perPage + 6 }, (_, i) => [5000 + i, i + 1]);
    setIntegrationClientForTests(fakeSharetribe(salesOf(many)));
    const first = (await askSold({ page: '1' })).body;
    expect(first).toMatchObject({ page: 1, pages: 2, total: perPage + 6 });
    expect(first.items).toHaveLength(perPage);
    expect(first.items[0].amount).toBe(5000);
    const second = (await askSold({ page: '2' })).body;
    expect(second).toMatchObject({ page: 2, pages: 2, total: perPage + 6 });
    expect(second.items.map(item => item.amount)).toEqual(
      many.slice(perPage).map(([cents]) => cents)
    );
    expect((await askSold({ page: '99' })).body.page).toBe(2);
    expect((await askSold({ page: '0' })).body.page).toBe(1);
    expect((await askSold({ page: 'abc' })).body.page).toBe(1);
    expect((await askSold()).body.page).toBe(1);
  });

  it('ignores filters that are not text', async () => {
    setIntegrationClientForTests(fakeSharetribe(world()));
    const res = await askSold({ category: ['comics', 'apparel'], keywords: { $gt: '' }, page: 2 });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ page: 1, total: 5 });
  });

  it('sends no order, no listing and no person', async () => {
    const all = world();
    setIntegrationClientForTests(fakeSharetribe(all));
    const res = await askSold();
    res.body.items.forEach(item => {
      expect(Object.keys(item).sort()).toEqual([
        'amount',
        'category',
        'facts',
        'photoUrl',
        'soldOn',
        'title',
        'universe',
      ]);
    });
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/order-|image-of-|txId|valueKey|"key"|"id"/);
    SECRETS.forEach(secret => expect(text).not.toContain(secret));
    expect(res.headers['Cache-Control']).toBe('no-store');
  });

  it('reads the orders once for many searches', async () => {
    const client = fakeSharetribe(world());
    setIntegrationClientForTests(client);
    await askSold();
    await askSold({ category: 'comics' });
    await askSold({ page: '2' });
    expect(client.get.mock.calls.filter(([path]) => path === 'transactions/query')).toHaveLength(1);
  });

  it('answers an error when the orders can not be read', async () => {
    const client = fakeSharetribe();
    client.get.mockImplementation(async () => {
      throw refused(503);
    });
    setIntegrationClientForTests(client);
    const res = await askSold();
    expect(res.statusCode).toBeGreaterThanOrEqual(500);
    expect(res.body).toEqual({ ok: false, error: 'failed' });
  });
});
