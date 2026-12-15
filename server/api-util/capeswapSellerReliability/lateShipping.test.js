const { applyLateShipping, holdListingForPause, liftPause } = require('./lateShipping');
const { isReliabilityOn, envNameOf, lateCountFrom, reliabilitySwitches } = require('./switches');

const DAY = 24 * 60 * 60 * 1000;
const SELLER = 'aaaaaaaa-1111-4111-8111-111111111111';
const L1 = '11111111-1111-4111-8111-111111111111';
const L2 = '22222222-2222-4222-8222-222222222222';
const L3 = '33333333-3333-4333-8333-333333333333';

const ENV = {
  RELIABILITY_LATE_SHIPPING_ENABLED: 'true',
  RELIABILITY_LATE_COUNT_FROM: '2026-12-01',
  CAPESWAP_OWNER_EMAIL: 'owner@example.com',
  LAUNCH_PAYOUT_AFTER_DELIVERY_ENABLED: 'false',
  REACT_APP_MARKETPLACE_ROOT_URL: 'https://example.com',
};

// Late from Wed Dec 23 00:00 in New York
const lateOrder = (n, metadata = {}) => ({
  id: { uuid: `0000000${n}-aaaa-4aaa-8aaa-aaaaaaaaaaaa` },
  attributes: {
    processName: 'default-purchase',
    processVersion: 3,
    protectedData: { deliveryMethod: 'shipping' },
    metadata,
    transitions: [{ transition: 'transition/confirm-payment', createdAt: '2026-12-17T15:00:00Z' }],
  },
});

const sellerUser = (metadata = {}, publicData = {}) => ({
  id: { uuid: SELLER },
  attributes: {
    email: 'seller@example.com',
    profile: { firstName: 'Sam', displayName: 'Sam S', metadata, publicData, privateData: {} },
  },
});

const fakeClient = (listings = {}) => {
  const posts = [];
  return {
    posts,
    get: jest.fn(async (path, query) => {
      if (path === 'listings/query') {
        const states = query.states.split(',');
        return {
          data: Object.entries(listings)
            .filter(([, l]) => states.includes(l.state))
            .map(([id, l]) => ({
              id: { uuid: id },
              attributes: { state: l.state, metadata: l.metadata || {}, publicData: {} },
            })),
          meta: { totalPages: 1 },
        };
      }
      if (path === 'transactions/show') {
        return {
          data: { id: { uuid: query.id } },
          included: [{ type: 'listing', attributes: { title: 'Lot' } }],
        };
      }
      throw new Error(`unexpected get ${path}`);
    }),
    post: jest.fn(async (path, body) => {
      posts.push([path, body]);
      if (path === 'listings/close') {
        listings[body.id].state = 'closed';
      }
      if (path === 'listings/open') {
        listings[body.id].state = 'published';
      }
      if (path === 'listings/update') {
        listings[body.id].metadata = { ...(listings[body.id].metadata || {}), ...body.metadata };
      }
      return { data: {} };
    }),
  };
};

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
});

const fakeSender = () => ({ send: jest.fn(async () => ({ ok: true })) });
const NOW = Date.parse('2026-12-24T12:00:00Z');

describe('seller reliability switches', () => {
  it('starts off, and needs the start day as well as the setting', () => {
    expect(envNameOf('lateShipping')).toBe('RELIABILITY_LATE_SHIPPING_ENABLED');
    expect(isReliabilityOn('lateShipping', {})).toBe(false);
    // Every build's switch starts off
    const all = reliabilitySwitches({});
    expect(Object.keys(all)).toContain('lateShipping');
    expect(Object.values(all).every(on => on === false)).toBe(true);
    expect(isReliabilityOn('lateShipping', { RELIABILITY_LATE_SHIPPING_ENABLED: 'true' })).toBe(
      false
    );
    expect(isReliabilityOn('lateShipping', ENV)).toBe(true);
    expect(lateCountFrom({ RELIABILITY_LATE_COUNT_FROM: '2026-02-30' })).toBeNull();
  });
});

