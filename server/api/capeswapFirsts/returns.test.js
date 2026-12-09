/**
 * CapeSwap 20 Firsts: Return Fingerprint (16), the order page steps, with a fake Sharetribe.
 */
jest.mock('../../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../../api-util/capeswapFirsts/routeHelpers');
const { setIntegrationClientForTests } = require('../../api-util/capeswapIntegration');
const { photos, comparePhotos, compare } = require('./returns');

const TX = '00000000-0000-4000-8000-0000000000e1';
const NOW = Date.parse('2026-12-08T12:00:00.000Z');
const photoKey = c => `return-photo/${c.repeat(32)}.jpg`;
const fp = c => `fingerprint/${c.repeat(32)}.jpg`;

const STORAGE = {
  PRIVATE_STORAGE_ENDPOINT: 'https://storage.example.com',
  PRIVATE_STORAGE_BUCKET: 'test-bucket',
  PRIVATE_STORAGE_KEY_ID: 'test-key-id',
  PRIVATE_STORAGE_SECRET: 'test-secret',
};

let count = 0;
const person = () => {
  count += 1;
  return `00000000-0000-4000-8000-${`${count}`.padStart(12, '0')}`;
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

// Plain JSON, as the Integration API answers: IDs are text
const fakeClient = ({ customer, provider, returnFingerprint }) => {
  const posts = [];
  return {
    posts,
    get: jest.fn(async () => ({
      data: {
        id: TX,
        type: 'transaction',
        attributes: { metadata: returnFingerprint ? { returnFingerprint } : {} },
        relationships: {
          customer: { data: { id: customer, type: 'user' } },
          provider: { data: { id: provider, type: 'user' } },
          listing: { data: { id: 'l1', type: 'listing' } },
        },
      },
      included: [
        {
          id: 'l1',
          type: 'listing',
          attributes: {
            privateData: {
              fingerprint: [
                { name: 'Base number', photoKey: fp('a') },
                { name: 'Left boot scuff', photoKey: fp('b') },
              ],
            },
          },
        },
      ],
    })),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      return { data: {} };
    }),
  };
};

const signedIn = (userId, isAdmin = false) =>
  requireUser.mockImplementationOnce(async () => ({ sdk: {}, userId, isAdmin, user: {} }));

const run = async (handler, req) => {
  const res = fakeRes();
  await handler(req, res, { now: NOW });
  return res;
};

const photosNeeded = {
  status: 'photos-needed',
  spots: ['Base number', 'Left boot scuff'],
  approvedAt: 'x',
};
const labelDue = {
  ...photosNeeded,
  status: 'label-due',
  buyerPhotos: [{ photoKey: photoKey('c') }, { photoKey: photoKey('d') }],
  labelDueBy: 'y',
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
  delete process.env.FIRSTS_RETURN_FINGERPRINT_ENABLED;
  requireUser.mockReset();
});

describe('Return Fingerprint (16): the buyer photographs the named spots', () => {
  it('saves the photos and tells the seller to send the label within a day', async () => {
    const customer = person();
    const client = fakeClient({ customer, provider: person(), returnFingerprint: photosNeeded });
    setIntegrationClientForTests(client);
    signedIn(customer);
    const res = await run(photos, {
      body: { transactionId: TX, keys: [photoKey('c'), photoKey('d')] },
    });
    expect(res.statusCode).toBe(200);
    expect(client.posts[0].body.metadata.returnFingerprint).toEqual({
      ...photosNeeded,
      status: 'label-due',
      buyerPhotos: [{ photoKey: photoKey('c') }, { photoKey: photoKey('d') }],
      photosAt: '2026-12-08T12:00:00.000Z',
      labelDueBy: '2026-12-09T12:00:00.000Z',
    });
  });

  it('needs one photo per spot, from the buyer of this order', async () => {
    const customer = person();
    const provider = person();
    setIntegrationClientForTests(
      fakeClient({ customer, provider, returnFingerprint: photosNeeded })
    );
    signedIn(customer);
    const one = await run(photos, { body: { transactionId: TX, keys: [photoKey('c')] } });
    expect(one.statusCode).toBe(400);
    signedIn(provider);
    const seller = await run(photos, {
      body: { transactionId: TX, keys: [photoKey('c'), photoKey('d')] },
    });
    expect(seller.statusCode).toBe(403);
    signedIn(person());
    const stranger = await run(photos, {
      body: { transactionId: TX, keys: [photoKey('c'), photoKey('d')] },
    });
    expect(stranger.statusCode).toBe(404);
  });
});

describe('Return Fingerprint (16): the seller compares', () => {
  it('shows the seller both sides through short links, never the buyer', async () => {
    const customer = person();
    const provider = person();
    setIntegrationClientForTests(fakeClient({ customer, provider, returnFingerprint: labelDue }));
    signedIn(provider);
    const res = await run(comparePhotos, { query: { transactionId: TX } });
    expect(res.statusCode).toBe(200);
    expect(res.body.spots.map(s => s.name)).toEqual(['Base number', 'Left boot scuff']);
    expect(res.body.spots[0].sellerUrl).toContain(fp('a'));
    expect(res.body.spots[1].buyerUrl).toContain(photoKey('d'));

    signedIn(customer);
    const buyer = await run(comparePhotos, { query: { transactionId: TX } });
    expect(buyer.statusCode).toBe(403);
  });

  it('"Not the same item" pauses the refund for the team', async () => {
    const provider = person();
    const client = fakeClient({ customer: person(), provider, returnFingerprint: labelDue });
    setIntegrationClientForTests(client);
    signedIn(provider);
    const res = await run(compare, {
      body: { transactionId: TX, same: false, reason: ' The scuff is gone ' },
    });
    expect(res.statusCode).toBe(200);
    expect(client.posts[0].body.metadata.returnFingerprint).toMatchObject({
      status: 'mismatch',
      reason: 'The scuff is gone',
      comparedAt: '2026-12-08T12:00:00.000Z',
    });
  });

  it('"Same item" lets the refund go ahead; it can only be answered once', async () => {
    const provider = person();
    const client = fakeClient({ customer: person(), provider, returnFingerprint: labelDue });
    setIntegrationClientForTests(client);
    signedIn(provider);
    await run(compare, { body: { transactionId: TX, same: true, reason: 'ignored' } });
    expect(client.posts[0].body.metadata.returnFingerprint.status).toBe('same');
    expect(client.posts[0].body.metadata.returnFingerprint.reason).toBeUndefined();

    const done = { ...labelDue, status: 'same' };
    setIntegrationClientForTests(
      fakeClient({ customer: person(), provider, returnFingerprint: done })
    );
    signedIn(provider);
    const again = await run(compare, { body: { transactionId: TX, same: false } });
    expect(again.statusCode).toBe(409);
  });

  it('answers 404 while switched off', async () => {
    process.env.FIRSTS_RETURN_FINGERPRINT_ENABLED = 'false';
    expect((await run(compare, { body: { transactionId: TX, same: true } })).statusCode).toBe(404);
    expect((await run(comparePhotos, { query: { transactionId: TX } })).statusCode).toBe(404);
    expect((await run(photos, { body: { transactionId: TX, keys: [] } })).statusCode).toBe(404);
    expect(requireUser).not.toHaveBeenCalled();
  });
});
