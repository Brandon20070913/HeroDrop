/**
 * CapeSwap listing reports (fix #42): saving a report and the team's queue, with a fake
 * Sharetribe.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const store = require('../api-util/capeswapListingReports');
const { report, list, decide } = require('./capeswapListingReports');

const LISTING = '00000000-0000-4000-8000-0000000000e1';
const SELLER = '00000000-0000-4000-8000-0000000000a1';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const ADMIN = '00000000-0000-4000-8000-0000000000d1';
// Another member, so the per-person limit of 5 reports a minute isn't reached across the tests
const OTHER = '00000000-0000-4000-8000-0000000000c1';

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

// One listing whose metadata changes as it is written
const fakeClient = ({ state = 'published', metadata = {} } = {}) => {
  const listing = {
    id: LISTING,
    type: 'listing',
    attributes: { title: 'Doctor Doom figure', state, metadata },
    relationships: {
      author: { data: { id: SELLER, type: 'user' } },
      images: { data: [] },
    },
  };
  const posts = [];
  return {
    posts,
    listing,
    get: jest.fn(async path => {
      if (path === 'listings/show') {
        return { data: listing };
      }
      if (path === 'listings/query') {
        return {
          data: [listing],
          included: [
            {
              id: SELLER,
              type: 'user',
              attributes: { profile: { displayName: 'Test456' } },
            },
          ],
          meta: { totalPages: 1 },
        };
      }
      throw new Error(`unexpected ${path}`);
    }),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      if (path === 'listings/update') {
        listing.attributes.metadata = { ...listing.attributes.metadata, ...body.metadata };
      }
      if (path === 'listings/close') {
        listing.attributes.state = 'closed';
      }
      return { data: {} };
    }),
  };
};

const call = async (handler, { body = {}, query = {}, userId = BUYER } = {}) => {
  requireUser.mockResolvedValue({ userId });
  const res = fakeRes();
  await handler({ body, query }, res);
  return res;
};

afterEach(() => {
  setIntegrationClientForTests(null);
  requireUser.mockReset();
  store.clearCacheForTests();
});

describe('POST /api/capeswap/listing-report', () => {
  it('saves a report with the reason and a code for the reporter, never the person', async () => {
    const client = fakeClient();
    setIntegrationClientForTests(client);
    const res = await call(report, { body: { listingId: LISTING, reason: 'counterfeit' } });
    expect(res.statusCode).toBe(200);
    const saved = client.listing.attributes.metadata.capeswapReports;
    expect(saved.open).toHaveLength(1);
    expect(saved.open[0].reason).toBe('counterfeit');
    expect(saved.open[0].by).toBe(store.reporterCodeOf(BUYER));
    expect(JSON.stringify(saved)).not.toContain(BUYER);
  });

  it('adds nothing when the same person reports the same reason again', async () => {
    const client = fakeClient();
    setIntegrationClientForTests(client);
    await call(report, { body: { listingId: LISTING, reason: 'counterfeit' } });
    await call(report, { body: { listingId: LISTING, reason: 'counterfeit' } });
    await call(report, { body: { listingId: LISTING, reason: 'other' } });
    expect(client.listing.attributes.metadata.capeswapReports.open).toHaveLength(2);
  });

  it("refuses unknown reasons and the seller's own listing", async () => {
    const client = fakeClient();
    setIntegrationClientForTests(client);
    const bad = await call(report, { body: { listingId: LISTING, reason: 'boring' } });
    expect(bad.statusCode).toBe(400);
    const own = await call(report, {
      body: { listingId: LISTING, reason: 'other' },
      userId: SELLER,
    });
    expect(own.statusCode).toBe(409);
    expect(client.posts).toEqual([]);
  });
});

describe('the Reported listings queue', () => {
  it('lists reported listings with their reasons for the team', async () => {
    const client = fakeClient();
    setIntegrationClientForTests(client);
    await call(report, { body: { listingId: LISTING, reason: 'counterfeit' } });
    await call(report, {
      body: { listingId: LISTING, reason: 'counterfeit' },
      userId: ADMIN,
    });
    const res = await call(list, { userId: ADMIN });
    expect(res.statusCode).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({
      listing: { id: LISTING, title: 'Doctor Doom figure', authorName: 'Test456' },
      count: 2,
      people: 2,
      reasons: { counterfeit: 2 },
    });
  });

  it('dismiss clears the reports; close also closes the listing', async () => {
    const client = fakeClient();
    setIntegrationClientForTests(client);
    await call(report, { body: { listingId: LISTING, reason: 'wrong-item' }, userId: OTHER });
    const dismissed = await call(decide, {
      body: { listingId: LISTING, action: 'dismiss' },
      userId: ADMIN,
    });
    expect(dismissed.statusCode).toBe(200);
    expect(client.listing.attributes.metadata.capeswapReports.open).toEqual([]);
    expect(client.listing.attributes.state).toBe('published');

    await call(report, {
      body: { listingId: LISTING, reason: 'copied-photos' },
      userId: OTHER,
    });
    const closed = await call(decide, {
      body: { listingId: LISTING, action: 'close' },
      userId: ADMIN,
    });
    expect(closed.body).toEqual({ ok: true, closed: true });
    expect(client.listing.attributes.state).toBe('closed');
    expect(client.listing.attributes.metadata.capeswapReports.decided).toHaveLength(2);

    const again = await call(decide, {
      body: { listingId: LISTING, action: 'close' },
      userId: ADMIN,
    });
    expect(again.statusCode).toBe(409);
  });
});