describe('applyLateShipping', () => {
  it('does nothing while the build is off', async () => {
    const client = fakeClient();
    const result = await applyLateShipping({
      client,
      user: sellerUser(),
      txs: [lateOrder(1)],
      now: NOW,
      env: {},
      sender: fakeSender(),
    });
    expect(result).toBeNull();
    expect(client.post).not.toHaveBeenCalled();
  });

  it('marks a newly late order and emails the seller "1 of 3", once', async () => {
    const client = fakeClient();
    const sender = fakeSender();
    const result = await applyLateShipping({
      client,
      user: sellerUser(),
      txs: [lateOrder(1)],
      now: NOW,
      env: ENV,
      sender,
    });
    expect(result).toEqual({ late90: 1, pause: null, newlyCounted: 1 });
    expect(client.posts[0]).toEqual([
      'transactions/update_metadata',
      {
        id: '00000001-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        metadata: { capeswapLate: { countedAt: new Date(NOW).toISOString() } },
      },
    ]);
    expect(sender.send).toHaveBeenCalledTimes(1);
    const email = sender.send.mock.calls[0][0];
    expect(email.to).toBe('seller@example.com');
    expect(email.subject).toBe('Order 00000001 counted as late');
    expect(email.text).toContain('You now have 1 of 3 late orders in the last 90 days.');
    expect(email.text).toContain('Tue, Dec 22');
    expect(email.idempotencyKey).toBe('late-order-00000001-aaaa-4aaa-8aaa-aaaaaaaaaaaa');

    // Counted already: no second mark, no second email
    const again = await applyLateShipping({
      client: fakeClient(),
      user: sellerUser(),
      txs: [lateOrder(1, { capeswapLate: { countedAt: new Date(NOW).toISOString() } })],
      now: NOW + DAY,
      env: ENV,
      sender,
    });
    expect(again.newlyCounted).toBe(0);
    expect(sender.send).toHaveBeenCalledTimes(1);
  });

  it('pauses the listings for 30 days at 3 and emails the owner', async () => {
    const listings = {
      [L1]: { state: 'published' },
      [L2]: { state: 'closed' },
      [L3]: { state: 'pendingApproval' },
    };
    const client = fakeClient(listings);
    const sender = fakeSender();
    const counted = { capeswapLate: { countedAt: '2026-12-23T12:00:00Z' } };
    const result = await applyLateShipping({
      client,
      user: sellerUser(),
      txs: [lateOrder(1, counted), lateOrder(2, counted), lateOrder(3)],
      now: NOW,
      env: ENV,
      sender,
    });
    expect(result.late90).toBe(3);
    expect(result.pause).toEqual({
      level: 'paused',
      since: new Date(NOW).toISOString(),
      until: new Date(NOW + 30 * DAY).toISOString(),
    });
    expect(client.posts).toContainEqual([
      'users/update_profile',
      { id: SELLER, metadata: { sellingPause: result.pause } },
    ]);
    expect(listings[L1].state).toBe('closed');
    expect(listings[L1].metadata.sellingPause.closed).toBe(true);
    // Closed by the seller already: left alone
    expect(listings[L2].metadata).toBeUndefined();
    // Waiting for approval: marked, so it stays closed once approved
    expect(listings[L3].state).toBe('pendingApproval');
    expect(listings[L3].metadata.sellingPause.closed).toBe(true);

    const [owner, seller] = sender.send.mock.calls.map(c => c[0]);
    expect(owner.to).toBe('owner@example.com');
    expect(owner.subject).toBe('Seller paused for late shipping: Sam S');
    expect(owner.text).toContain('1 listing was closed.');
    expect(seller.to).toBe('seller@example.com');
    expect(seller.text).toContain('You now have 3 of 5 late orders');
    expect(seller.text).toContain('Your listings are paused until Sat, Jan 23.');
  });

  it('keeps the listings closed at 5 until the owner lifts the pause', async () => {
    const listings = { [L1]: { state: 'published' } };
    const client = fakeClient(listings);
    const sender = fakeSender();
    const counted = { capeswapLate: { countedAt: '2026-12-23T12:00:00Z' } };
    const pause = { level: 'paused', since: '2026-12-23T12:00:00Z', until: '2027-01-22T12:00:00Z' };
    const result = await applyLateShipping({
      client,
      user: sellerUser({ sellingPause: pause }),
      txs: [1, 2, 3, 4].map(n => lateOrder(n, counted)).concat(lateOrder(5)),
      now: NOW,
      env: ENV,
      sender,
    });
    expect(result.pause).toEqual({
      level: 'ended',
      since: new Date(NOW).toISOString(),
      until: null,
    });
    expect(listings[L1].state).toBe('closed');
    expect(sender.send.mock.calls[0][0].subject).toBe(
      'Seller paused until they contact you: Sam S'
    );
    expect(sender.send.mock.calls[1][0].text).toContain(
      'Your listings are paused until you contact CapeSwap at support@capeswap.com.'
    );
  });

  it('opens the paused listings again after 30 days, but not one a review keeps closed', async () => {
    const mark = { sellingPause: { closed: true, at: '2026-11-20T12:00:00Z' } };
    const listings = {
      [L1]: { state: 'closed', metadata: { ...mark } },
      [L2]: {
        state: 'closed',
        metadata: { ...mark, capeswapReview: { state: 'open', closedByReview: true, flags: [] } },
      },
      [L3]: { state: 'closed', metadata: {} },
    };
    const client = fakeClient(listings);
    const pause = { level: 'paused', since: '2026-11-20T12:00:00Z', until: '2026-12-20T12:00:00Z' };
    const result = await applyLateShipping({
      client,
      user: sellerUser({ sellingPause: pause }),
      txs: [],
      now: NOW,
      env: ENV,
      sender: fakeSender(),
    });
    expect(result.pause).toBeNull();
    expect(listings[L1].state).toBe('published');
    expect(listings[L2].state).toBe('closed');
    expect(listings[L3].state).toBe('closed');
    expect(client.posts).toContainEqual([
      'users/update_profile',
      { id: SELLER, metadata: { sellingPause: null } },
    ]);
  });

  it('hands the listings to away mode for a seller who is away', async () => {
    const listings = { [L1]: { state: 'closed', metadata: { sellingPause: { closed: true } } } };
    const client = fakeClient(listings);
    await liftPause({
      client: {
        ...client,
        get: jest.fn(async (path, query) =>
          path === 'users/show'
            ? { data: sellerUser({}, { awayUntil: '2027-01-05' }) }
            : client.get(path, query)
        ),
      },
      sellerId: SELLER,
    });
    expect(listings[L1].state).toBe('closed');
    expect(client.posts).toContainEqual([
      'users/update_profile',
      { id: SELLER, privateData: { capeswapAway: { listingIds: [L1] } } },
    ]);
  });
});

