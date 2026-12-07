const { refreshOwner, fetchCollectionOwners } = require('./refreshOwner');
const { loadRecentSales, createSalesIndex } = require('./salesIndex');
const { createCollectionValues, isEnabled } = require('./index');
const { lookupLicensedValue, LICENSED_PRICE_GUIDE_ON } = require('./licensedPriceGuide');
const { createRefreshHandler } = require('../../api/capeswap-collection');

// CapeSwap collection values on the server, with a stand-in for Sharetribe's Integration API.

const OWNER = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-12-07T12:00:00.000Z'); // a Monday
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = n => new Date(NOW.getTime() - n * DAY_MS).toISOString();
const usd = amount => ({ amount, currency: 'USD' });

const IDENTITY = { brand: 'Hasbro', line: 'Marvel Legends', itemNumber: 'F0185', edition: '' };

const collectionItem = (id, { estimate, saleListingId, state = 'published', extra = {} } = {}) => ({
  id: { uuid: id },
  type: 'listing',
  attributes: {
    title: `${id} title`,
    state,
    createdAt: daysAgo(400),
    publicData: {
      listingType: 'capeswap-collection',
      collectionCategory: 'action-figures',
      collectionCondition: 'like-new',
      ...(saleListingId ? { saleListingId } : {}),
    },
    privateData: {
      ...(estimate != null ? { estimatedValue: usd(estimate) } : {}),
      itemIdentity: IDENTITY,
      ...extra,
    },
  },
  relationships: { author: { data: { id: { uuid: OWNER } } } },
});

// A sale listing of the same item, as the buyer's order includes it
const saleListing = id => ({
  id: { uuid: id },
  type: 'listing',
  attributes: {
    publicData: { listingType: 'sell-new-products', condition: 'like-new' },
    privateData: { itemIdentity: IDENTITY },
  },
});

// A finished order. kind: 'completed' or 'refunded'
const order = (
  n,
  { amount = 5000, kind = 'completed', listingId = `sale-${n}`, days = 10 } = {}
) => {
  const placed = daysAgo(days + 6);
  const paid = [
    { transition: 'transition/request-payment', createdAt: placed },
    { transition: 'transition/confirm-payment', createdAt: placed },
  ];
  const transitions =
    kind === 'completed'
      ? [
          ...paid,
          { transition: 'transition/mark-delivered', createdAt: daysAgo(days + 2) },
          { transition: 'transition/mark-received', createdAt: daysAgo(days) },
          { transition: 'transition/auto-complete', createdAt: daysAgo(days) },
        ]
      : [...paid, { transition: 'transition/cancel', createdAt: daysAgo(days + 5) }];
  return {
    tx: {
      id: { uuid: `tx-${n}` },
      type: 'transaction',
      attributes: {
        processName: 'default-purchase',
        lastTransition: transitions[transitions.length - 1].transition,
        transitions,
        lineItems: [
          { code: 'line-item/item', unitPrice: usd(amount), quantity: 1, reversal: false },
          { code: 'line-item/shipping-fee', unitPrice: usd(900), quantity: 1, reversal: false },
        ],
      },
      relationships: { listing: { data: { id: { uuid: listingId }, type: 'listing' } } },
    },
    listing: saleListing(listingId),
  };
};

const fakeSharetribe = ({ items = [], orders = [], profile = {}, user = {} } = {}) => {
  const calls = [];
  const client = {
    get: jest.fn(async (path, query) => {
      calls.push(['GET', path, query]);
      if (path === 'users/show') {
        return {
          data: {
            id: { uuid: query.id },
            type: 'user',
            attributes: {
              banned: false,
              deleted: false,
              ...user,
              profile: { publicData: {}, privateData: {}, ...profile },
            },
          },
        };
      }
      if (path === 'listings/query') {
        const states = (query.states || 'published').split(',');
        const found = items.filter(i => states.includes(i.attributes.state));
        return { data: found, meta: { totalPages: 1, page: 1 } };
      }
      if (path === 'transactions/query') {
        const found = query.listingId
          ? orders.filter(o => o.tx.relationships.listing.data.id.uuid === query.listingId)
          : orders;
        return {
          data: found.map(o => o.tx),
          included: query.include === 'listing' ? found.map(o => o.listing) : [],
          meta: { totalPages: 1, page: 1 },
        };
      }
      throw new Error(`unexpected ${path}`);
    }),
    post: jest.fn(async (path, body) => {
      calls.push(['POST', path, body]);
      return { data: {} };
    }),
  };
  const posts = path => calls.filter(c => c[0] === 'POST' && c[1] === path).map(c => c[2]);
  return { client, calls, posts };
};

