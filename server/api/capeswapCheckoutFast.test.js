/**
 * CapeSwap faster checkout: the address check, with a fake Sharetribe and a fake label company.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { resetLabelsSetupForTests } = require('../api-util/capeswapLabels/setup');
const { addressCheck, differsInAWayThatMatters } = require('./capeswapCheckoutFast');

const TEST_KEY = 'shippo_test_0123456789abcdef';
const ENV = { CHECKOUT_FAST: 'true', SHIPPO_API_TOKEN: TEST_KEY };

const TYPED = {
  street1: '215 clayton street',
  street2: '',
  city: 'San Francisco',
  state: 'CA',
  zip: '94117',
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

// A fake label company that answers the address check
const fakeShippo = answer => {
  const calls = [];
  const transport = jest.fn(async (url, options = {}) => {
    calls.push({
      url,
      body: options.body ? JSON.parse(options.body) : null,
      headers: options.headers || {},
    });
    if (answer instanceof Error) {
      throw answer;
    }
    const status = answer.status || 200;
    return { ok: status < 400, status, json: async () => answer.body };
  });
  return { transport, calls };
};

let buyer = 0;
beforeEach(() => {
  resetLabelsSetupForTests();
  requireUser.mockReset();
  buyer += 1;
  requireUser.mockResolvedValue({ userId: `buyer-${buyer}` });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('the address check', () => {
  it('does not exist while CHECKOUT_FAST is off', async () => {
    const { transport } = fakeShippo({ body: {} });
    const res = fakeRes();
    await addressCheck({ body: TYPED }, res, { env: { SHIPPO_API_TOKEN: TEST_KEY }, transport });
    expect(res.statusCode).toBe(404);
    expect(requireUser).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  it('needs a signed-in buyer', async () => {
    requireUser.mockImplementation(async (req, res) => {
      res.status(401).json({ ok: false, error: 'login' });
      return null;
    });
    const { transport } = fakeShippo({ body: {} });
    const res = fakeRes();
    await addressCheck({ body: TYPED }, res, { env: ENV, transport });
    expect(res.statusCode).toBe(401);
    expect(transport).not.toHaveBeenCalled();
  });

  it('refuses an address with too little to check', async () => {
    const { transport } = fakeShippo({ body: {} });
    const res = fakeRes();
    await addressCheck({ body: { street1: '215 clayton st' } }, res, { env: ENV, transport });
    expect(res.statusCode).toBe(400);
    expect(transport).not.toHaveBeenCalled();
  });

  it('skips the check without the label company key, and with a live key', async () => {
    const { transport } = fakeShippo({ body: {} });
    const noKey = fakeRes();
    await addressCheck({ body: TYPED }, noKey, { env: { CHECKOUT_FAST: 'true' }, transport });
    expect(noKey.body).toEqual({ ok: true, checked: false });

    const liveKey = fakeRes();
    await addressCheck({ body: TYPED }, liveKey, {
      env: { CHECKOUT_FAST: 'true', SHIPPO_API_TOKEN: 'shippo_live_abc123' },
      transport,
    });
    expect(liveKey.body).toEqual({ ok: true, checked: false });
    expect(transport).not.toHaveBeenCalled();
  });

  it('sends only the address, as a US address, never the name or the phone', async () => {
    const { transport, calls } = fakeShippo({
      body: { ...TYPED, validation_results: { is_valid: true } },
    });
    const res = fakeRes();
    await addressCheck({ body: { ...TYPED, name: 'Bea Buyer', phone: '4155550100' } }, res, {
      env: ENV,
      transport,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.goshippo.com/addresses/');
    expect(calls[0].body).toEqual({ ...TYPED, country: 'US', validate: true });
    expect(JSON.stringify(res.body)).not.toContain(TEST_KEY);
  });

  it('says nothing when the carrier only shortens words or adds ZIP+4', async () => {
    const { transport } = fakeShippo({
      body: {
        street1: '215 CLAYTON ST',
        street2: '',
        city: 'SAN FRANCISCO',
        state: 'CA',
        zip: '94117-1913',
        validation_results: { is_valid: true },
      },
    });
    const res = fakeRes();
    await addressCheck({ body: TYPED }, res, { env: ENV, transport });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, checked: true, valid: true, suggestion: null });
  });

  it('suggests the corrected address when it really differs', async () => {
    const { transport } = fakeShippo({
      body: {
        street1: '215 CLAYTON ST',
        street2: '',
        city: 'SAN FRANCISCO',
        state: 'CA',
        zip: '94117-1913',
        validation_results: { is_valid: true },
      },
    });
    const res = fakeRes();
    await addressCheck({ body: { ...TYPED, street1: '215 claytn st', zip: '94118' } }, res, {
      env: ENV,
      transport,
    });
    expect(res.body).toEqual({
      ok: true,
      checked: true,
      valid: true,
      suggestion: {
        street1: '215 CLAYTON ST',
        street2: '',
        city: 'SAN FRANCISCO',
        state: 'CA',
        zip: '94117-1913',
      },
    });
  });

  it('says so when the label company does not know the address', async () => {
    const { transport } = fakeShippo({
      body: { ...TYPED, validation_results: { is_valid: false, messages: [] } },
    });
    const res = fakeRes();
    await addressCheck({ body: TYPED }, res, { env: ENV, transport });
    expect(res.body).toEqual({ ok: true, checked: true, valid: false, suggestion: null });
  });

  it('never stops checkout when the label company fails, and logs no address', async () => {
    const { transport } = fakeShippo({ status: 500, body: {} });
    const res = fakeRes();
    await addressCheck({ body: TYPED }, res, { env: ENV, transport });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, checked: false });
    const logged = console.log.mock.calls.map(c => `${c[0]}`).join('\n'); // eslint-disable-line no-console
    expect(logged).toContain('address-check-skipped');
    expect(logged.toLowerCase()).not.toContain('clayton');
    expect(logged).not.toContain(TEST_KEY);
  });
});

describe('a difference that matters', () => {
  const written = {
    street1: '1 MAIN ST',
    street2: 'APT 4',
    city: 'OAKLAND',
    state: 'CA',
    zip: '94607-1234',
  };

  it('ignores capitals, shortened words, punctuation and ZIP+4', () => {
    expect(
      differsInAWayThatMatters(
        {
          street1: '1 Main Street',
          street2: 'Apartment #4',
          city: 'Oakland',
          state: 'ca',
          zip: '94607',
        },
        written
      )
    ).toBe(false);
  });

  it('ignores a state the buyer left empty', () => {
    expect(
      differsInAWayThatMatters(
        { street1: '1 main st', street2: 'apt 4', city: 'oakland', state: '', zip: '94607' },
        written
      )
    ).toBe(false);
  });

  it('sees another street, city, state or ZIP code', () => {
    const typed = {
      street1: '1 main st',
      street2: 'apt 4',
      city: 'oakland',
      state: 'ca',
      zip: '94607',
    };
    expect(differsInAWayThatMatters({ ...typed, street1: '1 mane st' }, written)).toBe(true);
    expect(differsInAWayThatMatters({ ...typed, city: 'berkeley' }, written)).toBe(true);
    expect(differsInAWayThatMatters({ ...typed, state: 'nv' }, written)).toBe(true);
    expect(differsInAWayThatMatters({ ...typed, zip: '94608' }, written)).toBe(true);
    expect(differsInAWayThatMatters({ ...typed, street2: '' }, written)).toBe(true);
  });
});
