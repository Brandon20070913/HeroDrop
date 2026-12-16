/**
 * CapeSwap new 12, feature 12: GET /api/capeswap/rewards, the signed-in member's balance.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const core = require('../../src/util/capeswapRewardsCore');
const { balance } = require('./capeswapRewards');

const ON = {
  NEW12_REWARDS_ENABLED: 'true',
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'secret',
};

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

const earnedOrder = (cents, month) => ({
  attributes: {
    lastTransition: 'transition/auto-complete',
    transitions: [],
    lineItems: [],
    metadata: { [core.METADATA_KEY]: { premium: true, gold: false, earnedCents: cents, month } },
  },
});

const signedInWith = orders => {
  const sdk = {
    transactions: {
      query: jest.fn(() => Promise.resolve({ data: { data: orders, meta: { totalPages: 1 } } })),
    },
  };
  requireUser.mockResolvedValue({ userId: `u-${Math.random()}`, isAdmin: false, sdk });
  return sdk;
};

beforeEach(() => {
  requireUser.mockReset();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('GET /api/capeswap/rewards', () => {
  it('switch off: 404, and nobody is looked up', async () => {
    const res = fakeRes();
    await balance({}, res, { env: { NEW12_REWARDS_ENABLED: 'false' } });
    expect(res.statusCode).toBe(404);
    expect(requireUser).not.toHaveBeenCalled();
    // The real settings: off
    const real = fakeRes();
    await balance({}, real);
    expect(real.statusCode).toBe(404);
  });

  it("answers the member's own balance, worked out from their own orders", async () => {
    const sdk = signedInWith([earnedOrder(210, '2027-01'), earnedOrder(400, '2026-12')]);
    const res = fakeRes();
    await balance({}, res, { env: ON, now: Date.parse('2027-01-20T12:00:00.000Z') });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      ok: true,
      currency: 'USD',
      balanceCents: 610,
      earnedThisMonthCents: 210,
      monthlyCapCents: 2500,
    });
    // Read with the member's own session, as the buyer
    expect(sdk.transactions.query).toHaveBeenCalledWith(expect.objectContaining({ only: 'order' }));
  });

  it('a failed read is an error, never a made-up balance', async () => {
    const sdk = signedInWith([]);
    sdk.transactions.query.mockImplementation(() => Promise.reject(new Error('down')));
    const res = fakeRes();
    await balance({}, res, { env: ON });
    expect(res.statusCode).toBe(502);
    expect(res.body.balanceCents).toBeUndefined();
  });

  it('signed out: requireUser answers, nothing else happens', async () => {
    requireUser.mockImplementation(async (req, res) => {
      res.status(401).json({ ok: false, error: 'signed-out' });
      return null;
    });
    const res = fakeRes();
    await balance({}, res, { env: ON });
    expect(res.statusCode).toBe(401);
  });
});
