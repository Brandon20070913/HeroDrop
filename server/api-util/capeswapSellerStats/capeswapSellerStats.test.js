const fs = require('fs');
const path = require('path');

const settings = require('./settings');
const { createIntegrationClient, toQueryString } = require('./integrationClient');
const { recountSeller } = require('./recountSeller');
const { createEventPoller, mattersForStats } = require('./eventPoller');
const { transactionLineItems } = require('../lineItems');
const trust = require('../../../src/config/configCapeSwapTrust');

// Runs a test with the trust switch "sellerBadges" set, then puts it back
const withBadges = (on, fn) => async () => {
  const before = trust.switches.sellerBadges;
  trust.switches.sellerBadges = on;
  try {
    await fn();
  } finally {
    trust.switches.sellerBadges = before;
  }
};

// This file tests the seller numbers. Buyer badges (6-2) and ranks (6-3) have their own tests
// (buyerBadges.test.js, ranks.test.js), so they are switched off here.
let buyerBadgesBefore;
let ranksBefore;
beforeAll(() => {
  buyerBadgesBefore = trust.switches.buyerBadges;
  ranksBefore = trust.switches.ranks;
  trust.switches.buyerBadges = false;
  trust.switches.ranks = false;
});
afterAll(() => {
  trust.switches.buyerBadges = buyerBadgesBefore;
  trust.switches.ranks = ranksBefore;
});

const SELLER = '11111111-1111-4111-8111-111111111111';
const BUYER = '22222222-2222-4222-8222-222222222222';

// ================ Stand-ins for Sharetribe ================ //

const day = n => new Date(Date.UTC(2026, 10, 1 + n)).toISOString();

// An order with its steps. kind: 'completed', 'reviewed', 'refunded', 'cancelled',
// 'disputed-refunded', 'shipped' (not finished yet), 'expired'
// Each order has its own buyer, a $50 item and its own address, unless told otherwise
const order = (
  n,
  kind,
  { shipAfterDays = 2, rating, buyer = `buyer-${n}`, itemCents = 5000, address } = {}
) => {
  const paid = [
    { transition: 'transition/request-payment', createdAt: day(n) },
    { transition: 'transition/confirm-payment', createdAt: day(n) },
  ];
  const shipped = [
    ...paid,
    {
      transition: 'transition/mark-delivered',
      createdAt: new Date(Date.parse(day(n)) + shipAfterDays * 86400000).toISOString(),
    },
  ];
  const steps = {
    completed: [
      ...shipped,
      { transition: 'transition/mark-received', createdAt: day(n + 5) },
      { transition: 'transition/auto-complete', createdAt: day(n + 5) },
    ],
    reviewed: [
      ...shipped,
      { transition: 'transition/mark-received', createdAt: day(n + 5) },
      { transition: 'transition/auto-complete', createdAt: day(n + 5) },
      { transition: 'transition/review-1-by-customer', createdAt: day(n + 6) },
      { transition: 'transition/expire-provider-review-period', createdAt: day(n + 12) },
    ],
    refunded: [...paid, { transition: 'transition/cancel', createdAt: day(n + 1) }],
    cancelled: [...paid, { transition: 'transition/auto-cancel', createdAt: day(n + 14) }],
    'disputed-refunded': [
      ...shipped,
      { transition: 'transition/dispute', createdAt: day(n + 4) },
      { transition: 'transition/cancel-from-disputed', createdAt: day(n + 9) },
    ],
    shipped,
    expired: [
      { transition: 'transition/request-payment', createdAt: day(n) },
      { transition: 'transition/expire-payment', createdAt: day(n) },
    ],
  }[kind];
  const id = `tx-${n}`;
  const reviewId = `review-${n}`;
  return {
    tx: {
      id,
      type: 'transaction',
      attributes: {
        processName: 'default-purchase',
        lastTransition: steps[steps.length - 1].transition,
        transitions: steps,
        lineItems: [
          {
            code: 'line-item/item',
            lineTotal: { amount: itemCents, currency: 'USD' },
            includeFor: ['customer', 'provider'],
          },
        ],
        protectedData: {
          shippingDetails: { address: address || { line1: `${n} Main St`, postalCode: '10001' } },
        },
      },
      relationships: {
        customer: { data: { id: buyer, type: 'user' } },
        ...(rating ? { reviews: { data: [{ id: reviewId, type: 'review' }] } } : {}),
      },
    },
    review: rating
      ? {
          id: reviewId,
          type: 'review',
          attributes: { type: 'ofProvider', state: 'public', rating, content: 'Good' },
        }
      : null,
  };
};