const salesFrom = orders => async () => {
  const { client } = fakeSharetribe({ orders });
  return loadRecentSales(client, { now: () => NOW.getTime() });
};

// ================ CapeSwap value ================ //

describe('CapeSwap value on the server', () => {
  it('saves a suggestion from 3 completed sales and never changes the estimate', async () => {
    const orders = [
      order(1, { amount: 4000 }),
      order(2, { amount: 5000 }),
      order(3, { amount: 9000 }),
    ];
    const { client, posts } = fakeSharetribe({ items: [collectionItem('i1', { estimate: 3000 })] });

    const result = await refreshOwner(client, OWNER, {
      getSales: salesFrom(orders),
      now: () => NOW,
    });

    expect(result).toEqual({ items: 1, updated: 1, sold: 0, snapshot: true });
    const [update] = posts('listings/update');
    expect(update.privateData.capeswapValue).toEqual({
      amount: 5000,
      currency: 'USD',
      sales: 3,
      updatedAt: '2026-12-07',
    });
    // A suggestion only: the item's value, its source and the estimate are not touched
    expect(update.privateData).not.toHaveProperty('estimatedValue');
    expect(update.privateData).not.toHaveProperty('valueSource');
    expect(update.publicData).toBeUndefined();
  });

  it('needs 3 sales: 2 completed sales and a refunded one give no CapeSwap value', async () => {
    const orders = [order(1), order(2), order(3, { kind: 'refunded' })];
    const { client, posts } = fakeSharetribe({ items: [collectionItem('i1', { estimate: 3000 })] });

    await refreshOwner(client, OWNER, { getSales: salesFrom(orders), now: () => NOW });

    expect(posts('listings/update')).toHaveLength(0);
  });

  it('only counts sales from the last 90 days', async () => {
    const orders = [order(1), order(2), order(3, { days: 95 })];
    const { client, posts } = fakeSharetribe({ items: [collectionItem('i1', { estimate: 3000 })] });

    await refreshOwner(client, OWNER, { getSales: salesFrom(orders), now: () => NOW });

    expect(posts('listings/update')).toHaveLength(0);
  });

  it('uses the CapeSwap value when the owner keeps all items updated, and shows it only when values are shown', async () => {
    const orders = [order(1), order(2), order(3)];
    const { client, posts } = fakeSharetribe({
      items: [collectionItem('i1', { estimate: 3000 })],
      profile: {
        publicData: { showCollectionValues: true },
        privateData: { keepCapeswapValues: true },
      },
    });

    await refreshOwner(client, OWNER, { getSales: salesFrom(orders), now: () => NOW });

    const [update] = posts('listings/update');
    expect(update.privateData.valueSource).toBe('capeswap');
    expect(update.privateData.capeswapUsed.amount).toBe(5000);
    expect(update.privateData).not.toHaveProperty('estimatedValue');
    expect(update.publicData).toEqual({
      shownValue: usd(5000),
      shownValueSource: 'capeswap',
    });
  });

  it('asks the licensed price guide, which does nothing yet', async () => {
    expect(LICENSED_PRICE_GUIDE_ON).toBe(false);
    await expect(lookupLicensedValue(collectionItem('i1'))).resolves.toBeNull();
  });
});

// ================ Sold and removed items ================ //

