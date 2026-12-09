/**
 * CapeSwap 20 Firsts: Receipt on File (7), the seller saves a receipt.
 */
jest.mock('../../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});
jest.mock('../../api-util/capeswapFirsts/privateStorage', () => {
  const actual = jest.requireActual('../../api-util/capeswapFirsts/privateStorage');
  return { ...actual, deletePrivatePhoto: jest.fn(async () => true) };
});

const { requireUser } = require('../../api-util/capeswapFirsts/routeHelpers');
const storage = require('../../api-util/capeswapFirsts/privateStorage');
const { setIntegrationClientForTests } = require('../../api-util/capeswapIntegration');
const { save } = require('./receipt');

const LISTING = '00000000-0000-4000-8000-0000000000a1';
const NOW = Date.parse('2026-12-08T12:00:00.000Z');
const AT = '2026-12-08T12:00:00.000Z';
const KEY = `receipt/${'a'.repeat(32)}.jpg`;
const OLD_KEY = `receipt/${'b'.repeat(32)}.jpg`;

const STORAGE = {
  PRIVATE_STORAGE_ENDPOINT: 'https://storage.example.com',
  PRIVATE_STORAGE_BUCKET: 'test-bucket',
  PRIVATE_STORAGE_KEY_ID: 'test-key-id',
  PRIVATE_STORAGE_SECRET: 'test-secret',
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

const fakeClient = () => {
  const posts = [];
  return {
    posts,
    get: jest.fn(async () => ({})),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      return { data: {} };
    }),
  };
};

let sellerCount = 0;
const seller = ({ privateData = {}, metadata = {} } = {}) => {
  sellerCount += 1;
  const sdk = {
    ownListings: {
      show: jest.fn(async () => ({
        data: { data: { id: { uuid: LISTING }, attributes: { privateData, metadata } } },
      })),
      update: jest.fn(async () => ({})),
    },
  };
  requireUser.mockImplementationOnce(async () => ({
    sdk,
    userId: `seller-${sellerCount}`,
    isAdmin: false,
    user: {},
  }));
  return sdk;
};

const call = async body => {
  const res = fakeRes();
  await save({ body }, res, { now: NOW });
  return res;
};

const saved = {};
beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  Object.keys(STORAGE).forEach(key => {
    saved[key] = process.env[key];
    process.env[key] = STORAGE[key];
  });
});
afterAll(() => {
  console.log.mockRestore();
  setIntegrationClientForTests(null);
  Object.keys(STORAGE).forEach(key => {
    if (saved[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = saved[key];
    }
  });
});
afterEach(() => {
  delete process.env.FIRSTS_RECEIPT_ON_FILE_ENABLED;
  requireUser.mockReset();
  storage.deletePrivatePhoto.mockClear();
});

describe('Receipt on File (7): the seller saves a receipt', () => {
  it('keeps the photo, store and month private and sends the listing for review', async () => {
    const client = fakeClient();
    setIntegrationClientForTests(client);
    const sdk = seller();
    const res = await call({
      listingId: LISTING,
      photoKey: KEY,
      store: 'Sideshow',
      month: 3,
      year: 2021,
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('pending');
    expect(sdk.ownListings.update.mock.calls[0][0].privateData).toEqual({
      receipt: { photoKey: KEY, store: 'Sideshow', month: '2021-03', at: AT },
    });
    // Public metadata: no photo, no store, no month
    expect(client.posts).toEqual([
      {
        path: 'listings/update',
        body: { id: LISTING, metadata: { receipt: { status: 'pending', at: AT } } },
      },
    ]);
  });

  it('sends a changed receipt back for review, and removes the old photo', async () => {
    const client = fakeClient();
    setIntegrationClientForTests(client);
    seller({
      privateData: { receipt: { photoKey: OLD_KEY, store: 'Sideshow', month: '2021-03' } },
      metadata: { receipt: { status: 'approved', store: 'Sideshow', month: '2021-03' } },
    });
    await call({ listingId: LISTING, photoKey: KEY, store: 'Sideshow', month: 3, year: 2021 });
    expect(client.posts[0].body.metadata.receipt.status).toBe('pending');
    expect(storage.deletePrivatePhoto).toHaveBeenCalledWith(OLD_KEY);
  });

  it('changes nothing when the same receipt is saved again', async () => {
    const client = fakeClient();
    setIntegrationClientForTests(client);
    const sdk = seller({
      privateData: { receipt: { photoKey: KEY, store: 'Sideshow', month: '2021-03' } },
      metadata: { receipt: { status: 'approved' } },
    });
    const res = await call({ listingId: LISTING, store: 'Sideshow', month: '3', year: '2021' });
    expect(res.body.status).toBe('approved');
    expect(sdk.ownListings.update).not.toHaveBeenCalled();
    expect(client.posts).toEqual([]);
  });

  it('takes the receipt off', async () => {
    const client = fakeClient();
    setIntegrationClientForTests(client);
    const sdk = seller({
      privateData: { receipt: { photoKey: KEY, store: 'Sideshow', month: '2021-03' } },
      metadata: { receipt: { status: 'rejected' } },
    });
    const res = await call({ listingId: LISTING, remove: true });
    expect(res.body.status).toBeNull();
    expect(sdk.ownListings.update.mock.calls[0][0].privateData).toEqual({ receipt: null });
    expect(client.posts[0].body.metadata).toEqual({ receipt: null });
    expect(storage.deletePrivatePhoto).toHaveBeenCalledWith(KEY);
  });

  it('checks the store, the month and the photo', async () => {
    setIntegrationClientForTests(fakeClient());
    const base = { listingId: LISTING, photoKey: KEY, store: 'Sideshow', month: 3, year: 2021 };
    expect((await call({ ...base, store: ' ' })).body.reason).toBe('store');
    expect((await call({ ...base, month: 13 })).body.reason).toBe('month');
    expect((await call({ ...base, year: 2027 })).body.reason).toBe('future');
    expect((await call({ ...base, photoKey: 'fingerprint/x.jpg' })).statusCode).toBe(400);
    expect(requireUser).not.toHaveBeenCalled();

    seller();
    const noPhoto = await call({ ...base, photoKey: undefined });
    expect(noPhoto.body.reason).toBe('photo');
  });

  it("answers 'not found' for someone else's listing, and while switched off", async () => {
    setIntegrationClientForTests(fakeClient());
    const sdk = seller();
    sdk.ownListings.show.mockImplementationOnce(async () => {
      const e = new Error('forbidden');
      e.status = 403;
      throw e;
    });
    const base = { listingId: LISTING, photoKey: KEY, store: 'Sideshow', month: 3, year: 2021 };
    expect((await call(base)).statusCode).toBe(404);

    process.env.FIRSTS_RECEIPT_ON_FILE_ENABLED = 'false';
    expect((await call(base)).statusCode).toBe(404);
    delete process.env.PRIVATE_STORAGE_SECRET;
    delete process.env.FIRSTS_RECEIPT_ON_FILE_ENABLED;
    expect((await call(base)).statusCode).toBe(404);
    process.env.PRIVATE_STORAGE_SECRET = STORAGE.PRIVATE_STORAGE_SECRET;
  });
});