const fakeSharetribe = ({
  orders = [],
  ownPurchases = [],
  metadata = {},
  user = {},
  events = [],
} = {}) => {
  const calls = [];
  const client = {
    get: jest.fn(async (p, query) => {
      calls.push(['GET', p, query]);
      if (p === 'users/show') {
        return {
          data: {
            id: query.id,
            type: 'user',
            attributes: { banned: false, deleted: false, ...user, profile: { metadata } },
          },
        };
      }
      if (p === 'transactions/query' && query.customerId) {
        return { data: ownPurchases, meta: { totalPages: 1, page: 1 } };
      }
      if (p === 'transactions/query') {
        const pageSize = query.perPage;
        const start = (query.page - 1) * pageSize;
        const slice = orders.slice(start, start + pageSize);
        return {
          data: slice.map(o => o.tx),
          included: slice.map(o => o.review).filter(Boolean),
          meta: { totalPages: Math.max(1, Math.ceil(orders.length / pageSize)), page: query.page },
        };
      }
      if (p === 'events/query') {
        const after = query.startAfterSequenceId ?? -1;
        return { data: events.filter(e => e.attributes.sequenceId > after) };
      }
      if (p === 'transactions/show') {
        return {
          data: { id: query.id, relationships: { provider: { data: { id: SELLER } } } },
        };
      }
      throw new Error(`unexpected ${p}`);
    }),
    post: jest.fn(async (p, body) => {
      calls.push(['POST', p, body]);
      return { data: {} };
    }),
  };
  return { client, calls };
};

const many = (count, kind, from = 0, opts) =>
  Array.from({ length: count }, (_, i) => order(from + i, kind, opts));

const NOW = () => new Date('2026-12-06T12:00:00.000Z');

// ================ The badge rule ================ //

