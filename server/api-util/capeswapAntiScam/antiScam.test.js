/**
 * CapeSwap anti-scam layers 3 and 5 on the server: the banned buyers' list (hashes only) and the
 * checkout gate. Storage and Stripe are fakes; nothing leaves the test.
 */
const identifiers = require('./identifiers');
const antiScamCheckout = require('./checkout');

const STORAGE = 'https://acct.r2.cloudflarestorage.com';
const ENV = {
  ANTI_SCAM_BURNER_BLOCK: 'true',
  ANTI_SCAM_HASH_SECRET: 'test-secret-0123456789',
  ANTI_SCAM_STRIPE_KEY: 'rk_test_abcdefghijkl',
  PRIVATE_STORAGE_ENDPOINT: STORAGE,
  PRIVATE_STORAGE_BUCKET: 'bucket',
  PRIVATE_STORAGE_KEY_ID: 'key-id',
  PRIVATE_STORAGE_SECRET: 'key-secret',
};

const BANNED = 'aaaaaaaa-0000-4000-8000-000000000001';
const NEW_BUYER = 'bbbbbbbb-0000-4000-8000-000000000002';
const ADDRESS = { line1: '123 North Main Street', line2: 'Apt #4', postalCode: '94110' };
const PHONE = '+1 (415) 555-0100';
const CARD = 'fpBannedCard123';

const orderOf = ({ address = ADDRESS, phone = PHONE, pi = 'pi_banned0001' } = {}) => ({
  id: { uuid: 'tx-1' },
  attributes: {
    createdAt: '2026-12-01T00:00:00.000Z',
    protectedData: {
      shippingDetails: { address, phoneNumber: phone },
      stripePaymentIntents: { default: { stripePaymentIntentId: pi } },
    },
  },
});

// One fake for the storage bucket and Stripe
const fakes = () => {
  const files = new Map();
  const calls = [];
  const cards = { pi_banned0001: CARD, pi_newcard0001: 'fpSomeOtherCard', pm_saved00001: CARD };
  const respond = (status, body) => ({
    status,
    ok: status >= 200 && status < 300,
    text: async () =>
      typeof body === 'string'
        ? body
        : Buffer.isBuffer(body)
        ? body.toString('utf8')
        : JSON.stringify(body),
    json: async () => body,
  });
  const transport = async (url, options = {}) => {
    calls.push({ url, method: options.method || 'GET' });
    if (url.startsWith(STORAGE)) {
      const path = new URL(url).pathname;
      if (options.method === 'PUT') {
        files.set(path, options.body);
        return respond(200, '');
      }
      return files.has(path) ? respond(200, files.get(path)) : respond(404, '');
    }
    const id = url
      .split('/')
      .pop()
      .split('?')[0];
    if (cards[id]) {
      return url.includes('payment_intents/')
        ? respond(200, {
            status: 'requires_capture',
            payment_method: { card: { fingerprint: cards[id] } },
          })
        : respond(200, { card: { fingerprint: cards[id] } });
    }
    return respond(404, { error: {} });
  };
  return { files, calls, transport };
};

// The site's file, named after its secret: anti-scam/<name>-<12 hex>.json
const fileNamed = (files, name) => {
  const paths = [...files.keys()].filter(p =>
    new RegExp(`^/bucket/anti-scam/${name}-[0-9a-f]{12}\\.json$`).test(p)
  );
  expect(paths).toHaveLength(1);
  return files.get(paths[0]);
};

const clientOf = orders => ({
  get: jest.fn(async path => {
    if (path === 'transactions/query') {
      return { data: orders, meta: { totalPages: 1 } };
    }
    if (path === 'users/show') {
      return {
        data: { attributes: { profile: { protectedData: { phoneNumber: '415 555 0199' } } } },
      };
    }
    return { data: null };
  }),
});

beforeEach(() => {
  identifiers.clearForTests();
});

