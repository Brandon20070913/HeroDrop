/**
 * CapeSwap report window (fix #19): the buyer's "It arrived", saved once on the order, with a
 * fake Sharetribe.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const { arrived } = require('./capeswapReportWindow');

const TX = '00000000-0000-4000-8000-0000000000f1';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const OTHER = '00000000-0000-4000-8000-0000000000c1';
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

const fakeClient = attributes => {
  const posts = [];
  return {
    posts,
    get: jest.fn(async () => ({
      data: {
        id: TX,
        type: 'transaction',
        attributes,
        relationships: { customer: { data: { id: BUYER, type: 'user' } } },
      },
    })),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      return { data: {} };
    }),
  };
};

const onItsWay = (metadata = {}) => ({
  lastTransition: 'transition/mark-delivered',
  protectedData: { deliveryMethod: 'shipping' },
  metadata,
});

const run = async (client, body = { transactionId: TX }, userId = BUYER) => {
  setIntegrationClientForTests(client);
  requireUser.mockResolvedValue({ userId });
  const res = fakeRes();
  await arrived({ body }, res, { now: NOW });
  return res;
};

afterEach(() => {
  setIntegrationClientForTests(null);
  requireUser.mockReset();
});

describe('POST /api/capeswap/order-arrived', () => {
  it('saves the moment once for the buyer of a shipped order on its way', async () => {
    const client = fakeClient(onItsWay());
    const res = await run(client);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, arrivedAt: '2026-12-08T18:00:00.000Z' });
    expect(client.posts).toEqual([
      {
        path: 'transactions/update_metadata',
        body: { id: TX, metadata: { capeswapArrivedAt: '2026-12-08T18:00:00.000Z' } },
      },
    ]);
  });

  it('never moves a saved moment', async () => {
    const client = fakeClient(onItsWay({ capeswapArrivedAt: '2026-12-07T09:00:00.000Z' }));
    const res = await run(client);
    expect(res.body).toEqual({ ok: true, arrivedAt: '2026-12-07T09:00:00.000Z' });
    expect(client.posts).toEqual([]);
  });

  it('answers "not found" to anyone but the buyer', async () => {
    const client = fakeClient(onItsWay());
    const res = await run(client, { transactionId: TX }, OTHER);
    expect(res.statusCode).toBe(404);
    expect(client.posts).toEqual([]);
  });

  it('refuses orders that are not on their way, and bad ids', async () => {
    const received = fakeClient({ ...onItsWay(), lastTransition: 'transition/mark-received' });
    expect((await run(received)).statusCode).toBe(409);
    const pickup = fakeClient({ ...onItsWay(), protectedData: { deliveryMethod: 'pickup' } });
    expect((await run(pickup)).statusCode).toBe(409);
    const bad = await run(fakeClient(onItsWay()), { transactionId: 'nope' });
    expect(bad.statusCode).toBe(400);
  });
});
