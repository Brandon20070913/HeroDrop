/**
 * CapeSwap 20 Firsts: Heat & Rain Alert (14), the seller's order page check, with a fake
 * Sharetribe and a fake forecast.
 */
jest.mock('../../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../../api-util/capeswapFirsts/routeHelpers');
const { setIntegrationClientForTests } = require('../../api-util/capeswapIntegration');
const { check, saveShipFrom } = require('./weatherAlert');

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

const order = (extra = {}) => ({
  lastTransition: 'transition/confirm-payment',
  protectedData: {
    deliveryMethod: 'shipping',
    shippingDetails: { address: { country: 'US', postalCode: '85003', line1: '1 Main St' } },
  },
  metadata: {},
  ...extra,
});

const fakeClient = attributes => {
  const posts = [];
  return {
    posts,
    get: jest.fn(async () => ({
      data: {
        id: TX,
        type: 'transaction',
        attributes,
        relationships: { provider: { data: { id: SELLER, type: 'user' } } },
      },
    })),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      return { data: {} };
    }),
  };
};

const signedIn = (userId, privateData = {}) => {
  const sdk = { currentUser: { updateProfile: jest.fn(async () => ({})) } };
  requireUser.mockImplementationOnce(async () => ({
    sdk,
    userId,
    user: { attributes: { profile: { privateData } } },
  }));
  return sdk;
};

const hot = {
  place: 'Phoenix',
  timeZone: 'America/Phoenix',
  periods: [{ day: '2026-12-10', isDaytime: true, tempF: 104, rainPercent: 0 }],
};

const run = async (handler, req, options) => {
  const res = fakeRes();
  await handler(req, res, { now: NOW, ...options });
  return res;
};

afterEach(() => {
  setIntegrationClientForTests(null);
  delete process.env.FIRSTS_WEATHER_ALERT_ENABLED;
  jest.spyOn(console, 'log').mockRestore();
});
beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

describe('GET /api/firsts/weather', () => {
  it('checks both places from map points only and saves the alert for the buyer', async () => {
    const client = fakeClient(order());
    setIntegrationClientForTests(client);
    signedIn(SELLER, { shipFromZip: '90210' });
    const forecast = jest.fn(async () => hot);

    const res = await run(check, { query: { transactionId: TX } }, { forecast });

    expect(res.body).toEqual({
      ok: true,
      alert: { heat: { tempF: 104, place: 'Phoenix', day: '2026-12-10' }, rain: null },
      needsShipFromZip: false,
    });
    expect(forecast.mock.calls.map(c => c[0])).toEqual([
      { lat: 33.45, lon: -112.08, zip: '85003' },
      { lat: 34.1, lon: -118.41, zip: '90210' },
    ]);
    expect(client.posts).toEqual([
      {
        path: 'transactions/update_metadata',
        body: {
          id: TX,
          metadata: {
            weatherAlert: {
              heat: { tempF: 104, place: 'Phoenix', day: '2026-12-10' },
              rain: null,
              checkedAt: '2026-12-08T18:00:00.000Z',
            },
          },
        },
      },
    ]);
  });

  it("doesn't write the same alert twice, and asks for a ship-from ZIP when there is none", async () => {
    const saved = { heat: { tempF: 104, place: 'Phoenix', day: '2026-12-10' }, rain: null };
    const client = fakeClient(order({ metadata: { weatherAlert: saved } }));
    setIntegrationClientForTests(client);
    signedIn(SELLER);
    const res = await run(check, { query: { transactionId: TX } }, { forecast: async () => hot });
    expect(res.body.needsShipFromZip).toBe(true);
    expect(client.posts).toEqual([]);
  });

  it('shows nothing outside the US, when the forecast fails, or before the order is paid', async () => {
    const abroad = order({
      protectedData: {
        deliveryMethod: 'shipping',
        shippingDetails: { address: { country: 'DE', postalCode: '10115' } },
      },
    });
    for (const [attributes, forecast] of [
      [abroad, async () => hot],
      [order(), async () => null],
      [order({ lastTransition: 'transition/request-payment' }), async () => hot],
    ]) {
      const client = fakeClient(attributes);
      setIntegrationClientForTests(client);
      signedIn(SELLER, { shipFromZip: '90210' });
      const res = await run(check, { query: { transactionId: TX } }, { forecast });
      expect(res.body.alert).toBe(null);
      expect(client.posts).toEqual([]);
    }
  });

  it('is for the seller only, and "not found" while switched off', async () => {
    setIntegrationClientForTests(fakeClient(order()));
    signedIn(BUYER);
    const buyer = await run(check, { query: { transactionId: TX } }, { forecast: async () => hot });
    expect(buyer.statusCode).toBe(404);

    process.env.FIRSTS_WEATHER_ALERT_ENABLED = 'false';
    const off = await run(check, { query: { transactionId: TX } });
    expect(off.statusCode).toBe(404);
    const offZip = await run(saveShipFrom, { body: { zip: '90210' } });
    expect(offZip.statusCode).toBe(404);
  });
});

describe('POST /api/firsts/weather/ship-from', () => {
  it('saves a real US ZIP in the seller’s private data', async () => {
    const sdk = signedIn(SELLER);
    const res = await run(saveShipFrom, { body: { zip: '90210-1234' } });
    expect(res.body).toEqual({ ok: true, zip: '90210' });
    expect(sdk.currentUser.updateProfile).toHaveBeenCalledWith({
      privateData: { shipFromZip: '90210' },
    });
    const bad = await run(saveShipFrom, { body: { zip: '00000' } });
    expect(bad.statusCode).toBe(400);
  });
});