describe('items that leave the collection', () => {
  it('an item sold through Sell this leaves the collection once the order completes', async () => {
    const orders = [order(1, { listingId: 'sale-of-i1' })];
    const { client, posts } = fakeSharetribe({
      items: [
        collectionItem('i1', { estimate: 3000, saleListingId: 'sale-of-i1' }),
        collectionItem('i2', { estimate: 2000 }),
      ],
      orders,
    });

    const result = await refreshOwner(client, OWNER, { getSales: async () => [], now: () => NOW });

    expect(result.sold).toBe(1);
    expect(result.items).toBe(1);
    const [update] = posts('listings/update');
    expect(update.id).toBe('i1');
    expect(update.publicData).toEqual({
      collectionState: 'sold',
      shownValue: null,
      shownValueSource: null,
    });
    expect(update.privateData).toEqual({ soldAt: '2026-12-07' });
    expect(posts('listings/close')).toEqual([{ id: 'i1' }]);
    // The total of the snapshot counts only the item still in the collection
    const [profileUpdate] = posts('users/update_profile');
    const week = profileUpdate.privateData.collectionHistory.slice(-1)[0];
    expect(week.v).toBe(2000);
  });

  it('an item whose sale was refunded stays in the collection', async () => {
    const orders = [order(1, { listingId: 'sale-of-i1', kind: 'refunded' })];
    const { client, posts } = fakeSharetribe({
      items: [collectionItem('i1', { estimate: 3000, saleListingId: 'sale-of-i1' })],
      orders,
    });

    const result = await refreshOwner(client, OWNER, { getSales: async () => [], now: () => NOW });

    expect(result.sold).toBe(0);
    expect(posts('listings/close')).toHaveLength(0);
  });

  it('removed items add nothing to the total', async () => {
    const { client, posts } = fakeSharetribe({
      items: [
        collectionItem('i1', { estimate: 3000 }),
        collectionItem('i2', {
          estimate: 9000,
          state: 'closed',
          extra: { removedAt: '2026-12-01' },
        }),
      ],
    });

    await refreshOwner(client, OWNER, { getSales: async () => [], now: () => NOW });

    const [profileUpdate] = posts('users/update_profile');
    expect(profileUpdate.privateData.collectionHistory.slice(-1)[0].v).toBe(3000);
  });
});

// ================ Weekly snapshots ================ //

describe('weekly snapshots on the server', () => {
  it('saves this week in the owner’s private data only, with missed weeks carried forward', async () => {
    const { client, posts } = fakeSharetribe({
      items: [collectionItem('i1', { estimate: 3000 })],
      profile: {
        privateData: { collectionHistory: [{ d: '2026-11-16', v: 2500, c: 0, at: '2026-11-17' }] },
      },
    });

    await refreshOwner(client, OWNER, { getSales: async () => [], now: () => NOW });

    const [profileUpdate] = posts('users/update_profile');
    expect(profileUpdate.publicData).toBeUndefined();
    expect(profileUpdate.privateData.collectionHistory).toEqual([
      { d: '2026-11-16', v: 2500, c: 0, at: '2026-11-17' },
      { d: '2026-11-23', v: 2500, c: 0, f: 1 },
      { d: '2026-11-30', v: 2500, c: 0, f: 1 },
      { d: '2026-12-07', v: 3000, c: 0, at: '2026-12-07' },
    ]);
  });

  it('writes nothing when this week’s snapshot is already saved', async () => {
    const { client, posts } = fakeSharetribe({
      items: [collectionItem('i1', { estimate: 3000 })],
      profile: {
        privateData: { collectionHistory: [{ d: '2026-12-07', v: 3000, c: 0, at: '2026-12-07' }] },
      },
    });

    const result = await refreshOwner(client, OWNER, { getSales: async () => [], now: () => NOW });

    expect(result.snapshot).toBe(false);
    expect(posts('users/update_profile')).toHaveLength(0);
  });

  it('skips banned and deleted users', async () => {
    const { client, calls } = fakeSharetribe({
      items: [collectionItem('i1', { estimate: 3000 })],
      user: { banned: true },
    });

    const result = await refreshOwner(client, OWNER, { getSales: async () => [], now: () => NOW });

    expect(result.skipped).toBe(true);
    expect(calls.filter(c => c[0] === 'POST')).toHaveLength(0);
  });

  it('finds the owners who have a collection', async () => {
    const { client } = fakeSharetribe({
      items: [collectionItem('i1'), collectionItem('i2')],
    });
    await expect(fetchCollectionOwners(client)).resolves.toEqual([OWNER]);
    expect(client.get).toHaveBeenCalledWith(
      'listings/query',
      expect.objectContaining({ pub_listingType: 'capeswap-collection', states: 'published' })
    );
  });
});

// ================ The sales list ================ //

describe('the list of CapeSwap sales', () => {
  it('keeps completed sales only, with the item price (no shipping)', async () => {
    const { client } = fakeSharetribe({
      orders: [order(1, { amount: 4200 }), order(2, { kind: 'refunded' })],
    });

    const sales = await loadRecentSales(client, { now: () => NOW.getTime() });

    expect(sales).toHaveLength(1);
    expect(sales[0]).toEqual(
      expect.objectContaining({ amount: 4200, listingId: 'sale-1', completedAt: daysAgo(10) })
    );
    // Only CapeSwap's own orders are read
    expect(client.get.mock.calls.map(c => c[0])).toEqual(['transactions/query']);
  });

  it('reads the list again only after a few hours, or when an order moved', async () => {
    let now = NOW.getTime();
    const { client } = fakeSharetribe({ orders: [order(1)] });
    const index = createSalesIndex(client, { now: () => now });

    await index.get();
    await index.get();
    expect(client.get).toHaveBeenCalledTimes(1);

    // An order moved 10 seconds after the list was read: the list is new enough
    now += 10 * 1000;
    index.invalidate({ olderThanMs: 60 * 1000 });
    await index.get();
    expect(client.get).toHaveBeenCalledTimes(1);

    now += 2 * 60 * 1000;
    index.invalidate({ olderThanMs: 60 * 1000 });
    await index.get();
    expect(client.get).toHaveBeenCalledTimes(2);

    now += 7 * 60 * 60 * 1000;
    await index.get();
    expect(client.get).toHaveBeenCalledTimes(3);
  });
});

