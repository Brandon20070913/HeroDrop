/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): blocking someone ends a follow between
 * the two. The block address itself, with a fake Sharetribe and a stand-in follows service.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});
jest.mock('../api-util/capeswapIntegration', () => ({
  ...jest.requireActual('../api-util/capeswapIntegration'),
  getIntegrationClient: jest.fn(),
}));

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { setFollowsForTests } = require('../api-util/capeswapFollows');
const { clearCacheForTests } = require('../api-util/capeswapSafety/blocks');
const { block, unblock } = require('./capeswapSafety');

const SELLER = '00000000-0000-4000-8000-0000000000c1';
const ANN = '00000000-0000-4000-8000-0000000000b1';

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

const person = (id, privateData = {}) => ({
  id: { uuid: id },
  attributes: { deleted: false, profile: { displayName: 'Sam', privateData } },
});

const fakeClient = (people = { [ANN]: person(ANN) }) => ({
  get: jest.fn(async (path, query) => {
    if (!people[query.id]) {
      throw Object.assign(new Error('not found'), { status: 404 });
    }
    return { data: people[query.id] };
  }),
  post: jest.fn(async () => ({ data: {} })),
});

const call = async (fn, body) => {
  const res = fakeRes();
  await fn({ body }, res);
  return res;
};

const before = process.env.FOLLOW_SELLERS;
let follows = null;

beforeEach(() => {
  process.env.FOLLOW_SELLERS = 'true';
  clearCacheForTests();
  requireUser.mockReset();
  requireUser.mockImplementation(async () => ({ userId: SELLER, user: person(SELLER) }));
  getIntegrationClient.mockReset();
  getIntegrationClient.mockReturnValue(fakeClient());
  follows = { endBetween: jest.fn(async () => ({ removed: 1, failed: 0 })) };
  setFollowsForTests(follows);
});

afterEach(() => {
  setFollowsForTests(null);
  if (before === undefined) {
    delete process.env.FOLLOW_SELLERS;
  } else {
    process.env.FOLLOW_SELLERS = before;
  }
});

describe('POST /api/capeswap/safety/block', () => {
  it('ends a follow between the two once the block is saved', async () => {
    const res = await call(block, { userId: ANN });
    expect(res.statusCode).toBe(200);
    expect(res.body.blocked).toEqual([ANN]);
    expect(follows.endBetween).toHaveBeenCalledTimes(1);
    expect(follows.endBetween).toHaveBeenCalledWith(SELLER, ANN);
  });

  it('still blocks when ending the follow fails', async () => {
    follows.endBetween.mockRejectedValue(new Error('down'));
    const res = await call(block, { userId: ANN });
    expect(res.statusCode).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('touches no follow when the block was not saved', async () => {
    // Nobody with that ID
    getIntegrationClient.mockReturnValue(fakeClient({}));
    const res = await call(block, { userId: ANN });
    expect(res.statusCode).toBe(404);
    expect(follows.endBetween).not.toHaveBeenCalled();
  });

  it('touches no follow while FOLLOW_SELLERS is off, and blocks as before', async () => {
    delete process.env.FOLLOW_SELLERS;
    const res = await call(block, { userId: ANN });
    expect(res.statusCode).toBe(200);
    expect(res.body.blocked).toEqual([ANN]);
    expect(follows.endBetween).not.toHaveBeenCalled();
  });
});

describe('POST /api/capeswap/safety/unblock', () => {
  it('touches no follow: unblocking does not bring a follow back', async () => {
    requireUser.mockImplementation(async () => ({
      userId: SELLER,
      user: person(SELLER, { capeswapBlocked: [ANN] }),
    }));
    const res = await call(unblock, { userId: ANN });
    expect(res.statusCode).toBe(200);
    expect(res.body.blocked).toEqual([]);
    expect(follows.endBetween).not.toHaveBeenCalled();
  });
});
