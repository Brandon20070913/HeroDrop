/**
 * CapeSwap 20 Firsts: Photo Request (2) routes, with a fake Sharetribe.
 */
jest.mock('../../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../../api-util/capeswapFirsts/routeHelpers');
const { setIntegrationClientForTests } = require('../../api-util/capeswapIntegration');
const { ask, answer } = require('./photoRequests');

const LISTING = '00000000-0000-4000-8000-0000000000a1';
const SELLER = '00000000-0000-4000-8000-00000000005e';
// A new buyer for each test, so the per-minute brake of one test doesn't reach the next
let buyerCount = 0;
const newBuyer = () => {
  buyerCount += 1;
  return `00000000-0000-4000-8000-${`${buyerCount}`.padStart(12, 'b')}`;
};
let BUYER = newBuyer();
const IMAGE = '00000000-0000-4000-8000-0000000000f1';
const OLD_IMAGE = '00000000-0000-4000-8000-0000000000f0';
const NOW = Date.parse('2026-12-08T12:00:00.000Z');
const hoursAgo = h => new Date(NOW - h * 3600 * 1000).toISOString();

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

// The Integration API: one listing, its metadata updates recorded
const fakeClient = ({ state = 'published', metadata = {} } = {}) => {
  const posts = [];
  return {
    posts,
    get: jest.fn(async () => ({
      data: {
        id: { uuid: LISTING },
        attributes: { state, metadata },
        relationships: { author: { data: { id: { uuid: SELLER } } } },
      },
    })),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      return { data: {} };
    }),
  };
};

// The signed-in person, with their own SDK
const signedIn = (userId, { myPhotoRequests, listing } = {}) => {
  const sdk = {
    currentUser: { updateProfile: jest.fn(async () => ({})) },
    ownListings: {
      show: jest.fn(async () => ({ data: { data: listing } })),
      update: jest.fn(async () => ({})),
    },
  };
  requireUser.mockImplementationOnce(async () => ({
    sdk,
    userId,
    isAdmin: false,
    user: {
      id: { uuid: userId },
      attributes: { profile: { privateData: myPhotoRequests ? { myPhotoRequests } : {} } },
    },
  }));
  return sdk;
};

const call = async (handler, body) => {
  const res = fakeRes();
  await handler({ body }, res, { now: NOW });
  return res;
};

const open = (id, angle, extra = {}) => ({
  id,
  angle,
  note: '',
  count: 1,
  createdAt: hoursAgo(2),
  status: 'open',
  ...extra,
});

beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterAll(() => {
  console.log.mockRestore();
  setIntegrationClientForTests(null);
});
beforeEach(() => {
  BUYER = newBuyer();
});
afterEach(() => {
  delete process.env.FIRSTS_PHOTO_REQUEST_ENABLED;
  requireUser.mockReset();
});