describe('Trusted Seller badge: counted on the server', () => {
  it('9 successful sales: no badge', async () => {
    const { client } = fakeSharetribe({ orders: many(9, 'completed') });
    const result = await recountSeller(client, SELLER, { now: NOW });
    expect(result.stats.successfulSales).toBe(9);
    expect(result.stats.sellerStatus).toBe('new-seller');
  });

  it('10 successful sales: badge', async () => {
    const { client, calls } = fakeSharetribe({ orders: many(10, 'completed') });
    const result = await recountSeller(client, SELLER, { now: NOW });
    expect(result.stats.successfulSales).toBe(10);
    expect(result.stats.sellerStatus).toBe('trusted-seller');
    const write = calls.find(c => c[0] === 'POST');
    expect(write[1]).toBe('users/update_profile');
    expect(write[2]).toEqual({
      id: SELLER,
      metadata: expect.objectContaining({
        sellerStatus: 'trusted-seller',
        successfulSales: 10,
        statsUpdatedAt: '2026-12-06T12:00:00.000Z',
      }),
    });
  });

  it('refunded, cancelled, disputed-and-refunded, unpaid and unfinished orders do not count', async () => {
    const orders = [
      ...many(9, 'completed'),
      ...many(3, 'refunded', 20),
      ...many(2, 'cancelled', 30),
      ...many(2, 'disputed-refunded', 40),
      ...many(2, 'expired', 50),
      ...many(2, 'shipped', 60),
    ];
    const { client } = fakeSharetribe({ orders });
    const result = await recountSeller(client, SELLER, { now: NOW });
    expect(result.stats.successfulSales).toBe(9);
    expect(result.stats.sellerStatus).toBe('new-seller');
  });

  it('orders after their reviews still count as successful sales', async () => {
    const { client } = fakeSharetribe({
      orders: [...many(5, 'completed'), ...many(5, 'reviewed', 10)],
    });
    const result = await recountSeller(client, SELLER, { now: NOW });
    expect(result.stats.successfulSales).toBe(10);
    expect(result.stats.sellerStatus).toBe('trusted-seller');
  });

  it('42 sales over several pages are all counted', async () => {
    const { client, calls } = fakeSharetribe({ orders: many(142, 'completed') });
    const result = await recountSeller(client, SELLER, { now: NOW });
    expect(result.stats.successfulSales).toBe(142);
    expect(
      calls.filter(c => c[1] === 'transactions/query' && c[2].providerId === SELLER)
    ).toHaveLength(2);
  });

  it('counts the orders the user sold, and reads their own purchases only for addresses', async () => {
    const { client, calls } = fakeSharetribe({ orders: many(1, 'completed') });
    await recountSeller(client, SELLER, { now: NOW });
    const queries = calls.filter(c => c[1] === 'transactions/query').map(c => c[2]);
    expect(queries[0]).toEqual(expect.objectContaining({ providerId: SELLER }));
    expect(queries[0].include).toBe('reviews,customer');
    expect(queries[1]).toEqual(expect.objectContaining({ customerId: SELLER }));
  });

  it('fix #36: each buyer counts once', async () => {
    const orders = [
      ...many(9, 'completed'),
      ...Array.from({ length: 5 }, (_, i) => order(20 + i, 'completed', { buyer: 'buyer-0' })),
    ];
    const { client } = fakeSharetribe({ orders });
    const result = await recountSeller(client, SELLER, { now: NOW });
    expect(result.stats.successfulSales).toBe(14);
    expect(result.stats.qualifyingSales).toBe(9);
    expect(result.stats.sellerStatus).toBe('new-seller');
  });

  it('fix #36: only items of $20 or more count', async () => {
    const orders = [...many(9, 'completed'), order(30, 'completed', { itemCents: 1999 })];
    const { client } = fakeSharetribe({ orders });
    const result = await recountSeller(client, SELLER, { now: NOW });
    expect(result.stats.qualifyingSales).toBe(9);
    const twenty = fakeSharetribe({
      orders: [...many(9, 'completed'), order(30, 'completed', { itemCents: 2000 })],
    });
    const counted = await recountSeller(twenty.client, SELLER, { now: NOW });
    expect(counted.stats.qualifyingSales).toBe(10);
    expect(counted.stats.sellerStatus).toBe('trusted-seller');
  });

  it("fix #36: an order sent to an address the seller used for their own order doesn't count", async () => {
    const home = { line1: '24 Oak Ave.', postalCode: '92562' };
    const orders = [
      ...many(9, 'completed'),
      order(40, 'completed', { address: { line1: '24 oak ave', postalCode: '92562-' } }),
    ];
    const ownPurchases = [
      { id: 'mine-1', attributes: { protectedData: { shippingDetails: { address: home } } } },
    ];
    const { client } = fakeSharetribe({ orders, ownPurchases });
    const result = await recountSeller(client, SELLER, { now: NOW });
    expect(result.stats.successfulSales).toBe(10);
    expect(result.stats.qualifyingSales).toBe(9);
    expect(result.stats.sellerStatus).toBe('new-seller');
  });

  it(
    'writes nothing when the numbers did not change (seller badges off)',
    withBadges(false, async () => {
      const metadata = {
        sellerStatus: 'new-seller',
        successfulSales: 2,
        qualifyingSales: 2,
        sellerRating: null,
        shipDays: { average: 2, orders: 2 },
        statsUpdatedAt: '2026-12-01T00:00:00.000Z',
      };
      const { client } = fakeSharetribe({ orders: many(2, 'completed'), metadata });
      const result = await recountSeller(client, SELLER, { now: NOW });
      expect(result.changed).toEqual([]);
      expect(client.post).not.toHaveBeenCalled();
    })
  );

  it('writes only the keys that changed and never the owner’s other metadata', async () => {
    const metadata = { premium: true, gold: true, sellerStatus: 'new-seller', successfulSales: 9 };
    const { client, calls } = fakeSharetribe({ orders: many(10, 'completed'), metadata });
    await recountSeller(client, SELLER, { now: NOW });
    const written = calls.find(c => c[0] === 'POST')[2].metadata;
    expect(written).not.toHaveProperty('premium');
    expect(written).not.toHaveProperty('gold');
    expect(written.sellerStatus).toBe('trusted-seller');
  });

  it('a seller who goes under 10 again (counted by hand before) loses the badge', async () => {
    const metadata = { sellerStatus: 'trusted-seller' };
    const { client } = fakeSharetribe({ orders: many(3, 'completed'), metadata });
    const result = await recountSeller(client, SELLER, { now: NOW });
    expect(result.stats.sellerStatus).toBe('new-seller');
  });

  it('leaves banned and deleted users alone', async () => {
    const { client } = fakeSharetribe({ orders: many(12, 'completed'), user: { banned: true } });
    const result = await recountSeller(client, SELLER, { now: NOW });
    expect(result.skipped).toBe(true);
    expect(client.post).not.toHaveBeenCalled();
  });
});

