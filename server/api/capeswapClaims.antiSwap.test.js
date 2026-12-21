/**
 * CapeSwap anti-swap round 2 (ANTI_SWAP_PLUS): packing photos of open items of $150 or more, the
 * $150 unboxing video rule, claim photo fingerprints, the tamper tag and the evidence page, with
 * a fake Sharetribe and a fake private storage.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});
jest.mock('../api-util/sdk', () => {
  const actual = jest.requireActual('../api-util/sdk');
  return { ...actual, getTrustedSdk: jest.fn() };
});
jest.mock('../api-util/capeswapIntegration', () => ({ getIntegrationClient: jest.fn() }));

const crypto = require('crypto');
const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { getTrustedSdk } = require('../api-util/sdk');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const storage = require('../api-util/capeswapFirsts/privateStorage');
const orders = require('../api-util/capeswapClaims/orders');
const claims = require('./capeswapClaims');

const TX = '00000000-0000-4000-8000-0000000000f2';
const BUYER = '00000000-0000-4000-8000-0000000000b2';
const SELLER = '00000000-0000-4000-8000-0000000000c2';
const ON = { SEALED_PROTECTION: 'true', CLAIMS_FROM_PROCESS_VERSION: '8', ANTI_SWAP_PLUS: 'true' };
const OFF = { SEALED_PROTECTION: 'true', CLAIMS_FROM_PROCESS_VERSION: '8' };
const T = name => `transition/${name}`;
const PACK_SLOTS = ['front', 'back', 'accessories', 'packed'];
const sha = text =>
  crypto
    .createHash('sha256')
    .update(Buffer.from(text))
    .digest('hex');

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
  res.send = () => res;
  res.end = () => res;
  return res;
};

let client;
let transition;
let written;
const setOrder = ({
  last = T('confirm-payment'),
  cents = 20000,
  publicData = { box: 'opened' },
  metadata = {},
  delivery = 'shipping',
  protectedData = {},
} = {}) => {
  jest.spyOn(orders, 'loadOrder').mockResolvedValue({
    tx: {
      id: TX,
      attributes: {
        processName: 'default-purchase',
        processVersion: 8,
        lastTransition: last,
        createdAt: '2026-12-20T10:00:00.000Z',
        lineItems: [
          {
            code: 'line-item/item',
            includeFor: ['customer', 'provider'],
            lineTotal: { amount: cents, currency: 'USD' },
          },
        ],
        payinTotal: { amount: cents, currency: 'USD' },
        transitions: [{ transition: T('confirm-payment'), createdAt: '2026-12-20T10:00:00.000Z' }],
        protectedData: { deliveryMethod: delivery, ...protectedData },
        metadata,
      },
    },
    listing: { attributes: { title: 'Loose figure', publicData } },
    customerId: BUYER,
    providerId: SELLER,
    customer: { attributes: { profile: { displayName: 'Buyer B' } } },
    provider: { attributes: { profile: { displayName: 'Seller S' } } },
  });
};
const as = (userId, isAdmin = false) => requireUser.mockResolvedValue({ userId, isAdmin, sdk: {} });
const step = async (body, env = ON) => {
  const res = fakeRes();
  await claims.step({ body: { transactionId: TX, ...body } }, res, { env });
  return res;
};
const upload = async (kind, { bytes = 'photo-bytes', header = null, env = ON } = {}) => {
  const res = fakeRes();
  const req = {
    query: { transactionId: TX, kind },
    body: Buffer.from(bytes),
    get: name => (name === 'X-CapeSwap-Original' ? header : undefined),
  };
  await claims.upload(req, res, { env });
  return res;
};
const allPacking = () => ({
  capeswapPackingPhotos: {
    photos: PACK_SLOTS.reduce((o, s) => ({ ...o, [s]: { photoKey: `k/${s}` } }), {}),
  },
});

beforeEach(() => {
  written = [];
  client = {
    get: jest.fn(),
    post: jest.fn(async (path, body) => {
      written.push({ path, body });
      return {};
    }),
  };
  getIntegrationClient.mockReturnValue(client);
  transition = jest.fn(async () => ({ status: 200, statusText: 'OK', data: { data: {} } }));
  getTrustedSdk.mockResolvedValue({ transactions: { transition } });
  jest.spyOn(orders, 'log').mockImplementation(() => {});
  jest
    .spyOn(storage, 'cleanPrivatePhoto')
    .mockReturnValue({ ok: true, bytes: Buffer.from('stored-bytes'), contentType: 'image/jpeg' });
  jest.spyOn(storage, 'putPrivatePhoto').mockResolvedValue('packing-photo/new.jpg');
  jest.spyOn(storage, 'deletePrivatePhoto').mockResolvedValue(true);
  jest.spyOn(storage, 'privatePhotoLink').mockImplementation(key => `https://files.test/${key}`);
  Object.assign(process.env, ON);
});
afterEach(() => {
  jest.restoreAllMocks();
  Object.keys(ON).forEach(k => delete process.env[k]);
});

describe('gap 1: packing photos before an open item of $150 or more ships', () => {
  it('refuses "shipped" until all four packing photos are in', async () => {
    as(SELLER);
    setOrder();
    const res = await step({ transition: T('mark-delivered') });
    expect(res.statusCode).toBe(409);
    expect(res.body.reason).toBe('packing-photos-needed');
    expect(res.body.missing).toEqual(PACK_SLOTS);
    expect(transition).not.toHaveBeenCalled();
  });

  it('lets it ship with the photos', async () => {
    as(SELLER);
    setOrder({ metadata: allPacking() });
    const res = await step({ transition: T('mark-delivered') });
    expect(res.statusCode).toBe(200);
    expect(transition).toHaveBeenCalled();
  });

  it('needs none under $150, for local pickup, or while the switch is off', async () => {
    as(SELLER);
    setOrder({ cents: 14999 });
    expect((await step({ transition: T('mark-delivered') })).statusCode).toBe(200);
    setOrder({ delivery: 'pickup' });
    expect((await step({ transition: T('mark-delivered') })).statusCode).toBe(200);
    setOrder();
    expect((await step({ transition: T('mark-delivered') }, OFF)).statusCode).toBe(200);
  });

  it('a sealed item keeps its own box photos, not packing photos', async () => {
    as(SELLER);
    setOrder({ publicData: { box: 'sealed' } });
    const res = await step({ transition: T('mark-delivered') });
    expect(res.body.reason).toBe('box-photos-needed');
  });

  it('stores a packing photo with its fingerprints, for the seller only', async () => {
    as(BUYER);
    setOrder();
    expect((await upload('pack-front')).statusCode).toBe(403);

    as(SELLER);
    const header = JSON.stringify({
      sha256: 'a'.repeat(64),
      bytes: 3000000,
      type: 'image/jpeg',
      make: 'Apple',
      model: 'iPhone 15',
      hasLocation: true,
      latitude: 40.7,
      name: 'IMG_0001.JPG',
    });
    const res = await upload('pack-front', { header });
    expect(res.statusCode).toBe(200);
    expect(storage.putPrivatePhoto.mock.calls[0][0].purpose).toBe('packing-photo');
    const saved = written[0].body.metadata.capeswapPackingPhotos.photos.front;
    expect(saved).toMatchObject({
      photoKey: 'packing-photo/new.jpg',
      received: { sha256: sha('photo-bytes'), bytes: 11 },
      storedSha256: sha('stored-bytes'),
      original: { sha256: 'a'.repeat(64), make: 'Apple', model: 'iPhone 15', hasLocation: true },
    });
    // never where it was taken, never the file's name
    expect(JSON.stringify(saved)).not.toMatch(/latitude|IMG_0001/);
    expect(res.body.evidence.packingPhotos.slots[0]).toMatchObject({ slot: 'front', saved: true });
    // the seller doesn't see the fingerprints; admins do
    expect(res.body.evidence.packingPhotos.slots[0].record).toBeUndefined();
  });

  it('marks the photos done with the last one', async () => {
    as(SELLER);
    const three = allPacking();
    delete three.capeswapPackingPhotos.photos.packed;
    setOrder({ metadata: three });
    await upload('pack-packed');
    expect(written[0].body.metadata.capeswapPackingPhotos.doneAt).toEqual(expect.any(String));
  });

  it('refuses packing photos where none are needed', async () => {
    as(SELLER);
    setOrder({ cents: 10000 });
    const res = await upload('pack-front');
    expect(res.body.reason).toBe('not-open');
  });

  it('saves the tamper tag on the packing photos', async () => {
    as(SELLER);
    setOrder();
    const res = fakeRes();
    await claims.sticker(
      { body: { transactionId: TX, sticker: 'TT-00412', target: 'packing' } },
      res,
      { env: ON }
    );
    expect(res.statusCode).toBe(200);
    expect(written[0].body.metadata.capeswapPackingPhotos.tag).toBe('TT-00412');
    expect(res.body.evidence.packingPhotos.tag).toBe('TT-00412');
  });

  it('keeps no fingerprints while the switch is off', async () => {
    as(SELLER);
    setOrder({ publicData: { box: 'sealed' } });
    const res = await upload('box-front', { env: OFF });
    expect(res.statusCode).toBe(200);
    expect(written[0].body.metadata.capeswapBoxPhotos.photos.front.received).toBeUndefined();
  });
});

describe('gap 1: the unboxing video on claims of $150 or more', () => {
  const dispute = (extra = {}, env = ON) =>
    step(
      {
        transition: T('dispute'),
        params: { protectedData: { disputeReasonType: 'wrong-item', disputeReason: 'not mine' } },
        ...extra,
      },
      env
    );

  it('denies a claim without the video, and records it', async () => {
    as(BUYER);
    setOrder({ last: T('mark-delivered') });
    const res = await dispute();
    expect(res.statusCode).toBe(409);
    expect(res.body.statusText).toBe('capeswapClaims/video-needed');
    expect(written[0].body.metadata.capeswapClaim.refused[0]).toMatchObject({
      why: 'video-needed',
    });
  });

  it('files it with a video, noting the $150 rule', async () => {
    as(BUYER);
    setOrder({ last: T('mark-delivered') });
    const res = await dispute({ videoUrl: 'https://youtu.be/abc' });
    expect(res.statusCode).toBe(200);
    expect(written[0].body.metadata.capeswapClaim).toMatchObject({
      videoUrl: 'https://youtu.be/abc',
      videoRule: 'value',
    });
  });

  it('needs no video under $150, or while the switch is off', async () => {
    as(BUYER);
    setOrder({ last: T('mark-delivered'), cents: 14999 });
    expect((await dispute()).statusCode).toBe(200);
    setOrder({ last: T('mark-delivered') });
    expect((await dispute({}, OFF)).statusCode).toBe(200);
  });
});

describe('gap 4: the evidence page for a chargeback', () => {
  const bundle = async (env = ON) => {
    const res = fakeRes();
    await claims.adminEvidenceBundle({ query: { transactionId: TX } }, res, { env });
    return res;
  };

  it('is not found while the switch is off', async () => {
    as('admin', true);
    setOrder();
    expect((await bundle(OFF)).statusCode).toBe(404);
  });

  it('asks for an admin', async () => {
    as('admin', true);
    setOrder();
    await bundle();
    expect(requireUser.mock.calls[requireUser.mock.calls.length - 1][2]).toEqual({ admin: true });
  });

  it('gathers the order, the packing photos with fingerprints, and the claim', async () => {
    as('admin', true);
    const metadata = allPacking();
    metadata.capeswapPackingPhotos.tag = 'TT-1';
    metadata.capeswapPackingPhotos.photos.front.received = { sha256: 'b'.repeat(64), bytes: 9 };
    setOrder({
      last: T('dispute'),
      metadata,
      protectedData: {
        disputeReason: 'arm missing',
        disputeReasonType: 'missing-parts',
        capeswapClaimVideo: 'https://youtu.be/v',
        shippingDetails: {
          name: 'Buyer B',
          address: { line1: '1 Main St', city: 'Austin', state: 'TX', postalCode: '78701' },
        },
      },
    });
    const res = await bundle();
    expect(res.statusCode).toBe(200);
    expect(res.body.order).toMatchObject({
      id: TX,
      title: 'Loose figure',
      buyer: { name: 'Buyer B' },
      seller: { name: 'Seller S' },
      itemCents: 20000,
      signatureRule: false,
    });
    expect(res.body.shipping.address).toMatchObject({ line1: '1 Main St', postalCode: '78701' });
    expect(res.body.evidence.packingPhotos.tag).toBe('TT-1');
    expect(res.body.evidence.packingPhotos.slots[0].record.received.sha256).toBe('b'.repeat(64));
    expect(res.body.claimText).toEqual({
      reason: 'arm missing',
      reasonType: 'missing-parts',
      videoUrl: 'https://youtu.be/v',
    });
  });
});
