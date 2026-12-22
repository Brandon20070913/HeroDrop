/**
 * Protection suite, Phase 2.2: the factory stamp before shipping, and before a return.
 */
jest.mock('../capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});
jest.mock('../sdk', () => {
  const actual = jest.requireActual('../sdk');
  return { ...actual, getTrustedSdk: jest.fn() };
});
jest.mock('../capeswapIntegration', () => {
  const actual = jest.requireActual('../capeswapIntegration');
  return { ...actual, getIntegrationClient: jest.fn() };
});
const mockFiles = new Map();
jest.mock('../capeswapFirsts/privateStorage', () => {
  const actual = jest.requireActual('../capeswapFirsts/privateStorage');
  return {
    ...actual,
    getPrivateJson: async name => mockFiles.get(name) || null,
    putPrivateJson: async (name, value) => {
      if (!/^[a-z][a-z0-9-]{2,60}$/.test(name)) {
        throw new Error(`private storage would refuse this name: ${name}`);
      }
      mockFiles.set(name, value);
    },
    cleanPrivatePhoto: bytes => ({ ok: true, bytes, contentType: 'image/jpeg' }),
    putPrivatePhoto: async ({ purpose }) => `${purpose}/${'c'.repeat(32)}.jpg`,
    readStoredBytes: async () => Buffer.from('seller-stamp-photo'),
    privatePhotoLink: key => `https://storage.example.com/${key}`,
  };
});
jest.mock('./stampCheck', () => {
  const actual = jest.requireActual('./stampCheck');
  return { ...actual, compareStamps: jest.fn() };
});

const { requireUser } = require('../capeswapFirsts/routeHelpers');
const { getTrustedSdk } = require('../sdk');
const { getIntegrationClient } = require('../capeswapIntegration');
const { compareStamps } = require('./stampCheck');
const actualStamps = jest.requireActual('./stampCheck');
const claims = require('../../api/capeswapClaims');
const antiScam = require('../../api/capeswapAntiScam');
const { openClaimOrders } = require('./reviewLists');
const { ENV: BASE, fakeOrders, paidOrder } = require('./testHelpers');

const ENV = {
  ...BASE,
  SEALED_PROTECTION: 'true',
  CLAIMS_FROM_PROCESS_VERSION: '8',
  PROTECT_LOT_CODE: 'true',
};
const TX = '00000000-0000-4000-8000-0000000000f1';
const BUYER = '00000000-0000-4000-8000-00000000b001';
const SELLER = '00000000-0000-4000-8000-000000005001';
const LISTING = '00000000-0000-4000-8000-000000001001';
const T = name => `transition/${name}`;
const SLOTS = ['front', 'back', 'left', 'right', 'top', 'bottom', 'seal', 'barcode'];
const photo = c => ({ photoKey: `box-photo/${c.repeat(32)}.jpg`, at: '2026-12-20T17:00:00Z' });
const boxPhotos = ({ stamp }) => ({
  photos: {
    ...SLOTS.reduce((all, s) => ({ ...all, [s]: photo('a') }), {}),
    ...(stamp ? { lotCode: photo('b') } : {}),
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
  res.send = () => res;
  res.end = () => res;
  return res;
};

let world;
const transition = jest.fn();
const setWorld = ({ box = 'sealed', ...extra } = {}) => {
  world = fakeOrders({
    orders: [paidOrder({ id: TX, ...extra })],
    listings: [{ id: LISTING, type: 'listing', attributes: { title: 'Set', publicData: { box } } }],
  });
  getIntegrationClient.mockReturnValue(world.client);
};
const as = (userId, isAdmin = false) => requireUser.mockResolvedValue({ userId, isAdmin, sdk: {} });
const step = async (name, env = ENV) => {
  const res = fakeRes();
  await claims.step({ body: { transactionId: TX, transition: T(name) } }, res, { env });
  return res;
};
const upload = async (kind, env = ENV) => {
  const res = fakeRes();
  await claims.upload(
    { query: { transactionId: TX, kind }, body: Buffer.from('photo'), get: () => null },
    res,
    { env }
  );
  return res;
};
const decide = async action => {
  const res = fakeRes();
  await claims.adminDecide({ body: { transactionId: TX, action } }, res, { env: ENV });
  return res;
};
const DISPUTED = [
  [T('mark-delivered'), '2026-12-20T18:00:00.000Z', 'provider'],
  [T('dispute'), '2026-12-21T09:00:00.000Z', 'customer'],
];
const returnStamp = () => world.store.get(TX).attributes.metadata.capeswapReturnLotCode;

beforeEach(() => {
  mockFiles.clear();
  process.env.SEALED_PROTECTION = 'true';
  process.env.CLAIMS_FROM_PROCESS_VERSION = '8';
  transition.mockReset();
  transition.mockResolvedValue({ status: 200, statusText: 'OK', data: {} });
  getTrustedSdk.mockResolvedValue({ transactions: { transition } });
  compareStamps.mockReset();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
  delete process.env.SEALED_PROTECTION;
  delete process.env.CLAIMS_FROM_PROCESS_VERSION;
});

describe('before shipping', () => {
  it('a sealed item of $250 or more waits for the stamp photo', async () => {
    as(SELLER);
    setWorld({ metadata: { capeswapBoxPhotos: boxPhotos({}) } });
    const res = await step('mark-delivered');
    expect(res.body).toMatchObject({ reason: 'box-photos-needed', missing: ['lotCode'] });
    expect(transition).not.toHaveBeenCalled();

    const added = await upload('box-lotCode');
    expect(added.body.evidence.boxPhotos).toMatchObject({ done: true, missing: [] });
    expect((await step('mark-delivered')).statusCode).toBe(200);
  });

  it('nothing changes under $250, for opened items, or while the switch is off', async () => {
    as(SELLER);
    const metadata = { capeswapBoxPhotos: boxPhotos({}) };
    setWorld({ cents: 24999, metadata });
    expect((await step('mark-delivered')).statusCode).toBe(200);
    expect((await upload('box-lotCode')).body.reason).toBe('not-open');
    setWorld({ metadata });
    expect((await step('mark-delivered', { ...ENV, PROTECT_LOT_CODE: '' })).statusCode).toBe(200);
  });

  it('goes by the amount in the server setting', async () => {
    as(SELLER);
    setWorld({ cents: 24999, metadata: { capeswapBoxPhotos: boxPhotos({}) } });
    const res = await step('mark-delivered', { ...ENV, PROTECT_LOT_CODE_MIN_USD: '200' });
    expect(res.body.missing).toEqual(['lotCode']);
  });

  it('the buyer is told there is a photo, and does not get it', async () => {
    setWorld({ metadata: { capeswapBoxPhotos: boxPhotos({ stamp: true }) }, steps: DISPUTED });
    const slotFor = async userId => {
      as(userId);
      const res = fakeRes();
      await claims.evidence({ query: { transactionId: TX } }, res, { env: ENV });
      return res.body.evidence.boxPhotos.slots.find(s => s.slot === 'lotCode');
    };
    expect(await slotFor(BUYER)).toMatchObject({ saved: true, url: null });
    expect((await slotFor(SELLER)).url).toContain('box-photo/');
  });
});

describe('before a return', () => {
  const metadata = {
    capeswapBoxPhotos: boxPhotos({ stamp: true }),
    capeswapClaim: { reason: 'damaged' },
    capeswapReturnLabel: { labelKey: `return-label/${'d'.repeat(32)}.pdf` },
  };
  const LABEL_DUE = [
    ...DISPUTED,
    [T('operator-approve-return'), '2026-12-21T10:00:00Z', 'operator'],
  ];

  it('no approval and no label without the photo of the stamp', async () => {
    as('admin', true);
    setWorld({ steps: DISPUTED, metadata });
    expect((await decide('approve-return')).body.reason).toBe('stamp-needed');
    // Everything else an admin can decide stays possible
    expect((await decide('deny')).statusCode).toBe(200);

    setWorld({ steps: LABEL_DUE, metadata });
    expect((await decide('label-ready')).body.reason).toBe('stamp-needed');
    as(SELLER);
    expect((await step('add-return-label')).body.reason).toBe('stamp-needed');
    const label = fakeRes();
    await antiScam.returnLabel({ body: { transactionId: TX } }, label, {
      env: {
        ...ENV,
        ANTI_SCAM_LABEL_RETURNS: 'true',
        CAPESWAP_LABELS_ENABLED: 'true',
        SHIPPO_API_TOKEN: 'shippo_test_abc',
      },
    });
    expect(label.body.reason || label.body.error).toMatch(/stamp-needed|not-found/);
  });

  it('a photo that matches opens the way to the label', async () => {
    as(BUYER);
    setWorld({ steps: DISPUTED, metadata });
    compareStamps.mockResolvedValue({ result: 'match', why: null, reason: 'Same code.' });
    const res = await upload('return-stamp');
    expect(res.statusCode).toBe(200);
    // The buyer sees that it was received, not how the comparison came out
    expect(res.body.evidence.returnStamp).toEqual({
      saved: true,
      open: false,
      at: expect.any(String),
      url: expect.stringContaining('return-lot/'),
    });
    expect(compareStamps.mock.calls[0][0].before.bytes.toString()).toBe('seller-stamp-photo');
    as('admin', true);
    expect((await decide('approve-return')).statusCode).toBe(200);
  });

  it('a mismatch shows for the seller and in the admin list, and cannot be tried again', async () => {
    as(BUYER);
    setWorld({ steps: DISPUTED, metadata });
    compareStamps.mockResolvedValue({
      result: 'mismatch',
      why: null,
      reason: 'The two codes differ.',
      beforeCode: '42S6',
      afterCode: '11R7',
    });
    await upload('return-stamp');
    expect((await upload('return-stamp')).body.reason).toBe('not-open');
    as(SELLER);
    const res = fakeRes();
    await claims.evidence({ query: { transactionId: TX } }, res, { env: ENV });
    expect(res.body.evidence.returnStamp).toMatchObject({
      result: 'mismatch',
      mismatch: true,
      beforeCode: '42S6',
      afterCode: '11R7',
      beforeUrl: expect.stringContaining('box-photo/'),
    });
    const lists = await openClaimOrders(world.client, ENV);
    expect(lists.stamps).toMatchObject([{ id: TX, title: 'Set', stamp: { mismatch: true } }]);
    // The buyer can read the order itself: how it came out is not on it
    expect(JSON.stringify(world.store.get(TX).attributes.metadata)).not.toMatch(
      /mismatch|42S6|11R7|codes differ/
    );
    expect(Object.keys(returnStamp())).toEqual(['photo', 'tries']);
  });

  it('counts as "unsure" when the result is gone, or belongs to another photo', async () => {
    as(BUYER);
    setWorld({ steps: DISPUTED, metadata });
    compareStamps.mockResolvedValue({ result: 'match', why: null, reason: 'Same code.' });
    await upload('return-stamp');
    const resultFor = async () => {
      as(SELLER);
      const res = fakeRes();
      await claims.evidence({ query: { transactionId: TX } }, res, { env: ENV });
      return res.body.evidence.returnStamp.result;
    };
    expect(await resultFor()).toBe('match');
    const [[name, value]] = [...mockFiles.entries()];
    mockFiles.set(name, { ...value, photoKey: `return-lot/${'9'.repeat(32)}.jpg` });
    expect(await resultFor()).toBe('unsure');
    mockFiles.clear();
    expect(await resultFor()).toBe('unsure');
    expect((await openClaimOrders(world.client, ENV)).stamps).toHaveLength(1);
  });

  it('a photo without a readable stamp is taken again, twice; then a person looks', async () => {
    as(BUYER);
    setWorld({ steps: DISPUTED, metadata });
    compareStamps.mockResolvedValue({ result: 'unclear', why: null, reason: '' });
    expect((await upload('return-stamp')).body.error).toBe('stamp-unclear');
    expect((await upload('return-stamp')).body.error).toBe('stamp-unclear');
    expect(returnStamp()).toEqual({ tries: 2 });
    expect((await upload('return-stamp')).statusCode).toBe(200);
    expect(returnStamp()).toMatchObject({ tries: 3 });
    expect([...mockFiles.values()]).toMatchObject([{ result: 'unsure', why: 'unclear' }]);
  });

  it('"it never arrived", and orders without a photo from the seller, need none', async () => {
    as('admin', true);
    setWorld({
      steps: DISPUTED,
      metadata: { ...metadata, capeswapClaim: { reason: 'not-arrived' } },
    });
    expect((await decide('approve-return')).statusCode).toBe(200);
    setWorld({ steps: DISPUTED, metadata: { capeswapBoxPhotos: boxPhotos({}) } });
    expect((await decide('approve-return')).statusCode).toBe(200);
  });
});

describe('what the AI answer means', () => {
  const { outcomeOf } = actualStamps;
  const answer = extra => ({
    stampVisible: true,
    beforeCode: '42S6',
    afterCode: '42 S6',
    sameStamp: 'yes',
    ...extra,
  });
  it('needs the reading and the comparison to agree', () => {
    expect(outcomeOf(answer()).result).toBe('match');
    expect(outcomeOf(answer({ sameStamp: 'no', afterCode: '11R7' })).result).toBe('mismatch');
    expect(outcomeOf(answer({ afterCode: '11R7' })).result).toBe('unsure');
    expect(outcomeOf(answer({ sameStamp: 'no' })).result).toBe('unsure');
    expect(outcomeOf(answer({ sameStamp: 'unsure' })).result).toBe('unsure');
    expect(outcomeOf(answer({ stampVisible: false })).result).toBe('unclear');
  });

  it('is "unsure" without the AI, or when it does not answer', async () => {
    const after = { bytes: Buffer.alloc(300, 1), contentType: 'image/jpeg' };
    const off = await actualStamps.compareStamps({ before: after, after, env: {} });
    expect(off).toMatchObject({ result: 'unsure', why: 'ai-off' });
    const down = await actualStamps.compareStamps({
      before: after,
      after,
      env: { ANTHROPIC_API_KEY: 'x' },
      ask: async () => {
        throw new Error('down');
      },
    });
    expect(down).toMatchObject({ result: 'unsure', why: 'failed' });
  });
});