describe('Ratings and shipping time: counted on the server', () => {
  it('saves the average with one decimal and the count', async () => {
    const orders = [
      order(1, 'reviewed', { rating: 5 }),
      order(2, 'reviewed', { rating: 5 }),
      order(3, 'reviewed', { rating: 4 }),
    ];
    const { client } = fakeSharetribe({ orders });
    const result = await recountSeller(client, SELLER, { now: NOW });
    expect(result.stats.sellerRating).toEqual({ average: 4.7, count: 3 });
  });

  it('no reviews: no rating is saved (the page says "No ratings yet")', async () => {
    const { client } = fakeSharetribe({ orders: many(4, 'completed') });
    const result = await recountSeller(client, SELLER, { now: NOW });
    expect(result.stats.sellerRating).toBeNull();
  });

  it('ships in: average days from payment to marked shipped', async () => {
    const orders = [
      order(1, 'completed', { shipAfterDays: 1 }),
      order(2, 'completed', { shipAfterDays: 2 }),
      order(3, 'completed', { shipAfterDays: 3 }),
    ];
    const { client } = fakeSharetribe({ orders });
    const result = await recountSeller(client, SELLER, { now: NOW });
    expect(result.stats.shipDays).toEqual({ average: 2, orders: 3 });
  });
});

// ================ Reading events ================ //

const event = (sequenceId, lastTransition, providerId = SELLER, withRelationships = true) => ({
  id: `e-${sequenceId}`,
  type: 'event',
  attributes: {
    sequenceId,
    eventType: 'transaction/transitioned',
    resourceId: `tx-${sequenceId}`,
    resource: {
      id: `tx-${sequenceId}`,
      attributes: { lastTransition },
      relationships: withRelationships ? { provider: { data: { id: providerId } } } : undefined,
    },
  },
});

