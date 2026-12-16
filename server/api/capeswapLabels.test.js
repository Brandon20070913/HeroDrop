/**
 * CapeSwap labels: the server addresses, with a fake Sharetribe and a fake label company.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { isLabelsOn, resetLabelsSetupForTests } = require('../api-util/capeswapLabels/setup');
const configLabels = require('../../src/config/configCapeSwapLabels');
const labels = require('./capeswapLabels');

// Builds 1 to 6 were written with seller accounts on. The setting has been off since
// December 15, 2026, and the last section tests that.
const ACCOUNTS_SETTING = configLabels.sellerAccounts;
beforeAll(() => {
  configLabels.sellerAccounts = true;
});
afterAll(() => {
  configLabels.sellerAccounts = ACCOUNTS_SETTING;
});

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
  phone: '(415) 555-0100',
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

    // The phone is required (carriers need it to make a label)
    const noPhone = fakeRes();
    await labels.saveShipFrom({ body: { ...ADDRESS, phone: '' } }, noPhone, { env: ENV, transport });
    expect(noPhone.statusCode).toBe(400);
    expect(noPhone.body).toMatchObject({ reason: 'field', field: 'phone' });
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

// ---------------------------------------------------------------------------------------------
// Build 3

const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const { clearCarrierCacheForTests } = require('../api-util/capeswapLabels/rates');

const TX = '00000000-0000-4000-8000-0000000000f1';
const SELLER = '00000000-0000-4000-8000-0000000000a1';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const LISTING = '00000000-0000-4000-8000-0000000000d1';
const SHIP_FROM = {
  name: 'Sam Seller',
  street1: '215 CLAYTON ST',
  street2: '',
  city: 'SAN FRANCISCO',
  state: 'CA',
  zip: '94117',
  phone: '4155550100',
  checkedAt: '2026-12-15T10:00:00.000Z',
};

// A paid order, as the Integration API answers it (plain string ids)
const paidOrder = ({
  cents = 4500,
  metadata = {},
  last = 'transition/confirm-payment',
  country = 'US',
  seller = SELLER,
} = {}) => ({
  id: TX,
  type: 'transaction',
  attributes: {
    processName: 'default-purchase',
    lastTransition: last,
    metadata,
    protectedData: {
      deliveryMethod: 'shipping',
      shippingDetails: {
        name: 'Bea Buyer',
        phoneNumber: '512-555-0199',
        address: {
          line1: '1 Congress Ave',
          line2: 'Apt 4',
          city: 'Austin',
          state: 'TX',
          postalCode: '78701',
          country,
        },
      },
    },
    lineItems: [
      { code: 'line-item/item', lineTotal: { amount: cents, currency: 'USD' } },
      { code: 'line-item/shipping-fee', lineTotal: { amount: 900, currency: 'USD' } },
    ],
  },
  relationships: {
    provider: { data: { id: seller, type: 'user' } },
    customer: { data: { id: BUYER, type: 'user' } },
    listing: { data: { id: LISTING, type: 'listing' } },
  },
});

const sharetribe = (tx, { listingPublicData = {}, failListingSave = false } = {}) => {
  const posts = [];
  const client = {
    get: jest.fn(async () => ({
      data: tx,
      included: [
        {
          id: LISTING,
          type: 'listing',
          attributes: { title: 'Hot Toys Iron Man', publicData: listingPublicData },
        },
      ],
    })),
    post: jest.fn(async (path, body) => {
      if (failListingSave && path === 'listings/update') {
        throw Object.assign(new Error('refused'), { status: 409 });
      }
      posts.push([path, body]);
      return { data: {} };
    }),
  };
  setIntegrationClientForTests(client);
  return { posts, client };
};

// Build 6: a seller's hidden label account, sealed with the server secret
const { sealOf } = require('../api-util/capeswapLabels/sellerAccounts');
const SELLER_ACCOUNT = 'acct_seller_0001';
const sealedAccount = (userId, id = SELLER_ACCOUNT) => ({
  capeswapLabelAccount: { id, seal: sealOf(ENV, userId, id), carriers: ['usps', 'ups'] },
});

const signedIn = ({
  userId = SELLER,
  isAdmin = false,
  shipFrom = SHIP_FROM,
  account = sealedAccount(userId),
  updateProfile = jest.fn(() => Promise.resolve({})),
} = {}) =>
  requireUser.mockResolvedValue({
    userId,
    isAdmin,
    user: {
      id: { uuid: userId },
      attributes: {
        email: 'sam@example.com',
        profile: {
          firstName: 'Sam',
          lastName: 'Seller',
          displayName: 'Sam S',
          privateData: {
            ...(shipFrom ? { capeswapShipFrom: shipFrom } : {}),
            ...(account || {}),
          },
        },
      },
    },
    sdk: { currentUser: { updateProfile } },
  });

// A fake label company that also sees the query (carrier=usps)
const labelCompany = (overrides = {}) => {
  const calls = [];
  const routes = {
    'GET /carrier_accounts/': url => ({
      body: {
        results:
          url.searchParams.get('carrier') === 'usps'
            ? [{ object_id: 'ca_usps', carrier: 'usps', active: true }]
            : [{ object_id: 'ca_ups', carrier: 'ups', active: true }],
      },
    }),
    'POST /shipments/': () => ({
      body: {
        object_id: 'shp_1',
        test: true,
        address_to: { validation_results: { is_valid: true } },
        rates: [
          {
            object_id: 'rate_ups_ground',
            provider: 'UPS',
            amount: '12.10',
            currency: 'USD',
            servicelevel: { name: 'Ground', token: 'ups_ground' },
            estimated_days: 4,
            test: true,
          },
          {
            object_id: 'rate_usps_priority',
            provider: 'USPS',
            amount: '8.45',
            currency: 'USD',
            servicelevel: { name: 'Priority Mail', token: 'usps_priority' },
            estimated_days: 2,
            duration_terms: 'Delivery in 1 to 3 days.',
            test: true,
          },
          {
            object_id: 'rate_fedex',
            provider: 'FedEx',
            amount: '7.00',
            currency: 'USD',
            servicelevel: { name: 'Ground' },
            test: true,
          },
        ],
      },
    }),
    'GET /rates/rate_usps_priority': () => ({
      body: {
        object_id: 'rate_usps_priority',
        shipment: 'shp_1',
        provider: 'USPS',
        amount: '8.45',
        currency: 'USD',
        servicelevel: { name: 'Priority Mail', token: 'usps_priority' },
        test: true,
      },
    }),
    'GET /shipments/shp_1': () => ({
      body: { object_id: 'shp_1', metadata: `capeswap-order:${TX}` },
    }),
    'POST /transactions/': () => ({
      body: {
        object_id: 'lbl_1',
        status: 'SUCCESS',
        tracking_number: '9400100000000000000000',
        label_url: 'https://deliver.example.com/label.pdf?Signature=abc',
        test: true,
      },
    }),
    'GET /transactions/lbl_1': () => ({
      body: {
        object_id: 'lbl_1',
        label_url: 'https://deliver.example.com/label.pdf?Signature=fresh',
      },
    }),
    ...overrides,
  };
  const transport = jest.fn(async (address, options = {}) => {
    const url = new URL(address);
    if (url.hostname === 'deliver.example.com') {
      calls.push({ key: `FILE ${url.pathname}`, headers: options.headers || {} });
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/pdf' },
        arrayBuffer: async () => Buffer.from('%PDF-1.4 test label'),
      };
    }
    const key = `${options.method || 'GET'} ${url.pathname}`;
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ key, body, headers: options.headers || {} });
    const route = routes[key];
    const answer = route ? route(url, body) : null;
    if (!answer) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    const status = answer.status || 200;
    return { ok: status < 400, status, json: async () => answer.body };
  });
  return { transport, calls };
};

const BOX = { lengthIn: '12', widthIn: '9', heightIn: '2', weightLb: '1.5' };

const fileRes = () => {
  const res = fakeRes();
  res.headers = {};
  res.removed = [];
  res.set = values => {
    Object.assign(res.headers, typeof values === 'object' ? values : {});
    return res;
  };
  res.type = t => {
    res.headers['Content-Type'] = t;
    return res;
  };
  res.removeHeader = name => res.removed.push(name);
  res.send = body => {
    res.body = body;
    return res;
  };
  return res;
};

describe('Build 3: prices, buying the label, the label file', () => {
  beforeEach(() => clearCarrierCacheForTests());
  afterEach(() => setIntegrationClientForTests(null));

  it('shows USPS and UPS prices only, cheapest first, for the box the seller typed', async () => {
    sharetribe(paidOrder());
    signedIn();
    const { transport, calls } = labelCompany();
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });

    expect(res.statusCode).toBe(200);
    expect(res.body.rates).toEqual([
      expect.objectContaining({
        rateId: 'rate_usps_priority',
        carrier: 'usps',
        service: 'Priority Mail',
        amountCents: 845,
        days: 2,
      }),
      expect.objectContaining({
        rateId: 'rate_ups_ground',
        carrier: 'ups',
        service: 'Ground',
        amountCents: 1210,
        days: 4,
      }),
    ]);
    const shipment = calls.find(c => c.key === 'POST /shipments/').body;
    expect(shipment.carrier_accounts).toEqual(['ca_usps', 'ca_ups']);
    expect(shipment.parcels[0]).toEqual({
      length: '12',
      width: '9',
      height: '2',
      distance_unit: 'in',
      weight: '1.5',
      mass_unit: 'lb',
    });
    expect(shipment.address_to).toMatchObject({
      street1: '1 Congress Ave',
      zip: '78701',
      country: 'US',
    });
    expect(shipment.address_from).toMatchObject({ street1: '215 CLAYTON ST', zip: '94117' });
    // USPS refuses a sender with no phone and email: the Ship from phone and the account email
    expect(shipment.address_from).toMatchObject({
      phone: '4155550100',
      email: 'sam@example.com',
    });
    expect(shipment.metadata).toBe(`capeswap-order:${TX}`);
    // No address, name, phone or email in the log
    expect(JSON.stringify(console.log.mock.calls)).not.toMatch(/Congress|Clayton|Bea|Sam|4155550100/i); // eslint-disable-line no-console
  });

  it('picks the cheapest price that fits as "Our pick", with what the buyer paid for shipping', async () => {
    const SELLER_PICK = '00000000-0000-4000-8000-0000000000a9';
    sharetribe(paidOrder({ seller: SELLER_PICK }));
    signedIn({ userId: SELLER_PICK });
    const { transport } = labelCompany();
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });

    expect(res.statusCode).toBe(200);
    // USPS Priority Mail, $8.45, is cheaper than UPS Ground, $12.10 (FedEx isn't offered)
    expect(res.body.pickId).toBe('rate_usps_priority');
    // The order's shipping line: $9.00
    expect(res.body.buyerPaidCents).toBe(900);
  });

  it('never makes USPS Media Mail "Our pick", but still offers it', async () => {
    const SELLER_MEDIA = '00000000-0000-4000-8000-0000000000ad';
    sharetribe(paidOrder({ seller: SELLER_MEDIA }));
    signedIn({ userId: SELLER_MEDIA });
    const rateOf = (id, provider, amount, name, token, days) => ({
      object_id: id,
      provider,
      amount,
      currency: 'USD',
      servicelevel: { name, token },
      estimated_days: days,
      test: true,
    });
    const { transport } = labelCompany({
      'POST /shipments/': () => ({
        body: {
          object_id: 'shp_1',
          test: true,
          address_to: { validation_results: { is_valid: true } },
          rates: [
            rateOf('rate_media', 'USPS', '4.10', 'Media Mail', 'usps_media_mail', 6),
            rateOf('rate_ground', 'USPS', '6.95', 'Ground Advantage', 'usps_ground_advantage', 4),
            rateOf('rate_ups', 'UPS', '12.10', 'Ground', 'ups_ground', 4),
          ],
        },
      }),
    });
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });

    expect(res.statusCode).toBe(200);
    expect(res.body.rates.map(r => r.rateId)).toContain('rate_media');
    expect(res.body.pickId).toBe('rate_ground');
  });

  it('saves the box on a listing that has none, only the box and only once', async () => {
    const SELLER_BOX = '00000000-0000-4000-8000-0000000000aa';
    const { posts } = sharetribe(paidOrder({ seller: SELLER_BOX }));
    signedIn({ userId: SELLER_BOX });
    const { transport } = labelCompany();
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });

    expect(res.statusCode).toBe(200);
    expect(res.body.boxSaved).toBe(true);
    expect(posts).toEqual([
      [
        'listings/update',
        {
          id: LISTING,
          publicData: { boxLengthIn: 12, boxWidthIn: 9, boxHeightIn: 2, boxWeightLb: 1.5 },
        },
      ],
    ]);
  });

  it('keeps the box of a listing that has one: a changed box is for this label only', async () => {
    const SELLER_KEEP = '00000000-0000-4000-8000-0000000000ab';
    const { posts } = sharetribe(paidOrder({ seller: SELLER_KEEP }), {
      listingPublicData: { boxLengthIn: 10, boxWidthIn: 8, boxHeightIn: 4, boxWeightLb: 2 },
    });
    signedIn({ userId: SELLER_KEEP });
    const { transport, calls } = labelCompany();
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });

    expect(res.statusCode).toBe(200);
    expect(res.body.boxSaved).toBe(false);
    expect(posts).toEqual([]);
    // The prices are for the box the seller sent
    expect(calls.find(c => c.key === 'POST /shipments/').body.parcels[0]).toMatchObject({
      length: '12',
      weight: '1.5',
    });
  });

  it('still shows the prices when the box cannot be saved on the listing', async () => {
    const SELLER_FAIL = '00000000-0000-4000-8000-0000000000ac';
    sharetribe(paidOrder({ seller: SELLER_FAIL }), { failListingSave: true });
    signedIn({ userId: SELLER_FAIL });
    const { transport } = labelCompany();
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });

    expect(res.statusCode).toBe(200);
    expect(res.body.rates).toHaveLength(2);
    expect(res.body.boxSaved).toBe(false);
  });

  it('buys a test label and saves the tracking number and cost on the order, nothing else', async () => {
    const { posts } = sharetribe(paidOrder());
    signedIn();
    const { transport, calls } = labelCompany();
    const res = fakeRes();
    await labels.buy({ body: { transactionId: TX, rateId: 'rate_usps_priority' } }, res, {
      env: ENV,
      transport,
      now: new Date('2026-12-15T20:00:00Z'),
    });

    expect(res.statusCode).toBe(200);
    expect(calls.find(c => c.key === 'POST /transactions/').body).toMatchObject({
      rate: 'rate_usps_priority',
      label_file_type: 'PDF',
      async: false,
    });
    // Saved on the order's metadata, and that is the only thing written
    expect(posts).toEqual([
      [
        'transactions/update_metadata',
        {
          id: TX,
          metadata: {
            capeswapLabel: {
              labelId: 'lbl_1',
              carrier: 'usps',
              service: 'Priority Mail',
              trackingNumber: '9400100000000000000000',
              costCents: 845,
              currency: 'USD',
              boughtAt: '2026-12-15T20:00:00.000Z',
              test: true,
              extras: null,
              account: SELLER_ACCOUNT,
            },
          },
        },
      ],
    ]);
    // The label file's link is never saved or sent to the browser
    expect(JSON.stringify(posts)).not.toContain('deliver.example.com');
    expect(JSON.stringify(res.body)).not.toContain('deliver.example.com');
    // No order step (no transition) and nothing about money
    expect(posts.some(([path]) => path.includes('transition'))).toBe(false);
  });

  it('refuses a price that was made for another order', async () => {
    const { posts } = sharetribe(paidOrder());
    signedIn();
    const { transport, calls } = labelCompany({
      'GET /shipments/shp_1': () => ({
        body: { object_id: 'shp_1', metadata: 'capeswap-order:someone-else' },
      }),
    });
    const res = fakeRes();
    await labels.buy({ body: { transactionId: TX, rateId: 'rate_usps_priority' } }, res, {
      env: ENV,
      transport,
    });
    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({ reason: 'rate-gone' });
    expect(calls.some(c => c.key === 'POST /transactions/')).toBe(false);
    expect(posts).toEqual([]);
  });

  it('says so when the carrier refuses the label, and saves nothing', async () => {
    const { posts } = sharetribe(paidOrder());
    signedIn();
    const { transport } = labelCompany({
      'POST /transactions/': () => ({
        body: { object_id: 'lbl_x', status: 'ERROR', messages: [{ text: 'bad' }], test: true },
      }),
    });
    const res = fakeRes();
    await labels.buy({ body: { transactionId: TX, rateId: 'rate_usps_priority' } }, res, {
      env: ENV,
      transport,
    });
    expect(res.body).toMatchObject({ reason: 'label-refused' });
    expect(posts).toEqual([]);
  });

  it('gives clear reasons: bad buyer address, no prices, no answer, no Ship from', async () => {
    sharetribe(paidOrder());
    signedIn();
    const bad = labelCompany({
      'POST /shipments/': () => ({
        body: {
          object_id: 'shp_2',
          test: true,
          address_to: { validation_results: { is_valid: false } },
          rates: [],
        },
      }),
    });
    const badRes = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, badRes, {
      env: ENV,
      transport: bad.transport,
    });
    expect(badRes.body).toMatchObject({ reason: 'buyer-address' });

    const none = labelCompany({
      'POST /shipments/': () => ({ body: { object_id: 'shp_3', test: true, rates: [] } }),
    });
    const noneRes = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, noneRes, {
      env: ENV,
      transport: none.transport,
    });
    expect(noneRes.body).toMatchObject({ reason: 'no-rates' });

    clearCarrierCacheForTests();
    const silentRes = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, silentRes, {
      env: ENV,
      transport: jest.fn(() => Promise.reject(new Error('offline'))),
    });
    expect(silentRes.statusCode).toBe(502);
    expect(silentRes.body).toMatchObject({ reason: 'no-answer' });

    signedIn({ shipFrom: null });
    const noFrom = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, noFrom, {
      env: ENV,
      transport: none.transport,
    });
    expect(noFrom.body).toMatchObject({ reason: 'no-ship-from' });
  });

  it('asks for a phone first when the Ship from address was saved without one', async () => {
    // Its own seller, so the per-seller limit on prices isn't shared with the tests around it
    const SELLER_NO_PHONE = '00000000-0000-4000-8000-0000000000a8';
    sharetribe(paidOrder({ seller: SELLER_NO_PHONE }));
    signedIn({ userId: SELLER_NO_PHONE, shipFrom: { ...SHIP_FROM, phone: '' } });
    const { transport, calls } = labelCompany();
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });
    expect(res.statusCode).toBe(409);
    expect(res.body).toMatchObject({ ok: false, error: 'conflict', reason: 'no-ship-from-phone' });
    // No paid call: nothing was asked of the label company
    expect(calls.filter(c => c.key === 'POST /shipments/')).toEqual([]);
  });

  it('turns a refused box or address into "no prices", and a refused label into "nothing bought"', async () => {
    const { posts } = sharetribe(paidOrder());
    signedIn();
    const turnedDown = labelCompany({
      'POST /shipments/': () => ({ status: 400, body: { detail: 'bad' } }),
      'POST /transactions/': () => ({ status: 400, body: { detail: 'bad' } }),
    });
    const ratesRes = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, ratesRes, {
      env: ENV,
      transport: turnedDown.transport,
    });
    expect(ratesRes.body).toMatchObject({ reason: 'no-rates' });

    const buyRes = fakeRes();
    await labels.buy({ body: { transactionId: TX, rateId: 'rate_usps_priority' } }, buyRes, {
      env: ENV,
      transport: turnedDown.transport,
    });
    expect(buyRes.body).toMatchObject({ reason: 'label-refused' });
    expect(posts).toEqual([]);
  });

  it('only for the seller of a paid, not yet shipped US order without a label', async () => {
    const { transport } = labelCompany();
    const tries = [
      [paidOrder({ seller: 'someone-else' }), 404, null],
      [paidOrder({ last: 'transition/mark-delivered' }), 409, 'not-open'],
      [paidOrder({ country: 'CA' }), 409, 'not-us'],
      [
        paidOrder({
          metadata: { capeswapLabel: { labelId: 'l', carrier: 'usps', trackingNumber: '1' } },
        }),
        409,
        'has-label',
      ],
    ];
    for (const [tx, status, reason] of tries) {
      sharetribe(tx);
      signedIn();
      const res = fakeRes();
      await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });
      expect(res.statusCode).toBe(status);
      if (reason) {
        expect(res.body.reason).toBe(reason);
      }
    }
    expect(transport).not.toHaveBeenCalled();
  });

  it('refuses a box that is too big or empty before asking for prices', async () => {
    sharetribe(paidOrder());
    signedIn();
    const { transport } = labelCompany();
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX, weightLb: '151' } }, res, {
      env: ENV,
      transport,
    });
    expect(res.body).toMatchObject({ reason: 'field', field: 'weightLb' });
    expect(transport).not.toHaveBeenCalled();
  });

  const LABELED = paidOrder({
    last: 'transition/mark-delivered',
    metadata: {
      capeswapLabel: {
        labelId: 'lbl_1',
        carrier: 'usps',
        trackingNumber: '9400100000000000000000',
      },
    },
  });

  it('opens the label file for the seller, fetched fresh and never with the key', async () => {
    sharetribe(LABELED);
    signedIn();
    const { transport, calls } = labelCompany();
    const res = fileRes();
    await labels.file({ query: { transactionId: TX } }, res, { env: ENV, transport });
    expect(res.statusCode).toBe(200);
    expect(res.headers['Content-Type']).toBe('application/pdf');
    expect(res.headers['Cache-Control']).toBe('private, no-store');
    expect(`${res.body}`).toContain('%PDF');
    const fileCall = calls.find(c => c.key.startsWith('FILE'));
    expect(fileCall.headers.Authorization).toBeUndefined();
  });

  it('opens the label file for an admin, but never for the buyer', async () => {
    sharetribe(LABELED);
    const { transport } = labelCompany();
    signedIn({ userId: 'admin-1', isAdmin: true });
    const adminRes = fileRes();
    await labels.file({ query: { transactionId: TX } }, adminRes, { env: ENV, transport });
    expect(adminRes.statusCode).toBe(200);

    signedIn({ userId: BUYER });
    const buyerRes = fileRes();
    await labels.file({ query: { transactionId: TX } }, buyerRes, { env: ENV, transport });
    expect(buyerRes.statusCode).toBe(404);
    expect(`${buyerRes.body}`).not.toContain('%PDF');
  });
});

// ---------------------------------------------------------------------------------------------
// Build 4

// Its own seller, so these tests don't share Build 3's per-minute limits
const SELLER_4 = '00000000-0000-4000-8000-0000000000a4';

describe('Build 4: over $500, signature and insurance for the full item price', () => {
  beforeEach(() => clearCarrierCacheForTests());
  afterEach(() => setIntegrationClientForTests(null));

  const rate = (id, shipment, provider, amount, token, name) => ({
    object_id: id,
    shipment,
    provider,
    amount,
    currency: 'USD',
    servicelevel: { name, token },
    estimated_days: 2,
    test: true,
  });

  // Plain, with a signature, and with a signature and insurance: USPS Priority gets dearer with
  // each; UPS Ground doesn't change with the signature (so it isn't offered)
  const pricedByExtras = (extraOverrides = {}) =>
    labelCompany({
      'POST /shipments/': (url, body) => {
        const kind = body.extra?.insurance
          ? 'full'
          : body.extra?.signature_confirmation
          ? 'sig'
          : 'plain';
        const usps = { plain: '8.45', sig: '12.40', full: '21.50' }[kind];
        const ups = { plain: '12.10', sig: '12.10', full: '18.00' }[kind];
        return {
          body: {
            object_id: `shp_${kind}`,
            test: true,
            rates: [
              rate(
                `rate_usps_${kind}`,
                `shp_${kind}`,
                'USPS',
                usps,
                'usps_priority',
                'Priority Mail'
              ),
              rate(`rate_ups_${kind}`, `shp_${kind}`, 'UPS', ups, 'ups_ground', 'Ground'),
            ],
          },
        };
      },
      'GET /rates/rate_usps_full': () => ({
        body: rate('rate_usps_full', 'shp_full', 'USPS', '21.50', 'usps_priority', 'Priority Mail'),
      }),
      'GET /rates/rate_usps_plain': () => ({
        body: rate(
          'rate_usps_plain',
          'shp_plain',
          'USPS',
          '8.45',
          'usps_priority',
          'Priority Mail'
        ),
      }),
      'GET /shipments/shp_full': () => ({
        body: {
          object_id: 'shp_full',
          metadata: `capeswap-order:${TX}`,
          extra: {
            signature_confirmation: 'STANDARD',
            insurance: { amount: '650.00', currency: 'USD', content: 'Hot Toys Iron Man' },
          },
        },
      }),
      'GET /shipments/shp_plain': () => ({
        body: { object_id: 'shp_plain', metadata: `capeswap-order:${TX}`, extra: {} },
      }),
      ...extraOverrides,
    });

  it('shows only signature prices, insured for the full item price, with what each adds', async () => {
    sharetribe(paidOrder({ cents: 65000, seller: SELLER_4 }));
    signedIn({ userId: SELLER_4 });
    const { transport, calls } = pricedByExtras();
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });

    expect(res.statusCode).toBe(200);
    expect(res.body.extras).toEqual({ signature: 'STANDARD', insuredCents: 65000 });
    // Our pick has the signature and the full insurance too
    expect(res.body.pickId).toBe('rate_usps_full');
    expect(res.body.rates).toEqual([
      expect.objectContaining({
        rateId: 'rate_usps_full',
        carrier: 'usps',
        amountCents: 2150,
        baseCents: 845,
        signatureCents: 395,
        insuranceCents: 910,
        insuredCents: 65000,
      }),
    ]);
    const shipments = calls
      .filter(c => c.key === 'POST /shipments/')
      .map(c => c.body.extra || null);
    expect(shipments).toEqual([
      null,
      { signature_confirmation: 'STANDARD' },
      {
        signature_confirmation: 'STANDARD',
        insurance: { amount: '650.00', currency: 'USD', content: 'Hot Toys Iron Man' },
      },
    ]);
  });

  it('saves the signature and insurance with the label', async () => {
    const { posts } = sharetribe(paidOrder({ cents: 65000, seller: SELLER_4 }));
    signedIn({ userId: SELLER_4 });
    const { transport } = pricedByExtras();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, fakeRes(), { env: ENV, transport });
    const res = fakeRes();
    await labels.buy({ body: { transactionId: TX, rateId: 'rate_usps_full' } }, res, {
      env: ENV,
      transport,
    });
    expect(res.statusCode).toBe(200);
    // (The prices also saved the box on the listing, which had none)
    const saved = posts.find(([path]) => path === 'transactions/update_metadata');
    expect(saved[1].metadata.capeswapLabel).toMatchObject({
      costCents: 2150,
      extras: {
        signature: 'STANDARD',
        insuredCents: 65000,
        signatureCents: 395,
        insuranceCents: 910,
      },
    });
  });

  it('refuses a price without the signature and insurance, and buys nothing', async () => {
    const { posts } = sharetribe(paidOrder({ cents: 65000, seller: SELLER_4 }));
    signedIn({ userId: SELLER_4 });
    const { transport, calls } = pricedByExtras();
    const res = fakeRes();
    await labels.buy({ body: { transactionId: TX, rateId: 'rate_usps_plain' } }, res, {
      env: ENV,
      transport,
    });
    expect(res.body).toMatchObject({ reason: 'extras-missing' });
    expect(calls.some(c => c.key === 'POST /transactions/')).toBe(false);
    expect(posts).toEqual([]);
  });

  it('says so when no service has both', async () => {
    sharetribe(paidOrder({ cents: 65000, seller: SELLER_4 }));
    signedIn({ userId: SELLER_4 });
    const { transport } = labelCompany();
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });
    expect(res.body).toMatchObject({ reason: 'no-signature-rates' });
  });

  it('keeps $500 exactly as an ordinary order', async () => {
    sharetribe(paidOrder({ cents: 50000, seller: SELLER_4 }));
    signedIn({ userId: SELLER_4 });
    const { transport, calls } = labelCompany();
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });
    expect(res.body.extras).toBe(null);
    expect(calls.filter(c => c.key === 'POST /shipments/')).toHaveLength(1);
  });

  it('offers no label for an item worth more than $10,000, before asking anything', async () => {
    sharetribe(paidOrder({ cents: 1250000, seller: SELLER_4 }));
    signedIn({ userId: SELLER_4 });
    const { transport } = labelCompany();
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });
    expect(res.body).toMatchObject({ reason: 'too-valuable' });
    expect(transport).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------
// Build 5

const labelsWebhook = require('./capeswapLabelsWebhook');

describe('Build 5: tracking status, saved on the order, never an order step', () => {
  beforeEach(() => clearCarrierCacheForTests());
  afterEach(() => setIntegrationClientForTests(null));

  // Their own people, so these tests don't share the earlier per-minute limits
  const SELLER_5 = '00000000-0000-4000-8000-0000000000a5';
  const LABEL = {
    labelId: 'lbl_1',
    carrier: 'usps',
    service: 'Priority Mail',
    trackingNumber: '9400100000000000000000',
    costCents: 845,
    currency: 'USD',
    test: true,
  };
  const shipped = (metadata = {}) =>
    paidOrder({
      seller: SELLER_5,
      last: 'transition/mark-delivered',
      metadata: { capeswapLabel: LABEL, ...metadata },
    });
  const NOW = new Date('2026-12-18T20:00:00Z');
  const WEBHOOK_ENV = { ...ENV, CAPESWAP_LABELS_WEBHOOK_TOKEN: 'a'.repeat(32) };

  const carrierSays = (status, statusDate) =>
    labelCompany({
      'GET /tracks/usps/9400100000000000000000': () => ({
        body: {
          carrier: 'usps',
          tracking_number: '9400100000000000000000',
          tracking_status: {
            status,
            status_date: statusDate,
            status_details: 'Arrived at the post office in Austin, TX 78701',
            location: { city: 'Austin', state: 'TX', zip: '78701', country: 'US' },
          },
        },
      }),
      'POST /tracks/': (url, body) => ({
        body: {
          carrier: body.carrier,
          tracking_number: body.tracking_number,
          tracking_status: {
            status: body.tracking_number.replace('SHIPPO_', ''),
            status_date: '2026-12-18T19:00:00Z',
          },
        },
      }),
    });

  it('lets the buyer check for an update and saves only the status and its date', async () => {
    const { posts } = sharetribe(shipped());
    signedIn({ userId: BUYER });
    const { transport } = carrierSays('TRANSIT', '2026-12-17T09:30:00Z');
    const res = fakeRes();
    await labels.checkTracking({ body: { transactionId: TX } }, res, {
      env: ENV,
      transport,
      now: NOW,
    });
    expect(res.statusCode).toBe(200);
    const saved = {
      status: 'TRANSIT',
      statusDate: '2026-12-17T09:30:00.000Z',
      deliveredAt: null,
      updatedAt: '2026-12-18T20:00:00.000Z',
    };
    expect(res.body.tracking).toEqual(saved);
    expect(posts).toEqual([
      ['transactions/update_metadata', { id: TX, metadata: { capeswapLabelTracking: saved } }],
    ]);
    // No places, no addresses kept or logged
    expect(JSON.stringify(posts)).not.toMatch(/Austin|78701/);
    expect(JSON.stringify(console.log.mock.calls)).not.toMatch(/Austin|78701|9400/); // eslint-disable-line no-console
  });

  it('saves the delivered date, and never starts an order step or a payout', async () => {
    const { posts, client } = sharetribe(shipped());
    signedIn({ userId: SELLER_5 });
    const { transport } = carrierSays('DELIVERED', '2026-12-18T15:12:00Z');
    const res = fakeRes();
    await labels.checkTracking({ body: { transactionId: TX } }, res, {
      env: ENV,
      transport,
      now: NOW,
    });
    expect(res.body.tracking).toMatchObject({
      status: 'DELIVERED',
      deliveredAt: '2026-12-18T15:12:00.000Z',
    });
    // Only the tracking was written: no transition, nothing about money
    expect(posts.map(([path]) => path)).toEqual(['transactions/update_metadata']);
    expect(Object.keys(posts[0][1].metadata)).toEqual(['capeswapLabelTracking']);
    expect(client.post.mock.calls.some(([path]) => /transition|payout|refund/.test(path))).toBe(
      false
    );
  });

  it('keeps the first delivered date and ignores an older status', async () => {
    const saved = {
      status: 'DELIVERED',
      statusDate: '2026-12-18T15:12:00.000Z',
      deliveredAt: '2026-12-18T15:12:00.000Z',
      updatedAt: '2026-12-18T15:30:00.000Z',
    };
    const { posts } = sharetribe(shipped({ capeswapLabelTracking: saved }));
    signedIn({ userId: SELLER_5 });
    const { transport } = carrierSays('TRANSIT', '2026-12-17T09:30:00Z');
    const res = fakeRes();
    await labels.checkTracking({ body: { transactionId: TX } }, res, {
      env: ENV,
      transport,
      now: NOW,
    });
    expect(res.body.tracking).toEqual({ ...saved, testNumber: null });
    expect(posts).toEqual([]);
  });

  it('asks the label company at most every 2 minutes per order', async () => {
    const saved = {
      status: 'TRANSIT',
      statusDate: '2026-12-17T09:30:00.000Z',
      updatedAt: '2026-12-18T19:59:00.000Z',
    };
    sharetribe(shipped({ capeswapLabelTracking: saved }));
    signedIn({ userId: BUYER });
    const { transport } = carrierSays('DELIVERED', '2026-12-18T15:12:00Z');
    const res = fakeRes();
    await labels.checkTracking({ body: { transactionId: TX } }, res, {
      env: ENV,
      transport,
      now: NOW,
    });
    expect(res.body.tracking.status).toBe('TRANSIT');
    expect(transport).not.toHaveBeenCalled();
  });

  it('is only for the buyer, the seller or an admin', async () => {
    sharetribe(shipped());
    signedIn({ userId: '00000000-0000-4000-8000-0000000000c9' });
    const { transport } = carrierSays('TRANSIT', '2026-12-17T09:30:00Z');
    const res = fakeRes();
    await labels.checkTracking({ body: { transactionId: TX } }, res, { env: ENV, transport });
    expect(res.statusCode).toBe(404);
    expect(transport).not.toHaveBeenCalled();
  });

  it('proves tracking with the label company test numbers (admins, test labels only)', async () => {
    const { posts } = sharetribe(shipped());
    signedIn({ userId: 'admin-5', isAdmin: true });
    const { transport, calls } = carrierSays('TRANSIT', '2026-12-17T09:30:00Z');
    const res = fakeRes();
    await labels.testTracking({ body: { transactionId: TX, status: 'DELIVERED' } }, res, {
      env: ENV,
      transport,
      now: NOW,
    });
    expect(requireUser.mock.calls[requireUser.mock.calls.length - 1][2]).toEqual({ admin: true });
    expect(calls.find(c => c.key === 'POST /tracks/').body).toEqual({
      carrier: 'shippo',
      tracking_number: 'SHIPPO_DELIVERED',
      metadata: `capeswap-order:${TX}`,
    });
    expect(res.body.tracking).toEqual({
      status: 'DELIVERED',
      statusDate: '2026-12-18T19:00:00.000Z',
      deliveredAt: '2026-12-18T19:00:00.000Z',
      updatedAt: '2026-12-18T20:00:00.000Z',
      testNumber: 'SHIPPO_DELIVERED',
    });
    expect(posts.map(([path]) => path)).toEqual(['transactions/update_metadata']);

    // Not for a real (non-test) label
    sharetribe(shipped({ capeswapLabel: { ...LABEL, test: false } }));
    const realRes = fakeRes();
    await labels.testTracking({ body: { transactionId: TX, status: 'DELIVERED' } }, realRes, {
      env: ENV,
      transport,
    });
    expect(realRes.body).toMatchObject({ reason: 'not-test-label' });
  });

  it('asks for tracking updates with the order note when a label is bought', async () => {
    sharetribe(paidOrder({ seller: SELLER_5 }));
    signedIn({ userId: SELLER_5 });
    const { transport, calls } = labelCompany({
      'POST /tracks/': () => ({ body: { tracking_status: { status: 'PRE_TRANSIT' } } }),
    });
    const res = fakeRes();
    await labels.buy({ body: { transactionId: TX, rateId: 'rate_usps_priority' } }, res, {
      env: ENV,
      transport,
    });
    expect(res.statusCode).toBe(200);
    expect(calls.find(c => c.key === 'POST /tracks/').body).toEqual({
      carrier: 'usps',
      tracking_number: '9400100000000000000000',
      metadata: `capeswap-order:${TX}`,
    });
  });

  describe('the tracking address (webhook)', () => {
    const update = (number = '9400100000000000000000', carrier = 'usps', status = 'DELIVERED') => ({
      event: 'track_updated',
      test: true,
      data: {
        carrier,
        tracking_number: number,
        metadata: `capeswap-order:${TX}`,
        tracking_status: { status, status_date: '2026-12-18T15:12:00Z' },
      },
    });

    it('is not there while off or without a token', async () => {
      const res = fakeRes();
      await labelsWebhook.webhook({ query: { token: 'x' }, body: update() }, res, { env: ENV });
      expect(res.statusCode).toBe(404);
      const offRes = fakeRes();
      await labelsWebhook.webhook({ query: { token: 'a'.repeat(32) }, body: update() }, offRes, {
        env: { ...WEBHOOK_ENV, CAPESWAP_LABELS_ENABLED: 'false' },
      });
      expect(offRes.statusCode).toBe(404);
    });

    it('turns away a wrong token, and never logs the token', async () => {
      sharetribe(shipped());
      const { transport } = carrierSays('DELIVERED', '2026-12-18T15:12:00Z');
      const res = fakeRes();
      await labelsWebhook.webhook({ query: { token: 'b'.repeat(32) }, body: update() }, res, {
        env: WEBHOOK_ENV,
        transport,
      });
      expect(res.statusCode).toBe(401);
      expect(transport).not.toHaveBeenCalled();
      expect(JSON.stringify(console.log.mock.calls)).not.toContain('b'.repeat(32)); // eslint-disable-line no-console
    });

    it('answers at once, asks the label company itself, and saves only the status', async () => {
      const { posts } = sharetribe(shipped());
      // The update says DELIVERED; the label company, asked directly, says TRANSIT
      const { transport, calls } = carrierSays('TRANSIT', '2026-12-17T09:30:00Z');
      const res = fakeRes();
      const result = await labelsWebhook.webhook(
        { query: { token: 'a'.repeat(32) }, body: update() },
        res,
        { env: WEBHOOK_ENV, transport, now: NOW }
      );
      expect(res.statusCode).toBe(200);
      expect(result).toBe('saved-TRANSIT');
      expect(calls.map(c => c.key)).toEqual(['GET /tracks/usps/9400100000000000000000']);
      expect(posts).toEqual([
        [
          'transactions/update_metadata',
          {
            id: TX,
            metadata: {
              capeswapLabelTracking: {
                status: 'TRANSIT',
                statusDate: '2026-12-17T09:30:00.000Z',
                deliveredAt: null,
                updatedAt: '2026-12-18T20:00:00.000Z',
              },
            },
          },
        ],
      ]);
    });

    it("ignores a number that isn't the order's label, and updates without an order note", async () => {
      const { posts } = sharetribe(shipped());
      const { transport } = carrierSays('DELIVERED', '2026-12-18T15:12:00Z');
      const other = await labelsWebhook.webhook(
        { query: { token: 'a'.repeat(32) }, body: update('9400111111111111111111') },
        fakeRes(),
        { env: WEBHOOK_ENV, transport }
      );
      expect(other).toBe('ignored-other-number');
      const noNote = update();
      delete noNote.data.metadata;
      const unknown = await labelsWebhook.webhook(
        { query: { token: 'a'.repeat(32) }, body: noNote },
        fakeRes(),
        { env: WEBHOOK_ENV, transport }
      );
      expect(unknown).toBe('ignored-no-order');
      expect(transport).not.toHaveBeenCalled();
      expect(posts).toEqual([]);
    });

    it('follows the admin test number once a test was started', async () => {
      const { posts } = sharetribe(
        shipped({
          capeswapLabelTracking: {
            status: 'TRANSIT',
            statusDate: '2026-12-17T09:30:00.000Z',
            updatedAt: '2026-12-17T09:31:00.000Z',
            testNumber: 'SHIPPO_TRANSIT',
          },
        })
      );
      const { transport } = labelCompany({
        'GET /tracks/shippo/SHIPPO_TRANSIT': () => ({
          body: { tracking_status: { status: 'DELIVERED', status_date: '2026-12-18T15:12:00Z' } },
        }),
      });
      const result = await labelsWebhook.webhook(
        { query: { token: 'a'.repeat(32) }, body: update('SHIPPO_TRANSIT', 'shippo') },
        fakeRes(),
        { env: WEBHOOK_ENV, transport, now: NOW }
      );
      expect(result).toBe('saved-DELIVERED');
      expect(posts[0][1].metadata.capeswapLabelTracking).toMatchObject({
        status: 'DELIVERED',
        deliveredAt: '2026-12-18T15:12:00.000Z',
        testNumber: 'SHIPPO_TRANSIT',
      });
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Build 6

describe('Build 6: a hidden label account per seller', () => {
  beforeEach(() => clearCarrierCacheForTests());
  afterEach(() => setIntegrationClientForTests(null));

  // Its own seller, so these tests don't share the earlier per-minute limits
  const SELLER_6 = '00000000-0000-4000-8000-0000000000a6';
  const SELLER_6_401 = '00000000-0000-4000-8000-0000000000b6';
  const SELLER_6_403 = '00000000-0000-4000-8000-0000000000c6';
  const NEW_ACCOUNT = 'acct_new_0001';
  const accountCompany = (overrides = {}) =>
    labelCompany({
      'POST /shippo-accounts': () => ({ body: { object_id: NEW_ACCOUNT } }),
      'POST /carrier_accounts/register/new': (url, body) => ({
        body: { object_id: `ca_${body.carrier}`, carrier: body.carrier },
      }),
      ...overrides,
    });
  const accountHeaderOf = (calls, key) =>
    calls.find(c => c.key === key)?.headers['SHIPPO-ACCOUNT-ID'];

  it('makes the account the first time the seller asks for prices, and saves it sealed', async () => {
    sharetribe(paidOrder({ seller: SELLER_6 }));
    const updateProfile = jest.fn(() => Promise.resolve({}));
    signedIn({ userId: SELLER_6, account: null, updateProfile });
    const { transport, calls } = accountCompany();
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });
    expect(res.statusCode).toBe(200);

    const made = calls.find(c => c.key === 'POST /shippo-accounts');
    expect(made.body).toEqual({
      email: 'sam@example.com',
      first_name: 'Sam',
      last_name: 'Seller',
      company_name: 'Sam S',
    });
    // Made in CapeSwap's own account; no address sent
    expect(made.headers['SHIPPO-ACCOUNT-ID']).toBeUndefined();
    expect(JSON.stringify(made.body)).not.toMatch(/clayton|congress|94117|78701/i);

    const added = calls.filter(c => c.key === 'POST /carrier_accounts/register/new');
    expect(added.map(c => c.body)).toEqual([
      { carrier: 'usps', parameters: {} },
      { carrier: 'ups', parameters: {} },
    ]);
    expect(added.every(c => c.headers['SHIPPO-ACCOUNT-ID'] === NEW_ACCOUNT)).toBe(true);
    expect(accountHeaderOf(calls, 'GET /carrier_accounts/')).toBe(NEW_ACCOUNT);
    expect(accountHeaderOf(calls, 'POST /shipments/')).toBe(NEW_ACCOUNT);

    const saved = updateProfile.mock.calls[0][0].privateData.capeswapLabelAccount;
    expect(saved).toMatchObject({ id: NEW_ACCOUNT, carriers: ['usps', 'ups'] });
    expect(saved.seal).toBe(sealOf(ENV, SELLER_6, NEW_ACCOUNT));
  });

  it('uses the saved account next time, and ignores one without a matching seal', async () => {
    sharetribe(paidOrder({ seller: SELLER_6 }));
    signedIn({ userId: SELLER_6, account: sealedAccount(SELLER_6, 'acct_saved_0001') });
    const first = accountCompany();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, fakeRes(), {
      env: ENV,
      transport: first.transport,
    });
    expect(first.calls.some(c => c.key === 'POST /shippo-accounts')).toBe(false);
    expect(accountHeaderOf(first.calls, 'POST /shipments/')).toBe('acct_saved_0001');

    // A seller can write their own privateData: an id they put there without the seal is ignored
    signedIn({
      userId: SELLER_6,
      account: { capeswapLabelAccount: { id: 'acct_someone_else', seal: 'made-up' } },
    });
    const forged = accountCompany();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, fakeRes(), {
      env: ENV,
      transport: forged.transport,
    });
    expect(forged.calls.some(c => c.key === 'POST /shippo-accounts')).toBe(true);
    expect(forged.calls.some(c => c.headers['SHIPPO-ACCOUNT-ID'] === 'acct_someone_else')).toBe(
      false
    );
  });

  it('buys in the seller account, and opens the file in the label account, for an admin too', async () => {
    const { posts } = sharetribe(paidOrder({ seller: SELLER_6 }));
    signedIn({ userId: SELLER_6 });
    const { transport, calls } = accountCompany();
    const res = fakeRes();
    await labels.buy({ body: { transactionId: TX, rateId: 'rate_usps_priority' } }, res, {
      env: ENV,
      transport,
    });
    expect(res.statusCode).toBe(200);
    expect(accountHeaderOf(calls, 'POST /transactions/')).toBe(SELLER_ACCOUNT);
    expect(posts[0][1].metadata.capeswapLabel.account).toBe(SELLER_ACCOUNT);

    sharetribe(
      paidOrder({
        seller: SELLER_6,
        last: 'transition/mark-delivered',
        metadata: { capeswapLabel: posts[0][1].metadata.capeswapLabel },
      })
    );
    signedIn({ userId: 'admin-6', isAdmin: true, account: null });
    const fileCalls = accountCompany();
    const fileRes = fakeRes();
    fileRes.removeHeader = () => {};
    fileRes.type = () => fileRes;
    fileRes.send = body => {
      fileRes.body = body;
      return fileRes;
    };
    await labels.file({ query: { transactionId: TX } }, fileRes, {
      env: ENV,
      transport: fileCalls.transport,
    });
    expect(fileRes.statusCode).toBe(200);
    expect(accountHeaderOf(fileCalls.calls, 'GET /transactions/lbl_1')).toBe(SELLER_ACCOUNT);
  });

  it('works with USPS alone when UPS cannot be added', async () => {
    sharetribe(paidOrder({ seller: SELLER_6 }));
    const updateProfile = jest.fn(() => Promise.resolve({}));
    signedIn({ userId: SELLER_6, account: null, updateProfile });
    const { transport } = accountCompany({
      'POST /carrier_accounts/register/new': (url, body) =>
        body.carrier === 'ups' ? { status: 400, body: {} } : { body: { object_id: 'ca_usps' } },
    });
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });
    expect(res.statusCode).toBe(200);
    expect(updateProfile.mock.calls[0][0].privateData.capeswapLabelAccount.carriers).toEqual([
      'usps',
    ]);
    expect(JSON.stringify(console.log.mock.calls)).toContain('carrier-add-failed'); // eslint-disable-line no-console
  });

  it('says labels are not available when the account cannot be made', async () => {
    sharetribe(paidOrder({ seller: SELLER_6 }));
    signedIn({ userId: SELLER_6, account: null });
    const { transport, calls } = accountCompany({
      'POST /shippo-accounts': () => ({ status: 400, body: {} }),
    });
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });
    expect(res.statusCode).toBe(503);
    expect(res.body).toMatchObject({ reason: 'seller-account' });
    expect(calls.some(c => c.key === 'POST /shipments/')).toBe(false);
  });

  // Staging, December 15, 2026: the key worked, but the label company answered 401/403 to
  // making the account. That must stop only this request, never switch labels off for everyone.
  it.each([401, 403])(
    'a %s while making the account stops only this request; labels stay on',
    async status => {
      const seller = status === 401 ? SELLER_6_401 : SELLER_6_403;
      sharetribe(paidOrder({ seller }));
      signedIn({ userId: seller, account: null });
      const { transport, calls } = accountCompany({
        'POST /shippo-accounts': () => ({ status, body: {} }),
      });
      const res = fakeRes();
      await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });
      expect(res.statusCode).toBe(503);
      expect(res.body).toMatchObject({ reason: 'seller-account' });
      expect(calls.some(c => c.key === 'POST /shipments/')).toBe(false);
      expect(isLabelsOn(ENV)).toBe(true);
      expect(JSON.stringify(console.log.mock.calls)).toContain('seller-account-refused'); // eslint-disable-line no-console
    }
  );

  it('makes one account when two price requests arrive together', async () => {
    sharetribe(paidOrder({ seller: SELLER_6 }));
    signedIn({ userId: SELLER_6, account: null });
    const { transport, calls } = accountCompany();
    await Promise.all([
      labels.rates({ body: { transactionId: TX, ...BOX } }, fakeRes(), { env: ENV, transport }),
      labels.rates({ body: { transactionId: TX, ...BOX } }, fakeRes(), { env: ENV, transport }),
    ]);
    expect(calls.filter(c => c.key === 'POST /shippo-accounts')).toHaveLength(1);
  });
});

describe("Seller accounts off (since December 15, 2026): labels in CapeSwap's own account", () => {
  beforeAll(() => {
    configLabels.sellerAccounts = false;
  });
  afterAll(() => {
    configLabels.sellerAccounts = true;
  });
  beforeEach(() => clearCarrierCacheForTests());
  afterEach(() => setIntegrationClientForTests(null));

  // Its own seller, so these tests don't share the earlier per-minute limits
  const SELLER_7 = '00000000-0000-4000-8000-0000000000a7';
  const accountHeaders = calls => calls.map(c => c.headers['SHIPPO-ACCOUNT-ID']).filter(Boolean);

  it('asks for prices without making or using a seller account', async () => {
    sharetribe(paidOrder({ seller: SELLER_7 }));
    const updateProfile = jest.fn(() => Promise.resolve({}));
    signedIn({ userId: SELLER_7, account: null, updateProfile });
    const { transport, calls } = labelCompany({
      'POST /shippo-accounts': () => ({ status: 401, body: {} }),
    });
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...BOX } }, res, { env: ENV, transport });
    expect(res.statusCode).toBe(200);
    expect(res.body.rates.length).toBeGreaterThan(0);
    expect(calls.some(c => c.key === 'POST /shippo-accounts')).toBe(false);
    expect(calls.some(c => c.key === 'POST /carrier_accounts/register/new')).toBe(false);
    expect(accountHeaders(calls)).toEqual([]);
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("buys and opens the label in CapeSwap's own account, even with an old seller account saved", async () => {
    const { posts } = sharetribe(paidOrder({ seller: SELLER_7 }));
    signedIn({ userId: SELLER_7 });
    const { transport, calls } = labelCompany();
    const res = fakeRes();
    await labels.buy({ body: { transactionId: TX, rateId: 'rate_usps_priority' } }, res, {
      env: ENV,
      transport,
    });
    expect(res.statusCode).toBe(200);
    expect(accountHeaders(calls)).toEqual([]);
    // No account on the label means CapeSwap's own
    expect(posts[0][1].metadata.capeswapLabel).not.toHaveProperty('account');

    sharetribe(
      paidOrder({
        seller: SELLER_7,
        last: 'transition/mark-delivered',
        metadata: { capeswapLabel: posts[0][1].metadata.capeswapLabel },
      })
    );
    signedIn({ userId: SELLER_7 });
    const fileCalls = labelCompany();
    const fileRes = fakeRes();
    fileRes.removeHeader = () => {};
    fileRes.type = () => fileRes;
    fileRes.send = body => {
      fileRes.body = body;
      return fileRes;
    };
    await labels.file({ query: { transactionId: TX } }, fileRes, {
      env: ENV,
      transport: fileCalls.transport,
    });
    expect(fileRes.statusCode).toBe(200);
    expect(accountHeaders(fileCalls.calls)).toEqual([]);
  });
});

describe('Shipping price helper: a CapeSwap label price for a listing', () => {
  beforeAll(() => {
    configLabels.sellerAccounts = false;
  });
  afterAll(() => {
    configLabels.sellerAccounts = true;
  });
  beforeEach(() => clearCarrierCacheForTests());
  afterEach(() => setIntegrationClientForTests(null));

  // Its own sellers, so these tests don't share the earlier per-minute limits
  const SELLER_E = '00000000-0000-4000-8000-0000000000e1';
  const OTHER = '00000000-0000-4000-8000-0000000000e2';
  const HELPER_BOX = { lengthIn: '14', widthIn: '10', heightIn: '4', weightLb: '2' };

  const ownListing = ({ author = SELLER_E, cents = 4500, privateData = {}, fail = null } = {}) => {
    const posts = [];
    const client = {
      get: jest.fn(async () => {
        if (fail) {
          throw Object.assign(new Error('no'), { status: fail });
        }
        return {
          data: {
            id: LISTING,
            type: 'listing',
            attributes: {
              title: 'Hot Toys Iron Man',
              price: { amount: cents, currency: 'USD' },
              privateData,
            },
            relationships: { author: { data: { id: author, type: 'user' } } },
          },
        };
      }),
      post: jest.fn(async (path, body) => {
        posts.push([path, body]);
        return { data: {} };
      }),
    };
    setIntegrationClientForTests(client);
    return { posts, client };
  };

  const ask = (body, transport, env = ENV) => {
    const res = fakeRes();
    return labels
      .estimate({ body: { listingId: LISTING, ...HELPER_BOX, ...body } }, res, {
        env,
        transport,
        now: new Date('2026-12-15T12:00:00.000Z'),
      })
      .then(() => res);
  };

  it('does not exist while the switch is off', async () => {
    const { transport, calls } = labelCompany();
    const res = await ask({}, transport, { ...ENV, CAPESWAP_LABELS_ENABLED: 'false' });
    expect(res.statusCode).toBe(404);
    expect(calls).toEqual([]);
  });

  it("prices the box to the far side (Maine from a 9 ZIP), with CapeSwap's carriers, and saves it on the listing", async () => {
    const { posts } = ownListing();
    signedIn({ userId: SELLER_E, account: null });
    const { transport, calls } = labelCompany();
    const res = await ask({}, transport);
    expect(res.statusCode).toBe(200);
    expect(res.body.estimate).toMatchObject({
      cents: 845,
      carrier: 'usps',
      service: 'Priority Mail',
      days: 2,
      place: 'maine',
      extras: null,
      key: '14x10x4|2|0|94117',
    });
    const shipment = calls.find(c => c.key === 'POST /shipments/').body;
    expect(shipment.address_to).toEqual(configLabels.estimateTo.maine);
    expect(shipment.address_to.validate).toBeUndefined();
    expect(shipment.metadata).toBe(`capeswap-estimate:${LISTING}`);
    expect(shipment.carrier_accounts.sort()).toEqual(['ca_ups', 'ca_usps']);
    expect(posts).toEqual([
      [
        'listings/update',
        { id: LISTING, privateData: { capeswapShippingEstimate: res.body.estimate } },
      ],
    ]);
    // Nothing bought, and no address in the logs
    expect(calls.some(c => c.key === 'POST /transactions/')).toBe(false);
    const logged = JSON.stringify(console.log.mock.calls); // eslint-disable-line no-console
    expect(logged).not.toMatch(/Clayton|Congress|4th Ave|94117|4155550100/i);
  });

  it('prices to Washington state from an eastern ZIP', async () => {
    ownListing();
    signedIn({ userId: SELLER_E, account: null, shipFrom: { ...SHIP_FROM, zip: '04101' } });
    const { transport, calls } = labelCompany();
    const res = await ask({ weightLb: '3' }, transport);
    expect(res.body.estimate.place).toBe('washington');
    expect(calls.find(c => c.key === 'POST /shipments/').body.address_to.zip).toBe('98104');
  });

  it('answers a saved price for the same box without asking the label company again', async () => {
    const saved = {
      cents: 845,
      carrier: 'usps',
      service: 'Priority Mail',
      days: 2,
      place: 'maine',
      extras: null,
      key: '14x10x4|2|0|94117',
      at: '2026-12-14T12:00:00.000Z',
    };
    const { posts } = ownListing({ privateData: { capeswapShippingEstimate: saved } });
    signedIn({ userId: SELLER_E, account: null });
    const { transport, calls } = labelCompany();
    const res = await ask({}, transport);
    expect(res.statusCode).toBe(200);
    expect(res.body.estimate).toEqual(saved);
    expect(calls).toEqual([]);
    expect(posts).toEqual([]);
    // A different weight is a new price
    const again = await ask({ weightLb: '2.5' }, transport);
    expect(again.body.estimate.key).toBe('14x10x4|2.5|0|94117');
    expect(calls.some(c => c.key === 'POST /shipments/')).toBe(true);
  });

  it('over $500 prices signature confirmation and insurance for the full listing price', async () => {
    ownListing({ cents: 65000 });
    signedIn({ userId: SELLER_E, account: null });
    // Plain, with a signature, and with both: USPS Priority gets dearer with each
    const { transport, calls } = labelCompany({
      'POST /shipments/': (url, body) => {
        const kind = body.extra?.insurance
          ? 'full'
          : body.extra?.signature_confirmation
          ? 'sig'
          : 'plain';
        return {
          body: {
            object_id: `shp_${kind}`,
            test: true,
            rates: [
              {
                object_id: `rate_usps_${kind}`,
                provider: 'USPS',
                amount: { plain: '8.45', sig: '12.40', full: '21.50' }[kind],
                currency: 'USD',
                servicelevel: { name: 'Priority Mail', token: 'usps_priority' },
                estimated_days: 2,
                test: true,
              },
            ],
          },
        };
      },
    });
    const res = await ask({ weightLb: '4' }, transport);
    expect(res.statusCode).toBe(200);
    expect(res.body.estimate.cents).toBe(2150);
    expect(res.body.estimate.extras).toEqual({
      signatureCents: 395,
      insuranceCents: 910,
      insuredCents: 65000,
    });
    expect(res.body.estimate.key).toBe('14x10x4|4|65000|94117');
    const shipments = calls.filter(c => c.key === 'POST /shipments/').map(c => c.body);
    expect(shipments).toHaveLength(3);
    expect(shipments[2].extra.insurance).toMatchObject({ amount: '650.00', currency: 'USD' });
  });

  it("answers not found for someone else's listing, and asks nothing", async () => {
    ownListing({ author: OTHER });
    signedIn({ userId: SELLER_E, account: null });
    const { transport, calls } = labelCompany();
    const res = await ask({}, transport);
    expect(res.statusCode).toBe(404);
    expect(calls).toEqual([]);
    ownListing({ fail: 404 });
    expect((await ask({}, transport)).statusCode).toBe(404);
  });

  it('needs a Ship from address with a phone, a whole box, and an item under the insurance limit', async () => {
    const { transport, calls } = labelCompany();
    ownListing();
    signedIn({ userId: SELLER_E, account: null, shipFrom: null });
    let res = await ask({}, transport);
    expect(res.statusCode).toBe(409);
    expect(res.body.reason).toBe('no-ship-from');

    signedIn({ userId: SELLER_E, account: null, shipFrom: { ...SHIP_FROM, phone: '' } });
    res = await ask({}, transport);
    expect(res.body.reason).toBe('no-ship-from-phone');

    signedIn({ userId: SELLER_E, account: null });
    res = await ask({ heightIn: '' }, transport);
    expect(res.statusCode).toBe(400);
    expect(res.body.field).toBe('heightIn');

    ownListing({ cents: 1500000 });
    res = await ask({}, transport);
    expect(res.statusCode).toBe(409);
    expect(res.body.reason).toBe('too-valuable');
    expect(calls).toEqual([]);
  });
});

describe("Build 3: the Shipping price helper's box for a listing", () => {
  beforeAll(() => {
    configLabels.sellerAccounts = false;
  });
  afterAll(() => {
    configLabels.sellerAccounts = true;
  });
  beforeEach(() => clearCarrierCacheForTests());
  afterEach(() => setIntegrationClientForTests(null));

  // Its own seller, so these tests don't share the earlier per-minute limits
  const SELLER_H = '00000000-0000-4000-8000-0000000000e3';
  const HELPER = { lengthIn: 14, widthIn: 10, heightIn: 4, weightLb: 2 };
  const priceFor = async box => {
    const { posts } = sharetribe(paidOrder({ seller: SELLER_H }), {
      listingPublicData: { capeswapHelperBox: HELPER },
    });
    signedIn({ userId: SELLER_H, account: null });
    const { transport } = labelCompany();
    const res = fakeRes();
    await labels.rates({ body: { transactionId: TX, ...box } }, res, { env: ENV, transport });
    return { res, posts };
  };

  it("doesn't save the helper's box on the listing again when it is used as it is", async () => {
    const { res, posts } = await priceFor({
      lengthIn: '14',
      widthIn: '10',
      heightIn: '4',
      weightLb: '2',
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.boxSaved).toBe(false);
    expect(posts.some(([path]) => path === 'listings/update')).toBe(false);
  });

  it('saves the box the seller changed it to', async () => {
    const { res, posts } = await priceFor({
      lengthIn: '14',
      widthIn: '10',
      heightIn: '4',
      weightLb: '3',
    });
    expect(res.body.boxSaved).toBe(true);
    expect(posts.find(([path]) => path === 'listings/update')[1].publicData).toEqual({
      boxLengthIn: 14,
      boxWidthIn: 10,
      boxHeightIn: 4,
      boxWeightLb: 3,
    });
  });
});
