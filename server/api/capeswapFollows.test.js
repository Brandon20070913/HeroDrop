/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): the server addresses, with a stand-in for
 * the signed-in member and for the follows service.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { setFollowsForTests } = require('../api-util/capeswapFollows');
const { follow, unfollow, mine, resetForTests } = require('./capeswapFollows');

const MEMBER = '00000000-0000-4000-8000-0000000000b1';
const SELLER = '00000000-0000-4000-8000-0000000000C1';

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

const service = (answers = {}) => ({
  follow: jest.fn(async () => answers.follow || { ok: true, count: 1, existed: false }),
  unfollow: jest.fn(async () => answers.unfollow || { ok: true, count: 0, removed: true }),
  countOf: jest.fn(async () => (answers.count === undefined ? 4 : answers.count)),
});

const call = async (fn, body) => {
  const res = fakeRes();
  await fn({ body }, res);
  return res;
};

const before = process.env.FOLLOW_SELLERS;

beforeEach(() => {
  process.env.FOLLOW_SELLERS = 'true';
  resetForTests();
  requireUser.mockReset();
  requireUser.mockImplementation(async () => ({ userId: MEMBER }));
});

afterEach(() => {
  setFollowsForTests(null);
  if (before === undefined) {
    delete process.env.FOLLOW_SELLERS;
  } else {
    process.env.FOLLOW_SELLERS = before;
  }
});

describe('while FOLLOW_SELLERS is off', () => {
  it('answers "not found" and touches nothing', async () => {
    delete process.env.FOLLOW_SELLERS;
    const fake = service();
    setFollowsForTests(fake);
    for (const fn of [follow, unfollow, mine]) {
      const res = await call(fn, { userId: SELLER });
      expect(res.statusCode).toBe(404);
    }
    expect(requireUser).not.toHaveBeenCalled();
    expect(fake.follow).not.toHaveBeenCalled();
    expect(fake.unfollow).not.toHaveBeenCalled();
    expect(fake.countOf).not.toHaveBeenCalled();
  });
});