describe('Reading Sharetribe events every few minutes', () => {
  it(
    'counts again only the sellers whose orders completed, were reviewed or shipped (badges off)',
    withBadges(false, async () => {
      const events = [
        event(1, 'transition/confirm-payment', 'seller-a'),
        event(2, 'transition/auto-complete', 'seller-b'),
        event(3, 'transition/review-1-by-customer', 'seller-c'),
        event(4, 'transition/mark-delivered', 'seller-d'),
        event(5, 'transition/auto-complete', 'seller-b'),
      ];
      const { client } = fakeSharetribe({ events });
      const recount = jest.fn(async () => ({ changed: ['successfulSales'] }));
      const poller = createEventPoller({ client, recount, lookbackMs: 3600000, now: () => 0 });
      const result = await poller.pollOnce();
      expect(recount.mock.calls.map(c => c[0]).sort()).toEqual([
        'seller-b',
        'seller-c',
        'seller-d',
      ]);
      expect(result).toEqual({ sellers: 3, updated: 3, failed: 0 });
      expect(poller.state().lastSequenceId).toBe(5);
    })
  );

  it(
    'with seller badges on, a new payment, a claim and a refund count a seller again too',
    withBadges(true, async () => {
      const events = [
        event(1, 'transition/confirm-payment', 'seller-a'),
        event(2, 'transition/dispute', 'seller-b'),
        event(3, 'transition/cancel-from-disputed', 'seller-c'),
        event(4, 'transition/request-payment', 'seller-d'),
      ];
      const { client } = fakeSharetribe({ events });
      const recount = jest.fn(async () => ({ changed: [] }));
      const poller = createEventPoller({ client, recount, lookbackMs: 3600000, now: () => 0 });
      await poller.pollOnce();
      expect(recount.mock.calls.map(c => c[0]).sort()).toEqual([
        'seller-a',
        'seller-b',
        'seller-c',
      ]);
    })
  );

  it('first look starts from the look-back time, later looks after the last event seen', async () => {
    const events = [event(7, 'transition/auto-complete')];
    const { client, calls } = fakeSharetribe({ events });
    const poller = createEventPoller({
      client,
      recount: async () => ({ changed: [] }),
      lookbackMs: 60 * 60 * 1000,
      now: () => Date.parse('2026-12-06T12:00:00.000Z'),
    });
    await poller.pollOnce();
    await poller.pollOnce();
    const eventQueries = calls.filter(c => c[1] === 'events/query').map(c => c[2]);
    expect(eventQueries[0].createdAtStart).toBe('2026-12-06T11:00:00.000Z');
    expect(eventQueries[0].eventTypes).toBe('transaction/transitioned');
    expect(eventQueries[1].startAfterSequenceId).toBe(7);
  });

  it('asks for the order when an event does not say who the seller is', async () => {
    const { client } = fakeSharetribe({
      events: [event(9, 'transition/auto-complete', null, false)],
    });
    const recount = jest.fn(async () => ({ changed: [] }));
    const poller = createEventPoller({ client, recount, lookbackMs: 1000, now: () => 0 });
    await poller.pollOnce();
    expect(recount).toHaveBeenCalledWith(SELLER, { asSeller: true });
  });

  it('a failing seller does not stop the others', async () => {
    const events = [
      event(1, 'transition/auto-complete', 'a'),
      event(2, 'transition/auto-complete', 'b'),
    ];
    const { client } = fakeSharetribe({ events });
    const recount = jest.fn(async id => {
      if (id === 'a') throw new Error('boom');
      return { changed: ['x'] };
    });
    const poller = createEventPoller({ client, recount, lookbackMs: 1000, now: () => 0 });
    expect(await poller.pollOnce()).toEqual({ sellers: 2, updated: 1, failed: 1 });
  });

  it('knows which steps matter', () => {
    expect(mattersForStats('transition/auto-complete')).toBe(true);
    expect(mattersForStats('transition/expire-review-period')).toBe(true);
    expect(mattersForStats('transition/mark-delivered')).toBe(true);
    expect(mattersForStats('transition/request-payment')).toBe(false);
  });
});

// ================ The client and its keys ================ //

describe('Integration API client', () => {
  const okJson = body => ({ ok: true, status: 200, json: async () => body });

  it('gets a token once, then sends it with each call', async () => {
    const transport = jest.fn(async url =>
      url.includes('/auth/token')
        ? okJson({ access_token: 'tok', expires_in: 3600 })
        : okJson({ data: [] })
    );
    const client = createIntegrationClient({
      clientId: 'id',
      clientSecret: 'secret',
      transport,
      wait: async () => {},
    });
    await client.get('users/show', { id: SELLER });
    await client.get('users/show', { id: BUYER });
    const tokenCalls = transport.mock.calls.filter(c => c[0].includes('/auth/token'));
    expect(tokenCalls).toHaveLength(1);
    expect(tokenCalls[0][1].body).toContain('scope=integ');
    const apiCall = transport.mock.calls.find(c => c[0].includes('users/show'));
    expect(apiCall[0]).toBe(
      `https://flex-integ-api.sharetribe.com/v1/integration_api/users/show?id=${SELLER}`
    );
    expect(apiCall[1].headers.Authorization).toBe('Bearer tok');
    expect(JSON.stringify(apiCall[1])).not.toContain('secret');
  });

  it('tries again when Sharetribe says "too many"', async () => {
    let apiCalls = 0;
    const transport = jest.fn(async url => {
      if (url.includes('/auth/token')) return okJson({ access_token: 'tok', expires_in: 3600 });
      apiCalls += 1;
      return apiCalls === 1
        ? { ok: false, status: 429, json: async () => ({}) }
        : okJson({ data: 1 });
    });
    const client = createIntegrationClient({
      clientId: 'id',
      clientSecret: 'secret',
      transport,
      wait: async () => {},
    });
    expect(await client.get('users/query')).toEqual({ data: 1 });
  });

  it('never puts the secret in an error', async () => {
    const transport = async () => ({ ok: false, status: 401, json: async () => ({}) });
    const client = createIntegrationClient({
      clientId: 'id',
      clientSecret: 'very-secret-value',
      transport,
      wait: async () => {},
    });
    await expect(client.get('users/query')).rejects.toThrow(/did not accept/);
    await client.get('users/query').catch(e => expect(e.message).not.toContain('very-secret'));
  });

  it('refuses to start without keys', () => {
    expect(() => createIntegrationClient({})).toThrow(/not set/);
  });

  it('writes lists and times into the address the Sharetribe way', () => {
    expect(toQueryString({ a: ['x', 'y'], b: new Date('2026-01-01T00:00:00Z'), c: null })).toBe(
      'a=x%2Cy&b=2026-01-01T00%3A00%3A00.000Z'
    );
  });
});

