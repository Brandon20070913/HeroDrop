/**
 * CapeSwap seller reliability, Build 1: the owner's late-shipping tools on /admin, with a fake
 * Sharetribe.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});
jest.mock('../api-util/capeswapSellerStats/recountSeller', () => {
  const actual = jest.requireActual('../api-util/capeswapSellerStats/recountSeller');
  return { ...actual, recountSeller: jest.fn(async () => ({})) };
});

const { requireUser, sendError } = require('../api-util/capeswapFirsts/routeHelpers');
const { recountSeller } = require('../api-util/capeswapSellerStats/recountSeller');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const { lookup, changeOrder, lift } = require('./capeswapSellerReliability');

const SELLER = '00000000-0000-4000-8000-0000000000a1';
const LATE = '00000000-0000-4000-8000-0000000000f1';
const CANCELLED = '00000000-0000-4000-8000-0000000000f2';
const ENV = {
  RELIABILITY_LATE_SHIPPING_ENABLED: 'true',
  RELIABILITY_LATE_COUNT_FROM: '2026-12-01',
};
const NOW = Date.parse('2026-12-24T12:00:00Z');

const tx = (id, steps = [], metadata = {}) => ({
  id: { uuid: id },
  type: 'transaction',
  attributes: {
    processVersion: 3,
    protectedData: { deliveryMethod: 'shipping' },
    metadata,
    transitions: [
      { transition: 'transition/confirm-payment', createdAt: '2026-12-17T15:00:00Z' },
      ...steps,
    ],
  },
  relationships: { provider: { data: { id: { uuid: SELLER } } } },
});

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

const world = ({ admin = true, sellerMetadata = {} } = {}) => {
  const orders = {
    [LATE]: tx(LATE),
    [CANCELLED]: tx(CANCELLED, [
      { transition: 'transition/cancel', createdAt: '2026-12-18T15:00:00Z' },
    ]),
  };
  const posts = [];
  setIntegrationClientForTests({
    get: jest.fn(async (path, query) => {
      if (path === 'transactions/show') {
        if (!orders[query.id]) {
          const e = new Error('not found');
          e.status = 404;
          throw e;
        }
        return { data: orders[query.id] };
      }
      if (path === 'users/show') {
        return {
          data: {
            id: { uuid: SELLER },
            attributes: { profile: { displayName: 'Sam S', metadata: sellerMetadata } },
          },
        };
      }
      if (path === 'transactions/query') {
        return { data: Object.values(orders), meta: { totalPages: 1 } };
      }
      if (path === 'listings/query') {
        return { data: [], meta: { totalPages: 1 } };
      }
      throw new Error(`unexpected get ${path}`);
    }),
    post: jest.fn(async (path, body) => {
      posts.push([path, body]);
      if (path === 'transactions/update_metadata') {
        orders[body.id].attributes.metadata = {
          ...orders[body.id].attributes.metadata,
          ...body.metadata,
        };
      }
      return { data: {} };
    }),
  });
  requireUser.mockImplementation(async (req, res) => {
    if (!admin) {
      sendError(res, 'not-allowed');
      return null;
    }
    return { userId: '00000000-0000-4000-8000-00000000ad01', isAdmin: true };
  });
  return { orders, posts };
};

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  setIntegrationClientForTests(null);
  jest.restoreAllMocks();
});

describe('late shipping on /admin', () => {
  it('is not there while Build 1 is off, and only for admins', async () => {
    world();
    const off = fakeRes();
    await lookup({ query: { q: LATE } }, off, { now: NOW, env: {} });
    expect(off.statusCode).toBe(404);
    world({ admin: false });
    const notAdmin = fakeRes();
    await lookup({ query: { q: LATE } }, notAdmin, { now: NOW, env: ENV });
    expect(notAdmin.statusCode).toBe(403);
  });

  it('finds the seller from an order link and lists their late and cancelled orders', async () => {
    world();
    const res = fakeRes();
    await lookup({ query: { q: `https://capeswap.com/sale/${LATE}` } }, res, {
      now: NOW,
      env: ENV,
    });
    expect(res.body.ok).toBe(true);
    expect(res.body.seller).toMatchObject({ id: SELLER, name: 'Sam S', late90: 1, pause: null });
    expect(res.body.late).toEqual([
      expect.objectContaining({
        id: LATE,
        number: '00000000',
        reason: 'not-shipped',
        counted: true,
      }),
    ]);
    expect(res.body.cancelled.map(o => o.id)).toEqual([CANCELLED]);
  });

  it('takes a late mark away, and counts the seller again', async () => {
    const { orders } = world();
    const res = fakeRes();
    await changeOrder({ body: { transactionId: LATE, action: 'remove' } }, res, {
      now: NOW,
      env: ENV,
    });
    expect(orders[LATE].attributes.metadata.capeswapLate).toEqual({
      removed: { at: new Date(NOW).toISOString() },
    });
    expect(recountSeller).toHaveBeenCalled();
    expect(res.body.seller.late90).toBe(0);
    expect(res.body.late[0]).toMatchObject({ removed: true, counted: false });
  });

  it('marks a cancelled order as cancelled because the seller asked, and only a cancelled one', async () => {
    const { orders } = world();
    const res = fakeRes();
    await changeOrder({ body: { transactionId: CANCELLED, action: 'seller-cancel' } }, res, {
      now: NOW,
      env: ENV,
    });
    expect(orders[CANCELLED].attributes.metadata.capeswapLate.sellerCancel).toBeDefined();
    expect(res.body.seller.late90).toBe(2);

    const refused = fakeRes();
    await changeOrder({ body: { transactionId: LATE, action: 'seller-cancel' } }, refused, {
      now: NOW,
      env: ENV,
    });
    expect(refused.statusCode).toBe(409);
  });

  it('lifts a pause', async () => {
    const { posts } = world({
      sellerMetadata: { sellingPause: { level: 'ended', since: '2026-12-20T00:00:00Z' } },
    });
    const res = fakeRes();
    await lift({ body: { sellerId: SELLER } }, res, { now: NOW, env: ENV });
    expect(res.body.ok).toBe(true);
    expect(posts).toContainEqual([
      'users/update_profile',
      { id: SELLER, metadata: { sellingPause: null } },
    ]);
  });
});