describe('POST /api/capeswap/follows/follow', () => {
  it('follows the seller for the signed-in member', async () => {
    const fake = service();
    setFollowsForTests(fake);
    const res = await call(follow, { userId: SELLER });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, count: 1, max: 100 });
    expect(fake.follow).toHaveBeenCalledWith(MEMBER, SELLER);
  });

  it('always acts for the signed-in member, whatever the request names', async () => {
    const fake = service();
    setFollowsForTests(fake);
    await call(follow, { userId: SELLER, followerId: SELLER, as: SELLER });
    expect(fake.follow).toHaveBeenCalledWith(MEMBER, SELLER);
  });

  it('refuses a request without a member ID, before asking who is signed in', async () => {
    setFollowsForTests(service());
    for (const body of [undefined, {}, { userId: 'everyone' }, { userId: 42 }]) {
      const res = await call(follow, body);
      expect(res.statusCode).toBe(400);
    }
    expect(requireUser).not.toHaveBeenCalled();
  });

  it('needs a signed-in member', async () => {
    const fake = service();
    setFollowsForTests(fake);
    requireUser.mockImplementation(async (req, res) => {
      res.status(401).json({ ok: false, error: 'login' });
      return null;
    });
    const res = await call(follow, { userId: SELLER });
    expect(res.statusCode).toBe(401);
    expect(fake.follow).not.toHaveBeenCalled();
  });

  it('answers 404 for a seller who is not there', async () => {
    setFollowsForTests(service({ follow: { problem: 'not-found' } }));
    expect((await call(follow, { userId: SELLER })).statusCode).toBe(404);
  });

  it('answers 409 "limit" with the most allowed at 100 sellers', async () => {
    setFollowsForTests(service({ follow: { problem: 'limit' } }));
    const res = await call(follow, { userId: SELLER });
    expect(res.statusCode).toBe(409);
    expect(res.body).toEqual({ ok: false, error: 'limit', max: 100 });
  });

  it('answers 403 "cannot-follow" for a block, without saying who blocked whom', async () => {
    setFollowsForTests(service({ follow: { problem: 'blocked' } }));
    const res = await call(follow, { userId: SELLER });
    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ ok: false, error: 'cannot-follow' });
  });

  it('answers 400 for following yourself', async () => {
    setFollowsForTests(service({ follow: { problem: 'self' } }));
    expect((await call(follow, { userId: MEMBER })).statusCode).toBe(400);
  });

  it('answers "sign in" when the account is gone', async () => {
    setFollowsForTests(service({ follow: { problem: 'gone' } }));
    expect((await call(follow, { userId: SELLER })).statusCode).toBe(401);
  });

  it('answers "it did not work" when Sharetribe fails', async () => {
    const fake = service();
    fake.follow.mockRejectedValueOnce(Object.assign(new Error('down'), { status: 500 }));
    setFollowsForTests(fake);
    const res = await call(follow, { userId: SELLER });
    expect(res.statusCode).toBe(502);
    expect(res.body).toEqual({ ok: false, error: 'failed' });
  });

  it('answers "not set up" without the Integration API keys', async () => {
    // No stand-in, and this test run has no keys
    const keys = ['SHARETRIBE_INTEGRATION_CLIENT_ID', 'SHARETRIBE_INTEGRATION_CLIENT_SECRET'];
    const saved = keys.map(k => process.env[k]);
    keys.forEach(k => delete process.env[k]);
    const res = await call(follow, { userId: SELLER });
    keys.forEach((k, i) => {
      if (saved[i] !== undefined) {
        process.env[k] = saved[i];
      }
    });
    expect(res.statusCode).toBe(503);
  });

  it('slows down someone who asks too often', async () => {
    setFollowsForTests(service());
    let last = null;
    for (let i = 0; i < 31; i += 1) {
      last = await call(follow, { userId: SELLER });
    }
    expect(last.statusCode).toBe(429);
  });
});

describe('POST /api/capeswap/follows/unfollow', () => {
  it('unfollows the seller for the signed-in member', async () => {
    const fake = service();
    setFollowsForTests(fake);
    const res = await call(unfollow, { userId: SELLER });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, count: 0 });
    expect(fake.unfollow).toHaveBeenCalledWith(MEMBER, SELLER);
  });

  it('refuses a request without a member ID', async () => {
    setFollowsForTests(service());
    expect((await call(unfollow, { userId: 'x' })).statusCode).toBe(400);
  });

  it('answers "it did not work" when Sharetribe fails', async () => {
    const fake = service();
    fake.unfollow.mockRejectedValueOnce(new Error('down'));
    setFollowsForTests(fake);
    expect((await call(unfollow, { userId: SELLER })).statusCode).toBe(502);
  });
});

describe('GET /api/capeswap/follows/mine', () => {
  it("answers the signed-in member's own follower count, and only a number", async () => {
    const fake = service({ count: 12 });
    setFollowsForTests(fake);
    const res = await call(mine);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, followers: 12 });
    expect(fake.countOf).toHaveBeenCalledWith(MEMBER);
  });

  it("cannot be asked for somebody else's count", async () => {
    const fake = service();
    setFollowsForTests(fake);
    const res = fakeRes();
    await mine({ body: { userId: SELLER }, query: { userId: SELLER } }, res);
    expect(fake.countOf).toHaveBeenCalledWith(MEMBER);
  });

  it('answers null when the count cannot be read right now', async () => {
    setFollowsForTests(service({ count: null }));
    expect((await call(mine)).body).toEqual({ ok: true, followers: null });
  });

  it('needs a signed-in member', async () => {
    const fake = service();
    setFollowsForTests(fake);
    requireUser.mockImplementation(async (req, res) => {
      res.status(401).json({ ok: false, error: 'login' });
      return null;
    });
    expect((await call(mine)).statusCode).toBe(401);
    expect(fake.countOf).not.toHaveBeenCalled();
  });
});