describe('Settings', () => {
  it('is on only with the switch and both keys', () => {
    const keys = {
      SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
      SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'secret',
    };
    expect(settings.isEnabled({ ...keys, CAPESWAP_SELLER_STATS_ENABLED: 'true' })).toBe(true);
    expect(settings.isEnabled({ ...keys, CAPESWAP_SELLER_STATS_ENABLED: 'yes' })).toBe(false);
    expect(settings.isEnabled({ CAPESWAP_SELLER_STATS_ENABLED: 'true' })).toBe(false);
  });

  it('looks every 5 minutes unless told otherwise, and never less than once an hour', () => {
    expect(settings.pollMs({})).toBe(5 * 60 * 1000);
    expect(settings.pollMs({ CAPESWAP_SELLER_STATS_POLL_MINUTES: '2' })).toBe(2 * 60 * 1000);
    expect(settings.pollMs({ CAPESWAP_SELLER_STATS_POLL_MINUTES: '600' })).toBe(5 * 60 * 1000);
  });
});

// ================ Reviews: Sharetribe's own order process ================ //

describe('Reviews follow the order process', () => {
  const processText = fs.readFileSync(
    path.join(__dirname, '../../../ext/transaction-processes/default-purchase/process.edn'),
    'utf8'
  );
  // Each transition as { name, actor, from }
  const transitions = processText
    .split('{:name :transition/')
    .slice(1)
    .map(chunk => ({
      name: `transition/${chunk.match(/^[a-z0-9-]+/)[0]}`,
      actor: (chunk.match(/:actor :actor\.role\/([a-z]+)/) || [])[1] || null,
      from: (chunk.match(/:from :state\/([a-z-]+)/) || [])[1] || null,
      postsReview: /post-review-by/.test(chunk.split('}\n  {')[0]),
    }));
  const reviewSteps = transitions.filter(t => t.postsReview);

  it('a review can only be written after the order completed', () => {
    expect(reviewSteps.length).toBe(4);
    reviewSteps.forEach(t => {
      expect(['completed', 'reviewed-by-customer', 'reviewed-by-provider']).toContain(t.from);
    });
  });

  it('only the buyer or the seller of that order writes a review, never the operator or a stranger', () => {
    reviewSteps.forEach(t => expect(['customer', 'provider']).toContain(t.actor));
  });

  it('cancelled and refunded orders have no way to a review', () => {
    const fromCancelled = transitions.filter(
      t => t.from === 'canceled' || t.from === 'payment-expired'
    );
    expect(fromCancelled).toEqual([]);
  });

  it('there is no step that edits a review', () => {
    expect(processText).not.toMatch(/update-review|edit-review/);
  });
});

// ================ Collection items cannot be bought ================ //

describe('A collection item cannot be bought', () => {
  it('has no price and no order type, so the server cannot work out a price for an order', () => {
    const collectionItem = {
      attributes: {
        price: null,
        publicData: { listingType: 'capeswap-collection', collectionCategory: 'comics' },
      },
    };
    expect(() =>
      transactionLineItems(
        collectionItem,
        { stockReservationQuantity: 1, deliveryMethod: 'shipping' },
        {},
        {}
      )
    ).toThrow();
  });
});