describe('holdListingForPause', () => {
  const clientFor = (pause, listing) => {
    const listings = { [L1]: listing };
    const client = fakeClient(listings);
    const get = client.get;
    client.get = jest.fn(async (path, query) => {
      if (path === 'listings/show') {
        return { data: { relationships: { author: { data: { id: { uuid: SELLER } } } } } };
      }
      if (path === 'users/show') {
        return { data: sellerUser(pause ? { sellingPause: pause } : {}) };
      }
      return get(path, query);
    });
    return { client, listings };
  };
  const asListing = l => ({
    attributes: { state: l.state, metadata: l.metadata || {}, publicData: {} },
  });

  it("closes a paused seller's new listing", async () => {
    const pause = { level: 'paused', until: new Date(NOW + DAY).toISOString() };
    const { client, listings } = clientFor(pause, { state: 'published' });
    const held = await holdListingForPause({
      client,
      listingId: L1,
      listing: asListing(listings[L1]),
      now: NOW,
      env: ENV,
    });
    expect(held).toBe('held');
    expect(listings[L1].state).toBe('closed');
    expect(listings[L1].metadata.sellingPause.closed).toBe(true);
  });

  it('leaves the listing alone when the seller is not paused, or the build is off', async () => {
    const { client, listings } = clientFor(null, { state: 'published' });
    expect(
      await holdListingForPause({
        client,
        listingId: L1,
        listing: asListing(listings[L1]),
        now: NOW,
        env: ENV,
      })
    ).toBeNull();
    expect(
      await holdListingForPause({
        client,
        listingId: L1,
        listing: asListing(listings[L1]),
        now: NOW,
        env: {},
      })
    ).toBeNull();
    expect(listings[L1].state).toBe('published');
  });
});