describe('Photo Request (2): a buyer asks', () => {
  it("saves the request on the listing without user IDs, and in the buyer's own list", async () => {
    const client = fakeClient();
    setIntegrationClientForTests(client);
    const sdk = signedIn(BUYER);
    const res = await call(ask, { listingId: LISTING, angle: 'feet', note: 'Left foot paint' });
    expect(res.statusCode).toBe(200);
    expect(res.body.joined).toBe(false);
    const saved = client.posts[0].body.metadata.photoRequests;
    expect(saved).toEqual([
      {
        id: expect.stringMatching(/^[a-f0-9]{12}$/),
        angle: 'feet',
        note: 'Left foot paint',
        count: 1,
        createdAt: '2026-12-08T12:00:00.000Z',
        status: 'open',
      },
    ]);
    expect(JSON.stringify(client.posts)).not.toContain(BUYER);
    expect(sdk.currentUser.updateProfile).toHaveBeenCalledWith({
      privateData: {
        myPhotoRequests: [
          {
            listingId: LISTING,
            requestId: saved[0].id,
            angle: 'feet',
            createdAt: '2026-12-08T12:00:00.000Z',
          },
        ],
      },
    });
  });

  it('adds 1 to the count when another buyer asks for the same angle', async () => {
    const client = fakeClient({ metadata: { photoRequests: [open('aaaaaa111111', 'back')] } });
    setIntegrationClientForTests(client);
    signedIn(BUYER);
    const res = await call(ask, { listingId: LISTING, angle: 'back' });
    expect(res.body.joined).toBe(true);
    expect(client.posts[0].body.metadata.photoRequests).toEqual([
      open('aaaaaa111111', 'back', { count: 2 }),
    ]);
  });

  it('tells a buyer who asked for that angle already', async () => {
    const client = fakeClient({ metadata: { photoRequests: [open('aaaaaa111111', 'back')] } });
    setIntegrationClientForTests(client);
    signedIn(BUYER, {
      myPhotoRequests: [
        { listingId: LISTING, requestId: 'aaaaaa111111', angle: 'back', createdAt: hoursAgo(30) },
      ],
    });
    const res = await call(ask, { listingId: LISTING, angle: 'back' });
    expect(res.statusCode).toBe(409);
    expect(res.body.reason).toBe('already-asked');
    expect(client.posts).toEqual([]);
  });

  it('allows 3 requests per buyer per day', async () => {
    const client = fakeClient();
    setIntegrationClientForTests(client);
    const asked = h => ({
      listingId: 'x',
      requestId: `r${h}`,
      angle: 'feet',
      createdAt: hoursAgo(h),
    });
    signedIn(BUYER, { myPhotoRequests: [asked(1), asked(5), asked(23)] });
    const res = await call(ask, { listingId: LISTING, angle: 'feet' });
    expect(res.statusCode).toBe(429);
    expect(res.body.reason).toBe('daily-limit');

    // One of them was over 24 hours ago
    signedIn(BUYER, { myPhotoRequests: [asked(1), asked(5), asked(25)] });
    expect((await call(ask, { listingId: LISTING, angle: 'feet' })).statusCode).toBe(200);
  });

  it('allows 10 open requests per listing; a closed one no longer counts', async () => {
    const angles = ['feet', 'back', 'box-bottom', 'sticker', 'flaw', 'other'];
    const ten = Array.from({ length: 10 }, (_, i) =>
      open(`req${i}aaaaaa`, angles[i % 6], i >= 6 ? { status: 'answered' } : {})
    );
    // 6 open (one per angle) and 4 answered: there is room
    setIntegrationClientForTests(fakeClient({ metadata: { photoRequests: ten } }));
    signedIn(BUYER);
    expect((await call(ask, { listingId: LISTING, angle: 'feet' })).body.joined).toBe(true);
  });

  it('keeps contact details out of the note', async () => {
    setIntegrationClientForTests(fakeClient());
    for (const note of ['Text me 555 123 4567', 'me@mail.com', 'IG @shelfking', 'www.x.com']) {
      const res = await call(ask, { listingId: LISTING, angle: 'feet', note });
      expect(res.statusCode).toBe(400);
      expect(res.body.reason).toBe('contact');
    }
    const long = await call(ask, { listingId: LISTING, angle: 'feet', note: 'x'.repeat(61) });
    expect(long.body.reason).toBe('too-long');
    expect(requireUser).not.toHaveBeenCalled();
  });

  it('is not for the seller, a closed listing, or an angle not on the list', async () => {
    setIntegrationClientForTests(fakeClient());
    signedIn(SELLER);
    expect((await call(ask, { listingId: LISTING, angle: 'feet' })).statusCode).toBe(403);

    setIntegrationClientForTests(fakeClient({ state: 'closed' }));
    signedIn(BUYER);
    const closed = await call(ask, { listingId: LISTING, angle: 'feet' });
    expect(closed.statusCode).toBe(409);
    expect(closed.body.reason).toBe('not-open');

    expect((await call(ask, { listingId: LISTING, angle: 'inside' })).statusCode).toBe(400);
  });

  it('answers 404 while switched off', async () => {
    process.env.FIRSTS_PHOTO_REQUEST_ENABLED = 'false';
    expect((await call(ask, { listingId: LISTING, angle: 'feet' })).statusCode).toBe(404);
    expect(
      (await call(answer, { listingId: LISTING, requestId: 'aaaaaa111111', imageId: IMAGE }))
        .statusCode
    ).toBe(404);
    expect(requireUser).not.toHaveBeenCalled();
  });
});

describe('Photo Request (2): the seller adds the photo', () => {
  const ownListing = requests => ({
    id: { uuid: LISTING },
    attributes: {
      publicData: { imageLabels: { [OLD_IMAGE]: 'sticker' } },
      metadata: { photoRequests: requests },
    },
    relationships: { images: { data: [{ id: { uuid: OLD_IMAGE } }] } },
  });

  it('adds the photo with its label and marks the request answered', async () => {
    const client = fakeClient();
    setIntegrationClientForTests(client);
    const sdk = signedIn(SELLER, { listing: ownListing([open('aaaaaa111111', 'feet')]) });
    const res = await call(answer, {
      listingId: LISTING,
      requestId: 'aaaaaa111111',
      imageId: IMAGE,
    });
    expect(res.statusCode).toBe(200);
    const update = sdk.ownListings.update.mock.calls[0][0];
    expect(update.images.map(id => id.uuid)).toEqual([OLD_IMAGE, IMAGE]);
    expect(update.publicData.imageLabels).toEqual({
      [OLD_IMAGE]: 'sticker',
      [IMAGE]: 'request:feet:aaaaaa111111',
    });
    expect(client.posts[0].body.metadata.photoRequests[0].status).toBe('answered');
  });

  it("can't answer a request that closed after 7 days", async () => {
    const client = fakeClient();
    setIntegrationClientForTests(client);
    const sdk = signedIn(SELLER, {
      listing: ownListing([open('aaaaaa111111', 'feet', { createdAt: hoursAgo(24 * 7 + 1) })]),
    });
    const res = await call(answer, {
      listingId: LISTING,
      requestId: 'aaaaaa111111',
      imageId: IMAGE,
    });
    expect(res.statusCode).toBe(409);
    expect(res.body.reason).toBe('closed');
    expect(sdk.ownListings.update).not.toHaveBeenCalled();
  });

  it('answers "not found" to someone who is not the seller', async () => {
    setIntegrationClientForTests(fakeClient());
    const sdk = signedIn(BUYER);
    sdk.ownListings.show.mockImplementationOnce(async () => {
      const e = new Error('forbidden');
      e.status = 403;
      throw e;
    });
    const res = await call(answer, {
      listingId: LISTING,
      requestId: 'aaaaaa111111',
      imageId: IMAGE,
    });
    expect(res.statusCode).toBe(404);
    expect(sdk.ownListings.update).not.toHaveBeenCalled();
  });
});
