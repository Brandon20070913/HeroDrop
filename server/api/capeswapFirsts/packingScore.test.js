/**
 * CapeSwap 20 Firsts: Packing Score (15), saving the buyer's rating and the seller's average,
 * with a fake Sharetribe.
 */
jest.mock('../../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../../api-util/capeswapFirsts/routeHelpers');
const { setIntegrationClientForTests } = require('../../api-util/capeswapIntegration');
const { rate } = require('./packingScore');

const TX = '00000000-0000-4000-8000-0000000000f1';
const SELLER = '00000000-0000-4000-8000-0000000000a1';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const NOW = Date.parse('2026-12-08T18:00:00.000Z');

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

const received = (metadata = {}, extra = {}) => ({
  lastTransition: 'transition/mark-received',
  transitions: [
    { transition: 'transition/confirm-payment', createdAt: '2026-12-01T10:00:00Z' },
    { transition: 'transition/mark-delivered', createdAt: '2026-12-04T10:00:00Z' },
    { transition: 'transition/mark-received', createdAt: '2026-12-05T10:00:00Z' },
  ],
  protectedData: { deliveryMethod: 'shipping' },
  metadata,
  ...extra,
});

const rating = score => ({
  score,
  chips: [],
  ratedAt: '2026-11-20T10:00:00Z',
  changedAt: '2026-11-20T10:00:00Z',
});

// The seller's other orders, with their ratings
const otherOrders = [rating(5), rating(4), null].map((packingScore, i) => ({
  id: `00000000-0000-4000-8000-00000000000${i}`,
  type: 'transaction',
  attributes: { metadata: packingScore ? { packingScore } : {} },
}));

const fakeClient = (attributes, { sellerMetadata = {} } = {}) => {
  const posts = [];
  const order = {
    id: TX,
    type: 'transaction',
    attributes,
    relationships: {
      customer: { data: { id: BUYER, type: 'user' } },
      provider: { data: { id: SELLER, type: 'user' } },
    },
  };
  return {
    posts,
    get: jest.fn(async path => {
      if (path === 'transactions/show') {
        return { data: order };
      }
      if (path === 'transactions/query') {
        // The order being rated, as saved by then
        const saved = posts.find(p => p.path === 'transactions/update_metadata');
        const self = {
          ...order,
          attributes: { metadata: saved ? saved.body.metadata : attributes.metadata },
        };
        return { data: [...otherOrders, self], meta: { totalPages: 1 } };
      }
      if (path === 'users/show') {
        return { data: { id: SELLER, attributes: { profile: { metadata: sellerMetadata } } } };
      }
      throw new Error(`unexpected ${path}`);
    }),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      return { data: {} };
    }),
  };
};

const signedIn = userId => requireUser.mockImplementationOnce(async () => ({ userId, sdk: {} }));

const run = async (body, options = {}) => {
  const res = fakeRes();
  await rate({ body }, res, { now: NOW, ...options });
  return res;
};

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  setIntegrationClientForTests(null);
  delete process.env.FIRSTS_PACKING_SCORE_ENABLED;
  console.log.mockRestore();
});

describe('POST /api/firsts/packing', () => {
  it('saves the buyer’s rating on the order and the seller’s new average', async () => {
    const client = fakeClient(received());
    setIntegrationClientForTests(client);
    signedIn(BUYER);
    const res = await run({ transactionId: TX, score: 3, chips: ['box-crushed'] });

    const packingScore = {
      score: 3,
      chips: ['box-crushed'],
      ratedAt: '2026-12-08T18:00:00.000Z',
      changedAt: '2026-12-08T18:00:00.000Z',
    };
    expect(res.body).toEqual({
      ok: true,
      packingScore,
      changeUntil: '2026-12-15T18:00:00.000Z',
    });
    expect(client.posts).toEqual([
      { path: 'transactions/update_metadata', body: { id: TX, metadata: { packingScore } } },
      // (5 + 4 + 3) / 3
      {
        path: 'users/update_profile',
        body: { id: SELLER, metadata: { packingScore: { avg: 4, count: 3 } } },
      },
    ]);
  });

  it('a change keeps the first day, and the average is not written again when it is the same', async () => {
    const before = { ...rating(4), ratedAt: '2026-12-06T10:00:00Z' };
    const client = fakeClient(received({ packingScore: before }), {
      sellerMetadata: { packingScore: { avg: 4.67, count: 3 } },
    });
    setIntegrationClientForTests(client);
    signedIn(BUYER);
    const res = await run({ transactionId: TX, score: 5 });
    expect(res.body.packingScore.ratedAt).toBe('2026-12-06T10:00:00Z');
    expect(res.body.changeUntil).toBe('2026-12-13T10:00:00.000Z');
    // (5 + 4 + 5) / 3 = 4.67, already saved
    expect(client.posts.map(p => p.path)).toEqual(['transactions/update_metadata']);
  });

  it('can’t be changed after 7 days, or before the order is delivered', async () => {
    const old = { ...rating(4), ratedAt: '2026-12-01T10:00:00Z' };
    for (const attributes of [
      received({ packingScore: old }),
      received({}, { lastTransition: 'transition/confirm-payment' }),
    ]) {
      const client = fakeClient(attributes);
      setIntegrationClientForTests(client);
      signedIn(BUYER);
      const res = await run({ transactionId: TX, score: 5 });
      expect(res.statusCode).toBe(409);
      expect(client.posts).toEqual([]);
    }
  });

  it('is for the buyer only, checks what was sent, and is "not found" while switched off', async () => {
    setIntegrationClientForTests(fakeClient(received()));
    signedIn(SELLER);
    expect((await run({ transactionId: TX, score: 5 })).statusCode).toBe(404);
    expect((await run({ transactionId: TX, score: 6 })).statusCode).toBe(400);
    expect((await run({ transactionId: TX, score: 4, chips: ['great'] })).statusCode).toBe(400);
    process.env.FIRSTS_PACKING_SCORE_ENABLED = 'false';
    expect((await run({ transactionId: TX, score: 5 })).statusCode).toBe(404);
  });
});
