/**
 * CapeSwap seller reliability, Build 3: photo proof before shipping, with a fake Sharetribe and
 * a fake photo storage.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});
jest.mock('../api-util/capeswapFirsts/privateStorage', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/privateStorage');
  return {
    ...actual,
    cleanPrivatePhoto: jest.fn(),
    putPrivatePhoto: jest.fn(),
    privatePhotoLink: jest.fn(),
    deletePrivatePhoto: jest.fn(),
  };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const storage = require('../api-util/capeswapFirsts/privateStorage');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const { status, upload, codeFor } = require('./capeswapShipPhoto');
const shipPhotoCore = require('../../src/util/capeswapShipPhotoCore');

const TX = '00000000-0000-4000-8000-0000000000f1';
const SELLER = '00000000-0000-4000-8000-0000000000a1';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const STRANGER = '00000000-0000-4000-8000-0000000000c1';
const ENV = {
  RELIABILITY_SHIP_PHOTO_PROOF_ENABLED: 'true',
  PRIVATE_STORAGE_ENDPOINT: 'https://storage.example.com',
  PRIVATE_STORAGE_BUCKET: 'b',
  PRIVATE_STORAGE_KEY_ID: 'k',
  PRIVATE_STORAGE_SECRET: 's',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'test-secret',
};
const NOW = Date.parse('2026-12-18T15:00:00Z');

const order = ({ cents = 35000, steps = [], metadata = {} } = {}) => ({
  id: { uuid: TX },
  type: 'transaction',
  attributes: {
    protectedData: { deliveryMethod: 'shipping' },
    lineItems: [
      { code: 'line-item/item', lineTotal: { amount: cents, currency: 'USD' } },
      { code: 'line-item/shipping-fee', lineTotal: { amount: 2000, currency: 'USD' } },
    ],
    metadata,
    transitions: [
      { transition: 'transition/confirm-payment', createdAt: '2026-12-17T15:00:00Z' },
      ...steps,
    ],
  },
  relationships: {
    provider: { data: { id: { uuid: SELLER } } },
    customer: { data: { id: { uuid: BUYER } } },
  },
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

const world = (tx, me) => {
  const posts = [];
  setIntegrationClientForTests({
    get: jest.fn(async () => ({ data: tx })),
    post: jest.fn(async (path, body) => {
      posts.push([path, body]);
      return { data: {} };
    }),
  });
  requireUser.mockResolvedValue({ userId: me, isAdmin: false });
  return { posts };
};

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  // The test settings clear these before every test
  storage.cleanPrivatePhoto.mockImplementation(bytes => ({
    ok: true,
    bytes,
    contentType: 'image/jpeg',
  }));
  storage.putPrivatePhoto.mockImplementation(async () => `ship-proof/${'a'.repeat(32)}.jpg`);
  storage.privatePhotoLink.mockImplementation(key => `https://storage.example.com/${key}?signed`);
  storage.deletePrivatePhoto.mockImplementation(async () => true);
});
afterEach(() => {
  setIntegrationClientForTests(null);
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('which orders need the photo', () => {
  const tx = (lineItems, deliveryMethod = 'shipping') => ({
    attributes: { lineItems, protectedData: { deliveryMethod } },
  });
  const line = (code, amount) => ({ code, lineTotal: { amount } });

  it('needs it over $300 of item price, shipping not counted', () => {
    expect(shipPhotoCore.needsShipPhoto(tx([line('line-item/item', 30000)]))).toBe(false);
    expect(shipPhotoCore.needsShipPhoto(tx([line('line-item/item', 30001)]))).toBe(true);
    expect(
      shipPhotoCore.needsShipPhoto(
        tx([line('line-item/item', 29000), line('line-item/shipping-fee', 5000)])
      )
    ).toBe(false);
    // A bundle counts every item in it
    expect(
      shipPhotoCore.needsShipPhoto(
        tx([line('line-item/item', 20000), line('line-item/bundle-item-abc', 15000)])
      )
    ).toBe(true);
    expect(shipPhotoCore.needsShipPhoto(tx([line('line-item/item', 50000)], 'pickup'))).toBe(false);
  });
});

describe('GET /api/capeswap/ship-photo', () => {
  it('is not there while the build is off', async () => {
    world(order(), SELLER);
    const res = fakeRes();
    await status({ query: { transactionId: TX } }, res, { env: {} });
    expect(res.statusCode).toBe(404);
  });

  it("gives the seller the order's code, the same every time", async () => {
    world(order(), SELLER);
    const res = fakeRes();
    await status({ query: { transactionId: TX } }, res, { env: ENV });
    expect(res.body).toEqual({ ok: true, needed: true, code: codeFor(TX, ENV), photo: null });
    // 5 characters, no look-alikes (no 0 O 1 I L 5 S 2 Z 8 B)
    expect(codeFor(TX, ENV)).toMatch(/^[ACDEFGHJKMNPQRTUVWXY34679]{5}$/);
  });

  it('gives the buyer the photo, not the code, and nothing to anyone else', async () => {
    const saved = { photoKey: `ship-proof/${'a'.repeat(32)}.jpg`, code: 'K7QX2M', takenAt: 'x' };
    world(order({ metadata: { capeswapShipPhoto: saved } }), BUYER);
    const res = fakeRes();
    await status({ query: { transactionId: TX } }, res, { env: ENV });
    expect(res.body.code).toBeUndefined();
    expect(res.body.photo).toEqual({
      takenAt: 'x',
      code: 'K7QX2M',
      url: `https://storage.example.com/${saved.photoKey}?signed`,
    });

    world(order({ metadata: { capeswapShipPhoto: saved } }), STRANGER);
    const other = fakeRes();
    await status({ query: { transactionId: TX } }, other, { env: ENV });
    expect(other.statusCode).toBe(404);
  });
});

describe('POST /api/capeswap/ship-photo', () => {
  const photo = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);

  it("keeps the seller's photo privately and saves it on the order", async () => {
    const { posts } = world(order(), SELLER);
    const res = fakeRes();
    await upload({ query: { transactionId: TX }, body: photo }, res, { now: NOW, env: ENV });
    expect(res.body.ok).toBe(true);
    expect(storage.putPrivatePhoto).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: 'ship-proof' })
    );
    expect(posts).toEqual([
      [
        'transactions/update_metadata',
        {
          id: TX,
          metadata: {
            capeswapShipPhoto: {
              photoKey: `ship-proof/${'a'.repeat(32)}.jpg`,
              code: codeFor(TX, ENV),
              takenAt: new Date(NOW).toISOString(),
            },
          },
        },
      ],
    ]);
  });

  it('is only for the seller, an order over $300, before it ships', async () => {
    world(order(), BUYER);
    const buyer = fakeRes();
    await upload({ query: { transactionId: TX }, body: photo }, buyer, { now: NOW, env: ENV });
    expect(buyer.statusCode).toBe(403);

    world(order({ cents: 25000 }), SELLER);
    const cheap = fakeRes();
    await upload({ query: { transactionId: TX }, body: photo }, cheap, { now: NOW, env: ENV });
    expect(cheap.statusCode).toBe(409);

    world(
      order({
        steps: [{ transition: 'transition/mark-delivered', createdAt: '2026-12-18T10:00:00Z' }],
      }),
      SELLER
    );
    const shipped = fakeRes();
    await upload({ query: { transactionId: TX }, body: photo }, shipped, { now: NOW, env: ENV });
    expect(shipped.statusCode).toBe(409);
  });

  it('logs every photo sent: time, order, result, reason, how long', async () => {
    const lines = () =>
      console.log.mock.calls
        .map(c => `${c[0]}`)
        .filter(l => l.startsWith('[capeswap-photo-proof] '))
        .map(l => JSON.parse(l.slice('[capeswap-photo-proof] '.length)));
    world(order(), SELLER);
    await upload({ query: { transactionId: TX }, body: photo }, fakeRes(), { now: NOW, env: ENV });
    world(order(), BUYER);
    await upload({ query: { transactionId: TX }, body: photo }, fakeRes(), { now: NOW, env: ENV });
    expect(lines().slice(-2)).toEqual([
      {
        at: expect.any(String),
        step: 'ship-photo',
        transactionId: TX,
        result: 'stored',
        reason: null,
        ms: expect.any(Number),
      },
      {
        at: expect.any(String),
        step: 'ship-photo',
        transactionId: TX,
        result: 'refused',
        reason: 'not-allowed',
        ms: expect.any(Number),
      },
    ]);
  });

  it('says so when a photo of another kind (HEIC) arrives unconverted', async () => {
    world(order(), SELLER);
    const res = fakeRes();
    // express.raw only reads JPEG and PNG: a HEIC body arrives as {}
    const req = { query: { transactionId: TX }, body: {}, get: () => 'image/heic' };
    await upload(req, res, { now: NOW, env: ENV });
    expect(res.statusCode).toBe(415);
    expect(res.body.error).toBe('photo-type');
    expect(storage.putPrivatePhoto).not.toHaveBeenCalled();
  });
});
