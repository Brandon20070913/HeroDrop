/**
 * CapeSwap labels: the server addresses, with a fake Sharetribe and a fake label company.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { resetLabelsSetupForTests } = require('../api-util/capeswapLabels/setup');
const labels = require('./capeswapLabels');

const TEST_KEY = 'shippo_test_0123456789abcdef';
const ENV = {
  CAPESWAP_LABELS_ENABLED: 'true',
  SHIPPO_API_TOKEN: TEST_KEY,
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'test-secret',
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

beforeEach(() => {
  resetLabelsSetupForTests();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('Build 1: the status address', () => {
  it('does not exist while the switch is off', async () => {
    const res = fakeRes();
    await labels.status({}, res, { env: { ...ENV, CAPESWAP_LABELS_ENABLED: 'false' } });
    expect(res.statusCode).toBe(404);
    expect(requireUser).not.toHaveBeenCalled();
  });

  it('tells an admin what is wrong, never the key', async () => {
    requireUser.mockResolvedValue({ userId: 'admin', isAdmin: true });
    const res = fakeRes();
    await labels.status({}, res, { env: { ...ENV, SHIPPO_API_TOKEN: 'shippo_live_abc123' } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ ok: true, on: false, reason: 'live-key-refused' });
    expect(JSON.stringify(res.body)).not.toContain('shippo_live_abc123');
    expect(requireUser.mock.calls[0][2]).toEqual({ admin: true });
  });
});

// A fake label company: answers by "METHOD path" (the path without the query)
const fakeShippo = routes => {
  const calls = [];
  const transport = jest.fn(async (url, options = {}) => {
    const { pathname } = new URL(url);
    const key = `${options.method || 'GET'} ${pathname}`;
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ key, body, headers: options.headers || {} });
    const route = routes[key];
    const answer = typeof route === 'function' ? route(body, calls) : route;
    if (!answer) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    const status = answer.status || 200;
    return { ok: status < 400, status, json: async () => answer.body };
  });
  return { transport, calls };
};

const ADDRESS = {
  name: 'Sam Seller',
  street1: '215 clayton st',
  street2: '',
  city: 'san francisco',
  state: 'CA',
  zip: '94117',
  phone: '',
};

const seller = () => {
  const updateProfile = jest.fn(async () => ({ data: {} }));
  requireUser.mockResolvedValue({
    userId: '00000000-0000-4000-8000-0000000000a1',
    isAdmin: false,
    sdk: { currentUser: { updateProfile } },
  });
  return { updateProfile };
};

describe('Build 2: saving the Ship from address', () => {
  it('saves a real US address, as the label company wrote it, without logging it', async () => {
    const { updateProfile } = seller();
    const { transport, calls } = fakeShippo({
      'POST /addresses/': {
        body: {
          object_id: 'addr_1',
          street1: '215 CLAYTON ST',
          street2: '',
          city: 'SAN FRANCISCO',
          state: 'CA',
          zip: '94117-1913',
          country: 'US',
          validation_results: { is_valid: true, messages: [] },
        },
      },
    });
    const res = fakeRes();
    await labels.saveShipFrom({ body: ADDRESS }, res, { env: ENV, transport });
    expect(res.statusCode).toBe(200);
    expect(calls[0].body).toMatchObject({ validate: true, country: 'US', zip: '94117' });
    const saved = updateProfile.mock.calls[0][0].privateData.capeswapShipFrom;
    expect(saved).toMatchObject({
      name: 'Sam Seller',
      street1: '215 CLAYTON ST',
      city: 'SAN FRANCISCO',
      zip: '94117-1913',
    });
    expect(typeof saved.checkedAt).toBe('string');
    const logged = JSON.stringify(console.log.mock.calls); // eslint-disable-line no-console
    expect(logged).toContain('ship-from-saved');
    expect(logged).not.toMatch(/clayton|94117|Sam/i);
  });

  it('catches a bad address and saves nothing', async () => {
    const { updateProfile } = seller();
    const { transport } = fakeShippo({
      'POST /addresses/': {
        body: {
          object_id: 'addr_2',
          validation_results: {
            is_valid: false,
            messages: [{ source: 'USPS', code: 'Address Not Found', text: 'Address not found' }],
          },
        },
      },
    });
    const res = fakeRes();
    await labels.saveShipFrom({ body: { ...ADDRESS, street1: '1 Nowhere Lane' } }, res, {
      env: ENV,
      transport,
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({ ok: false, reason: 'address-not-found' });
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('refuses a form with a missing or non-US field before asking anyone', async () => {
    seller();
    const { transport } = fakeShippo({});
    const res = fakeRes();
    await labels.saveShipFrom({ body: { ...ADDRESS, state: 'ON', zip: 'M5V 2T6' } }, res, {
      env: ENV,
      transport,
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({ reason: 'field', field: 'state' });
    expect(transport).not.toHaveBeenCalled();
  });

  it('says so when the label company does not answer', async () => {
    const { updateProfile } = seller();
    const transport = jest.fn(() => Promise.reject(new Error('offline')));
    const res = fakeRes();
    await labels.saveShipFrom({ body: ADDRESS }, res, { env: ENV, transport });
    expect(res.statusCode).toBe(502);
    expect(res.body).toMatchObject({ reason: 'no-answer' });
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('does not exist while the switch is off, and needs a test key', async () => {
    seller();
    const off = fakeRes();
    await labels.saveShipFrom({ body: ADDRESS }, off, { env: {} });
    expect(off.statusCode).toBe(404);
    const live = fakeRes();
    await labels.saveShipFrom({ body: ADDRESS }, live, {
      env: { ...ENV, SHIPPO_API_TOKEN: 'shippo_live_abc' },
    });
    expect(live.statusCode).toBe(503);
  });
});
