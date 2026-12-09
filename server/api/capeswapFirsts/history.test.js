/**
 * CapeSwap 20 Firsts: CapeSwap History (17), "Sell this on CapeSwap", with a fake Sharetribe.
 */
jest.mock('../../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../../api-util/capeswapFirsts/routeHelpers');
const { setIntegrationClientForTests } = require('../../api-util/capeswapIntegration');
const { start, link } = require('./history');

const TX = '00000000-0000-4000-8000-0000000000f1';
const OLD = '00000000-0000-4000-8000-0000000000e1';
const NEW = '00000000-0000-4000-8000-0000000000e2';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const SELLER = '00000000-0000-4000-8000-0000000000a1';
const NOW = Date.parse('2027-03-01T10:00:00.000Z');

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

const earlierListing = (extra = {}) => ({
  id: OLD,
  type: 'listing',
  attributes: {
    title: 'Batman premium format',
    state: 'published',
    publicData: {
      listingType: 'sell-item',
      condition: 'like-new',
      editionNumber: 123,
      editionSize: 1000,
    },
    metadata: {
      history: [{ monthYear: '2025-06', conditionThen: 'new-sealed', editionNumber: 123 }],
    },
    ...extra,
  },
});

const order = ({ lastTransition = 'transition/auto-complete', metadata = {}, listing } = {}) => ({
  data: {
    id: TX,
    type: 'transaction',
    attributes: {
      lastTransition,
      transitions: [
        { transition: 'transition/confirm-payment', createdAt: '2027-02-01T10:00:00Z' },
        { transition: 'transition/auto-complete', createdAt: '2027-02-20T10:00:00Z' },
      ],
      metadata,
    },
    relationships: {
      customer: { data: { id: BUYER } },
      listing: { data: { id: OLD } },
    },
  },
  included: [listing || earlierListing()],
});

const fakeClient = ({ tx = order(), listings = {} } = {}) => {
  const posts = [];
  return {
    posts,
    get: jest.fn(async (path, query) => {
      if (path === 'transactions/show') {
        return tx;
      }
      if (path === 'listings/show') {
        const found = listings[query.id];
        if (!found) {
          const e = new Error('not found');
          e.status = 404;
          throw e;
        }
        return { data: found };
      }
      throw new Error(`unexpected ${path}`);
    }),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      return { data: {} };
    }),
  };
};

const draftOf = (authorId = BUYER, state = 'draft') => ({
  id: NEW,
  type: 'listing',
  attributes: { title: 'Batman premium format', state, publicData: {}, metadata: {} },
  relationships: { author: { data: { id: authorId } } },
});

const signedIn = userId => requireUser.mockImplementationOnce(async () => ({ userId, sdk: {} }));

const call = async (handler, body) => {
  const res = fakeRes();
  await handler({ body }, res, { now: NOW });
  return res;
};

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  setIntegrationClientForTests(null);
  delete process.env.FIRSTS_CAPESWAP_HISTORY_ENABLED;
  console.log.mockRestore();
});

describe('POST /api/firsts/history/link', () => {
  it('writes the history on the buyer’s draft, hands the edition on and notes the order', async () => {
    const client = fakeClient({ listings: { [NEW]: draftOf() } });
    setIntegrationClientForTests(client);
    signedIn(BUYER);
    const res = await call(link, { transactionId: TX, listingId: NEW });
    const history = [
      { monthYear: '2025-06', conditionThen: 'new-sealed', editionNumber: 123 },
      { monthYear: '2027-02', conditionThen: 'like-new', editionNumber: 123 },
    ];
    expect(res.body).toEqual({ ok: true, history });
    expect(client.posts).toEqual([
      {
        path: 'listings/update',
        body: {
          id: NEW,
          metadata: { history },
          privateData: { historyFrom: { listingId: OLD } },
        },
      },
      {
        path: 'listings/update',
        body: {
          id: OLD,
          metadata: { editionHandedOn: { key: '123/1000', at: '2027-03-01T10:00:00.000Z' } },
        },
      },
      { path: 'transactions/update_metadata', body: { id: TX, metadata: { resoldAs: NEW } } },
    ]);
    // No price and no people in what anyone can read
    expect(JSON.stringify(client.posts[0].body.metadata)).not.toMatch(/price|@|a1|b1/);
  });

  it('one listing per order: a second listing is refused while the first exists', async () => {
    const OTHER = '00000000-0000-4000-8000-0000000000e3';
    const client = fakeClient({
      tx: order({ metadata: { resoldAs: OTHER } }),
      listings: { [NEW]: draftOf(), [OTHER]: { ...draftOf(), id: OTHER } },
    });
    setIntegrationClientForTests(client);
    signedIn(BUYER);
    const res = await call(link, { transactionId: TX, listingId: NEW });
    expect(res.statusCode).toBe(409);
    expect(res.body.reason).toBe('already-listed');
    expect(client.posts).toEqual([]);
  });

  it('refuses someone else’s listing, a live listing and an order that isn’t completed', async () => {
    const cases = [
      [fakeClient({ listings: { [NEW]: draftOf(SELLER) } }), 404],
      [fakeClient({ listings: { [NEW]: draftOf(BUYER, 'published') } }), 409],
      [
        fakeClient({
          tx: order({ lastTransition: 'transition/mark-received' }),
          listings: { [NEW]: draftOf() },
        }),
        409,
      ],
    ];
    for (const [client, status] of cases) {
      setIntegrationClientForTests(client);
      signedIn(BUYER);
      const res = await call(link, { transactionId: TX, listingId: NEW });
      expect(res.statusCode).toBe(status);
      expect(client.posts).toEqual([]);
    }
  });

  it('is for the buyer only, and "not found" while switched off', async () => {
    setIntegrationClientForTests(fakeClient({ listings: { [NEW]: draftOf(SELLER) } }));
    signedIn(SELLER);
    expect((await call(link, { transactionId: TX, listingId: NEW })).statusCode).toBe(404);
    process.env.FIRSTS_CAPESWAP_HISTORY_ENABLED = 'false';
    expect((await call(link, { transactionId: TX, listingId: NEW })).statusCode).toBe(404);
    expect((await call(start, { transactionId: TX })).statusCode).toBe(404);
  });
});

describe('POST /api/firsts/history/start', () => {
  it('points back to the listing already made from this order, while it exists', async () => {
    const client = fakeClient({
      tx: order({ metadata: { resoldAs: NEW } }),
      listings: { [NEW]: draftOf() },
    });
    setIntegrationClientForTests(client);
    signedIn(BUYER);
    expect((await call(start, { transactionId: TX })).body).toEqual({
      ok: true,
      listingId: NEW,
      state: 'draft',
    });

    // The draft was thrown away: a new one can be made
    setIntegrationClientForTests(fakeClient({ tx: order({ metadata: { resoldAs: NEW } }) }));
    signedIn(BUYER);
    expect((await call(start, { transactionId: TX })).body).toEqual({
      ok: true,
      listingId: null,
      state: null,
    });
  });
});
