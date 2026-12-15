/**
 * CapeSwap new 12, feature 9: photos inside "Report a problem", with a fake Sharetribe and a
 * fake photo storage.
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
  };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const storage = require('../api-util/capeswapFirsts/privateStorage');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const { isNew12On } = require('../api-util/capeswapNew12/switches');
const { status, upload } = require('./capeswapDisputePhotos');
const core = require('../../src/util/capeswapDisputePhotosCore');

const TX = '00000000-0000-4000-8000-0000000000f1';
const SELLER = '00000000-0000-4000-8000-0000000000a1';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const ADMIN = '00000000-0000-4000-8000-0000000000d1';
const STORAGE = {
  PRIVATE_STORAGE_ENDPOINT: 'https://storage.example.com',
  PRIVATE_STORAGE_BUCKET: 'b',
  PRIVATE_STORAGE_KEY_ID: 'k',
  PRIVATE_STORAGE_SECRET: 's',
};
const ENV = { ...STORAGE, NEW12_DISPUTE_PHOTOS_ENABLED: 'true' };
const NOW = Date.parse('2026-12-18T15:00:00Z');
const KEY = n => `dispute-photo/${`${n}`.repeat(32)}.jpg`;

const order = ({ lastTransition = 'transition/mark-delivered', metadata = {} } = {}) => ({
  id: { uuid: TX },
  type: 'transaction',
  attributes: { lastTransition, metadata },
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

const world = (tx, me, isAdmin = false) => {
  const posts = [];
  setIntegrationClientForTests({
    get: jest.fn(async () => ({ data: tx })),
    post: jest.fn(async (path, body) => {
      posts.push([path, body]);
      return { data: {} };
    }),
  });
  requireUser.mockResolvedValue({ userId: me, isAdmin });
  return { posts };
};

const photoReq = (body = Buffer.from([0xff, 0xd8, 0xff])) => ({
  query: { transactionId: TX },
  body,
  get: () => 'image/jpeg',
});

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  storage.cleanPrivatePhoto.mockImplementation(bytes => ({
    ok: true,
    bytes,
    contentType: 'image/jpeg',
  }));
  storage.putPrivatePhoto.mockImplementation(async () => KEY('a'));
  storage.privatePhotoLink.mockImplementation(key => `https://storage.example.com/${key}?signed`);
});
afterEach(() => {
  setIntegrationClientForTests(null);
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('the rules', () => {
  it('lets photos be added while delivered or disputed, not before or after', () => {
    const at = lastTransition => core.canAddDisputePhotos({ attributes: { lastTransition } });
    expect(at('transition/mark-delivered')).toBe(true);
    expect(at('transition/operator-mark-carrier-delivered')).toBe(true);
    expect(at('transition/dispute')).toBe(true);
    expect(at('transition/dispute-after-carrier-delivered')).toBe(true);
    expect(at('transition/confirm-payment')).toBe(false);
    expect(at('transition/mark-shipped')).toBe(false);
    expect(at('transition/mark-received')).toBe(false);
    expect(at('transition/cancel-from-disputed')).toBe(false);
  });

  it('reads only photo names that are ours', () => {
    expect(
      core.disputePhotosOf({
        capeswapDisputePhotos: [
          { photoKey: KEY('a'), addedAt: 'x' },
          { photoKey: `ship-proof/${'b'.repeat(32)}.jpg` },
          { photoKey: '../secret' },
          null,
        ],
      })
    ).toEqual([{ photoKey: KEY('a'), addedAt: 'x' }]);
    expect(core.disputePhotosOf({ capeswapDisputePhotos: 'nope' })).toEqual([]);
    expect(core.maxPhotos()).toBe(6);
  });

  it('is off without its switch, or without the photo storage', () => {
    expect(isNew12On('disputePhotos', {})).toBe(false);
    expect(isNew12On('disputePhotos', { NEW12_DISPUTE_PHOTOS_ENABLED: 'true' })).toBe(false);
    expect(isNew12On('disputePhotos', ENV)).toBe(true);
    expect(isNew12On('disputePhotos', { ...ENV, NEW12_DISPUTE_PHOTOS_ENABLED: 'false' })).toBe(
      false
    );
  });
});

describe('GET /api/capeswap/dispute-photos', () => {
  it('answers 404 while the feature is off', async () => {
    world(order(), BUYER);
    const res = fakeRes();
    await status({ query: { transactionId: TX } }, res, { env: STORAGE });
    expect(res.statusCode).toBe(404);
  });

  it('shows the buyer their photos with short links, and that they can add more', async () => {
    world(
      order({ metadata: { capeswapDisputePhotos: [{ photoKey: KEY('a'), addedAt: 't' }] } }),
      BUYER
    );
    const res = fakeRes();
    await status({ query: { transactionId: TX } }, res, { env: ENV });
    expect(res.body).toEqual({
      ok: true,
      canAdd: true,
      max: 6,
      photos: [{ addedAt: 't', url: `https://storage.example.com/${KEY('a')}?signed` }],
    });
  });

  it('shows them to an admin, who cannot add any', async () => {
    world(order({ metadata: { capeswapDisputePhotos: [{ photoKey: KEY('a') }] } }), ADMIN, true);
    const res = fakeRes();
    await status({ query: { transactionId: TX } }, res, { env: ENV });
    expect(res.body.ok).toBe(true);
    expect(res.body.canAdd).toBe(false);
    expect(res.body.photos).toHaveLength(1);
  });

  it('answers the seller and strangers "not found"', async () => {
    world(order({ metadata: { capeswapDisputePhotos: [{ photoKey: KEY('a') }] } }), SELLER);
    const res = fakeRes();
    await status({ query: { transactionId: TX } }, res, { env: ENV });
    expect(res.statusCode).toBe(404);
    expect(res.body.photos).toBeUndefined();
  });

  it('turns away an order ID that is not one', async () => {
    world(order(), BUYER);
    const res = fakeRes();
    await status({ query: { transactionId: 'abc' } }, res, { env: ENV });
    expect(res.statusCode).toBe(400);
  });
});

describe('POST /api/capeswap/dispute-photos', () => {
  it('keeps the buyer’s photo and adds it to the order’s list', async () => {
    const { posts } = world(
      order({ metadata: { capeswapDisputePhotos: [{ photoKey: KEY('b'), addedAt: 'old' }] } }),
      BUYER
    );
    const res = fakeRes();
    await upload(photoReq(), res, { env: ENV, now: NOW });
    expect(storage.putPrivatePhoto).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: 'dispute-photo', contentType: 'image/jpeg' })
    );
    expect(posts).toEqual([
      [
        'transactions/update_metadata',
        {
          id: TX,
          metadata: {
            capeswapDisputePhotos: [
              { photoKey: KEY('b'), addedAt: 'old' },
              { photoKey: KEY('a'), addedAt: '2026-12-18T15:00:00.000Z' },
            ],
          },
        },
      ],
    ]);
    expect(res.body.ok).toBe(true);
    expect(res.body.photos).toHaveLength(2);
  });

  it('takes nothing from the seller', async () => {
    const { posts } = world(order(), SELLER);
    const res = fakeRes();
    await upload(photoReq(), res, { env: ENV, now: NOW });
    expect(res.statusCode).toBe(404);
    expect(posts).toEqual([]);
    expect(storage.putPrivatePhoto).not.toHaveBeenCalled();
  });

  it('takes nothing from an admin either', async () => {
    const { posts } = world(order(), ADMIN, true);
    const res = fakeRes();
    await upload(photoReq(), res, { env: ENV, now: NOW });
    expect(res.statusCode).toBe(403);
    expect(posts).toEqual([]);
  });

  it('takes nothing before delivery or once the order is received', async () => {
    for (const lastTransition of ['transition/mark-shipped', 'transition/mark-received']) {
      const { posts } = world(order({ lastTransition }), BUYER);
      const res = fakeRes();
      await upload(photoReq(), res, { env: ENV, now: NOW });
      expect(res.statusCode).toBe(409);
      expect(res.body.error).toBe('conflict');
      expect(posts).toEqual([]);
    }
  });

  it('takes nothing past the most photos one order can have', async () => {
    const full = [1, 2, 3, 4, 5, 6].map(n => ({ photoKey: KEY(n) }));
    const { posts } = world(order({ metadata: { capeswapDisputePhotos: full } }), BUYER);
    const res = fakeRes();
    await upload(photoReq(), res, { env: ENV, now: NOW });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('full');
    expect(posts).toEqual([]);
  });

  it('says so when the photo is not a JPEG or PNG, or could not be cleaned', async () => {
    world(order(), BUYER);
    const wrongType = fakeRes();
    await upload({ query: { transactionId: TX }, body: {}, get: () => 'image/gif' }, wrongType, {
      env: ENV,
    });
    expect(wrongType.body.error).toBe('photo-type');

    storage.cleanPrivatePhoto.mockImplementation(() => ({ ok: false, error: 'too-large' }));
    const tooLarge = fakeRes();
    await upload(photoReq(), tooLarge, { env: ENV });
    expect(tooLarge.body.error).toBe('too-large');
  });
});