describe('anti-scam layer 3: the banned buyers list', () => {
  it('keeps only hashes of a banned buyer card, address and phones', async () => {
    const { files, transport } = fakes();
    const added = await identifiers.recordBannedBuyer({
      client: clientOf([orderOf()]),
      buyerId: BANNED,
      why: 'deny-swap',
      env: ENV,
      transport,
    });
    // address, order phone, account phone, card
    expect(added).toBe(4);
    const saved = [...files.values()].join('\n');
    expect(saved).not.toMatch(/Main|94110|555|0100|0199|fpBanned/i);
    const list = JSON.parse(fileNamed(files, 'blocked-identifiers'));
    expect(list.entries.map(e => e.k).sort()).toEqual(['address', 'card', 'phone', 'phone']);
    list.entries.forEach(e => {
      expect(e.h).toMatch(/^[0-9a-f]{40}$/);
      expect(e.b).toBe(BANNED);
      expect(e.w).toBe('deny-swap');
    });
  });

  it('finds the same address and phone however they are typed, and the same card', async () => {
    const { transport } = fakes();
    await identifiers.recordBannedBuyer({
      client: clientOf([orderOf()]),
      buyerId: BANNED,
      why: 'deny-swap',
      env: ENV,
      transport,
    });
    identifiers.clearForTests();
    const kinds = await identifiers.matchingKinds(
      {
        addresses: [{ line1: '123 N. Main St.', line2: 'Unit 4', postalCode: '94110-0001' }],
        phones: ['415-555-0100'],
        fingerprints: [CARD],
      },
      { env: ENV, transport }
    );
    expect(kinds.sort()).toEqual(['address', 'card', 'phone']);
    const none = await identifiers.matchingKinds(
      { addresses: [{ line1: '9 Elm Rd', postalCode: '10001' }], phones: ['212 555 0123'] },
      { env: ENV, transport }
    );
    expect(none).toEqual([]);
  });

  it('finds an order paid with the banned card, through Stripe', async () => {
    const { transport } = fakes();
    await identifiers.recordBannedBuyer({
      client: clientOf([orderOf()]),
      buyerId: BANNED,
      why: 'failed-deal-limit',
      env: ENV,
      transport,
    });
    const other = orderOf({
      address: { line1: '9 Elm Rd', postalCode: '10001' },
      phone: '212 555 0123',
      pi: 'pi_banned0001',
    });
    expect(await identifiers.orderMatches(other, { env: ENV, transport })).toEqual(['card']);
  });

  it('forgets a buyer whose ban is lifted', async () => {
    const { transport } = fakes();
    await identifiers.recordBannedBuyer({
      client: clientOf([orderOf()]),
      buyerId: BANNED,
      why: 'deny-swap',
      env: ENV,
      transport,
    });
    expect(await identifiers.forgetBuyer({ buyerId: BANNED, env: ENV, transport })).toBe(4);
    expect(await identifiers.orderMatches(orderOf(), { env: ENV, transport })).toEqual([]);
  });

  it('does nothing while the switch is off, and never stops a checkout when storage fails', async () => {
    const { calls, transport } = fakes();
    const off = { ...ENV, ANTI_SCAM_BURNER_BLOCK: 'false' };
    expect(
      await identifiers.recordBannedBuyer({
        client: clientOf([orderOf()]),
        buyerId: BANNED,
        why: 'deny-swap',
        env: off,
        transport,
      })
    ).toBe(0);
    expect(calls).toHaveLength(0);
    const broken = async () => ({ status: 500, ok: false, text: async () => '' });
    expect(
      await identifiers.matchingKinds({ phones: [PHONE] }, { env: ENV, transport: broken })
    ).toEqual([]);
  });

  it('also needs its secret and the private storage to run', async () => {
    const { calls, transport } = fakes();
    const noSecret = { ...ENV, ANTI_SCAM_HASH_SECRET: 'short' };
    expect(await identifiers.orderMatches(orderOf(), { env: noSecret, transport })).toEqual([]);
    expect(calls).toHaveLength(0);
  });
});