// ================ When it runs ================ //

describe('switching the server part on and off', () => {
  const keys = {
    CAPESWAP_SELLER_STATS_ENABLED: 'true',
    SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
    SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'secret',
  };

  it('runs with the seller numbers job, unless switched off on its own', () => {
    expect(isEnabled(keys)).toBe(true);
    expect(isEnabled({ ...keys, CAPESWAP_COLLECTION_VALUES_ENABLED: 'false' })).toBe(false);
    expect(isEnabled({})).toBe(false);
  });

  it('when a seller’s order moves, that seller’s collection is brought up to date', async () => {
    const { client, posts } = fakeSharetribe({
      items: [collectionItem('i1', { estimate: 3000, saleListingId: 'sale-of-i1' })],
      orders: [order(1, { listingId: 'sale-of-i1' })],
    });
    const log = jest.fn();
    const service = createCollectionValues({ client, now: () => NOW.getTime(), log });

    const result = await service.sellerChanged(OWNER);

    expect(result.sold).toBe(1);
    expect(posts('listings/close')).toEqual([{ id: 'i1' }]);
    // The log line has counts only
    expect(log).toHaveBeenCalledWith({ event: 'sold', items: 1 });
  });
});

// ================ The address the owner's page calls ================ //

describe('POST /api/capeswap/collection/refresh', () => {
  const fakeRes = () => {
    const res = { headers: {} };
    res.status = jest.fn(code => {
      res.statusCode = code;
      return res;
    });
    res.set = jest.fn((k, v) => {
      res.headers[k] = v;
      return res;
    });
    res.json = jest.fn(body => {
      res.body = body;
      return res;
    });
    res.end = jest.fn(() => res);
    return res;
  };
  const sdkFor = userId => () => ({
    currentUser: {
      show: async () => {
        if (!userId) {
          const e = new Error('unauthorized');
          e.status = 401;
          throw e;
        }
        return { data: { data: { id: { uuid: userId } } } };
      },
    },
  });

  it('answers { on: false } while the server part is off', async () => {
    const handler = createRefreshHandler({ getService: () => null, runs: new Map() });
    const res = fakeRes();
    await handler({ body: {} }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ on: false });
    expect(res.headers['Cache-Control']).toBe('no-store');
  });

  it('refuses a visitor who is not signed in', async () => {
    const refresh = jest.fn();
    const handler = createRefreshHandler({
      getService: () => ({ refresh }),
      getSdkFor: sdkFor(null),
      runs: new Map(),
    });
    const res = fakeRes();
    await handler({ body: {} }, res);
    expect(res.statusCode).toBe(401);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('only ever works on the signed-in user’s own collection, and answers counts only', async () => {
    const refresh = jest.fn(async () => ({ items: 4, updated: 2, sold: 1, snapshot: true }));
    const handler = createRefreshHandler({
      getService: () => ({ refresh }),
      getSdkFor: sdkFor(OWNER),
      runs: new Map(),
    });
    const res = fakeRes();
    await handler({ body: { userId: 'someone-else' }, query: { userId: 'someone-else' } }, res);

    expect(refresh).toHaveBeenCalledWith(OWNER);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ on: true, changed: 4, sold: 1 });
  });

  it('does the work at most once a minute per owner', async () => {
    let now = NOW.getTime();
    const refresh = jest.fn(async () => ({ updated: 0, sold: 0, snapshot: false }));
    const handler = createRefreshHandler({
      getService: () => ({ refresh }),
      getSdkFor: sdkFor(OWNER),
      now: () => now,
      runs: new Map(),
    });
    await handler({ body: {} }, fakeRes());
    const res = fakeRes();
    await handler({ body: {} }, res);
    expect(res.body).toEqual({ on: true, skipped: true });
    now += 61 * 1000;
    await handler({ body: {} }, fakeRes());
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