describe('anti-scam layers 3 and 5: the checkout gate', () => {
  const listingOf = cents => ({
    id: { uuid: 'listing-1' },
    attributes: { price: { amount: cents, currency: 'USD' } },
  });
  const sdkOf = (profile = {}) => ({
    currentUser: {
      show: jest.fn(async () => ({
        data: { data: { id: { uuid: NEW_BUYER }, attributes: { profile } } },
      })),
    },
  });
  const run = (over = {}) =>
    antiScamCheckout.assertCheckoutAllowed({
      sdk: sdkOf(),
      listing: listingOf(30000),
      bodyParams: { params: { protectedData: { shippingDetails: { address: ADDRESS } } } },
      orderData: {},
      transition: 'transition/request-payment',
      isSpeculative: false,
      ownOrders: async () => [],
      ...over,
    });

  it('asks nothing while both layers are off', async () => {
    const sdk = sdkOf();
    await expect(run({ sdk, env: {} })).resolves.toBeUndefined();
    expect(sdk.currentUser.show).not.toHaveBeenCalled();
  });

  it('asks nothing on steps that are not a payment', async () => {
    const sdk = sdkOf();
    await expect(run({ sdk, env: ENV, transition: 'transition/inquire' })).resolves.toBeUndefined();
    expect(sdk.currentUser.show).not.toHaveBeenCalled();
  });

  it("stops a new account using a banned buyer's address, with the plain review message", async () => {
    const { transport, files } = fakes();
    await identifiers.recordBannedBuyer({
      client: clientOf([orderOf()]),
      buyerId: BANNED,
      why: 'deny-swap',
      env: ENV,
      transport,
    });
    const refusal = await run({ env: ENV, transport }).catch(e => e);
    expect(refusal.status).toBe(403);
    expect(refusal.statusText).toBe('capeswapAccountReview');
    expect(antiScamCheckout.isAntiScamError(refusal)).toBe(true);
    // Kept for admins, with what matched (the buyer is never told)
    const reviews = JSON.parse(fileNamed(files, 'checkout-reviews'));
    expect(reviews.reviews[0]).toMatchObject({
      buyerId: NEW_BUYER,
      kinds: ['address'],
      stage: 'checkout',
    });
  });

  it('stops a saved card that belongs to a banned buyer', async () => {
    const { transport } = fakes();
    await identifiers.recordBannedBuyer({
      client: clientOf([orderOf()]),
      buyerId: BANNED,
      why: 'deny-swap',
      env: ENV,
      transport,
    });
    const refusal = await run({
      env: ENV,
      transport,
      bodyParams: { params: { paymentMethod: 'pm_saved00001', protectedData: {} } },
      isSpeculative: true,
    }).catch(e => e);
    expect(refusal.statusText).toBe('capeswapAccountReview');
  });

  const ID_ENV = {
    ANTI_SCAM_BUYER_ID_CHECK: 'true',
    ANTI_SCAM_IDENTITY_KEY: 'rk_test_identity0001',
  };

  it('asks a first-time buyer of $250 or more to check their ID', async () => {
    const refusal = await run({ env: ID_ENV }).catch(e => e);
    expect(refusal.status).toBe(403);
    expect(refusal.statusText).toBe('capeswapBuyerIdCheck/needed/25000');
    expect(antiScamCheckout.refusalOfText(refusal.statusText)).toEqual({
      kind: 'idCheck',
      state: 'needed',
      minCents: 25000,
    });
  });

  it('lets through a buyer whose ID is checked, one with a completed purchase, and smaller orders', async () => {
    await expect(
      run({
        env: ID_ENV,
        sdk: sdkOf({ metadata: { capeswapBuyerIdVerified: { verified: true } } }),
      })
    ).resolves.toBeUndefined();
    await expect(
      run({
        env: ID_ENV,
        ownOrders: async () => [
          { attributes: { transitions: [{ transition: 'transition/mark-received' }] } },
        ],
      })
    ).resolves.toBeUndefined();
    await expect(run({ env: ID_ENV, listing: listingOf(24999) })).resolves.toBeUndefined();
    // The amount can be changed
    await expect(
      run({ env: { ...ID_ENV, ANTI_SCAM_BUYER_ID_MIN_CENTS: '50000' } })
    ).resolves.toBeUndefined();
  });

  it('counts the quantity toward the amount', async () => {
    const refusal = await run({
      env: ID_ENV,
      listing: listingOf(15000),
      orderData: { stockReservationQuantity: 2 },
    }).catch(e => e);
    expect(refusal.statusText).toBe('capeswapBuyerIdCheck/needed/25000');
  });
});

describe('anti-scam layer 3: one list per site', () => {
  it('keeps a site with another secret on its own file', async () => {
    const { files, transport } = fakes();
    await identifiers.recordBannedBuyer({
      client: clientOf([orderOf()]),
      buyerId: BANNED,
      why: 'deny-swap',
      env: ENV,
      transport,
    });
    identifiers.clearForTests();
    const otherSite = { ...ENV, ANTI_SCAM_HASH_SECRET: 'another-secret-9876543210' };
    expect(await identifiers.orderMatches(orderOf(), { env: otherSite, transport })).toEqual([]);
    expect(files.size).toBe(1);
  });
});
