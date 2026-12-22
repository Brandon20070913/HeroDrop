const { fakeIntegration, integrationListing } = require('../capeswapAi/oneTapTestHelpers');
const { runListingChecks, clearForTests } = require('../capeswapReview/listingChecks');
const photoReuse = require('../capeswapReview/photoReuse');
const { editionGuard } = require('../capeswapFirsts/editionGuard');
const existingListings = require('./existingListings');
const { guardListing } = require('./listingGuard');
const { ENV: SERVER, fakeBucket } = require('./testHelpers');

const L1 = '00000000-0000-4000-8000-0000000000a1';
const L2 = '00000000-0000-4000-8000-0000000000b2';
const L3 = '00000000-0000-4000-8000-0000000000c3';
const FIRST_DAY = Date.parse('2026-12-21T10:00:00.000Z');
const LATER = FIRST_DAY + 24 * 60 * 60 * 1000;
const FILE_KEY = `anti-scam/${existingListings.FILE}.json`;
const ALL_RULES = ['proofCode', 'editionLock', 'flatLay', 'certPhoto'];
const PROOF_ONLY = { ...SERVER, PROTECT_PROOF_CODE: 'true' };
const ALL = {
  ...PROOF_ONLY,
  PROTECT_EDITION_LOCK: 'true',
  PROTECT_FLAT_LAY: 'true',
  PROTECT_CERT_PHOTO: 'true',
};

const lego = (id, extra = {}) =>
  integrationListing({
    id,
    title: 'LEGO 76178 Daily Bugle',
    price: { amount: 30000, currency: 'USD' },
    publicData: { categoryLevel1: 'lego-sets', box: 'opened', contents: 'complete' },
    imageIds: ['p1', 'p2'],
    ...extra,
  });
const seller = (id, profile = {}) => ({ type: 'user', id, attributes: { profile } });

const OLD_ENV = { ...process.env };
const OLD_FETCH = global.fetch;
let bucket;

// A new server: it remembers nothing but what is saved
const restart = () => {
  existingListings.clearForTests();
  photoReuse.clearForTests();
  clearForTests();
};
const worldOf = (listings, users = [seller('author-1'), seller('author-2')]) => {
  const world = fakeIntegration(listings, { included: users, realShape: true });
  return { ...world, of: id => world.store.get(id).attributes };
};
const saved = () => JSON.parse(bucket.files.get(FILE_KEY).toString('utf8'));
const start = (world, env = ALL, now = FIRST_DAY) =>
  existingListings.isReady({ client: world.client, env, now });
const check = (world, id, env = ALL, now = LATER) =>
  guardListing({ client: world.client, listingId: id, env, now });

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  bucket = fakeBucket();
  global.fetch = bucket.transport;
  restart();
});
afterEach(() => {
  console.log.mockRestore();
  global.fetch = OLD_FETCH;
  process.env = { ...OLD_ENV };
});

describe('CapeSwap protection suite: listings that were already for sale', () => {
  it('leaves one alone when its page is opened and when its words change', async () => {
    const world = worldOf([lego(L1)]);
    expect(await start(world)).toBe(true);
    expect(world.of(L1).metadata.capeswapProtectionExisting).toEqual({
      price: 30000,
      images: ['p1', 'p2'],
      rules: ALL_RULES,
      at: '2026-12-21T10:00:00.000Z',
    });
    expect(await check(world, L1)).toEqual({ needs: [] });
    world.of(L1).description = 'New words';
    expect(await check(world, L1)).toEqual({ needs: [] });
    expect(world.of(L1).state).toBe('published');
  });

  it('checks it once the price changes', async () => {
    const world = worldOf([lego(L1)]);
    await start(world);
    world.of(L1).price = { amount: 29000, currency: 'USD' };
    expect(await check(world, L1)).toEqual({ needs: ['proof', 'flat-lay'], closed: true });
    // The price from before is back: open again, without asking for anything
    world.of(L1).price = { amount: 30000, currency: 'USD' };
    expect(await check(world, L1)).toMatchObject({ needs: [], reopened: true });
    expect(world.of(L1).state).toBe('published');
  });

  it('checks it once a photo is added or removed, not when their order changes', async () => {
    for (const [images, state] of [
      [['p2', 'p1'], 'published'],
      [['p1'], 'closed'],
      [['p1', 'p2', 'p3'], 'closed'],
    ]) {
      restart();
      bucket.files.clear();
      const world = worldOf([lego(L1)]);
      await start(world);
      world.store.get(L1).relationships.images.data = images.map(id => ({
        id: { uuid: id },
        type: 'image',
      }));
      await check(world, L1);
      expect(world.of(L1).state).toBe(state);
    }
  });

  it('checks every listing that goes live later, also one that was a draft or closed', async () => {
    const world = worldOf([
      lego(L1, { state: 'draft' }),
      lego(L2, { state: 'closed' }),
      lego(L3, { publicData: { capeswapHolder: 'shop' } }),
    ]);
    await start(world);
    [L1, L2, L3].forEach(id =>
      expect(world.of(id).metadata.capeswapProtectionExisting).toBeUndefined()
    );
    for (const id of [L1, L2]) {
      world.of(id).state = 'published';
      expect(await check(world, id)).toEqual({ needs: ['proof', 'flat-lay'], closed: true });
    }
  });

  it('counts one that is closed only while its seller is away or paused', async () => {
    const world = worldOf(
      [
        lego(L1, { state: 'closed' }),
        lego(L2, {
          state: 'closed',
          authorId: 'author-2',
          metadata: { sellingPause: { closed: true } },
        }),
      ],
      [
        seller('author-1', { privateData: { capeswapAway: { listingIds: [L1] } } }),
        seller('author-2'),
      ]
    );
    await start(world);
    [L1, L2].forEach(id =>
      expect(world.of(id).metadata.capeswapProtectionExisting.rules).toEqual(ALL_RULES)
    );
  });

  it('is only written once, also after the server starts again', async () => {
    const world = worldOf([lego(L1)]);
    await start(world);
    const before = world.writes.length;
    world.store.set(L2, lego(L2));
    restart();
    await start(world, ALL, LATER);
    expect(world.writes).toHaveLength(before);
    expect(await check(world, L2)).toMatchObject({ closed: true });
    expect(await check(world, L1)).toEqual({ needs: [] });
  });

  it('holds nothing until every listing has its note, and tries again a minute later', async () => {
    const world = worldOf([lego(L1), lego(L2)]);
    const { post } = world.client;
    world.client.post = async (path, body) => {
      if (body.id === L2) {
        throw Object.assign(new Error('busy'), { status: 429 });
      }
      return post(path, body);
    };
    expect(await start(world)).toBe(false);
    expect(bucket.files.has(FILE_KEY)).toBe(false);
    expect(await check(world, L2, ALL, FIRST_DAY + 1000)).toBe(null);
    expect(world.of(L2).state).toBe('published');
    world.client.post = post;
    expect(await check(world, L2, ALL, FIRST_DAY + 61 * 1000)).toEqual({ needs: [] });
    expect(world.of(L2).metadata.capeswapProtectionExisting).toBeDefined();
  });

  it('holds nothing while the private storage does not answer', async () => {
    const world = worldOf([lego(L1)]);
    global.fetch = async () => ({ ok: false, status: 503 });
    expect(await check(world, L1)).toBe(null);
    expect(world.writes).toEqual([]);
  });

  it('gives a check that is switched on later its own start', async () => {
    const world = worldOf([lego(L1)]);
    await start(world, PROOF_ONLY);
    // This one went live after the code photo was switched on, and has it
    world.store.set(
      L2,
      lego(L2, { imageIds: ['q1'], metadata: { photoProof: { imageId: 'q1' } } })
    );
    restart();
    await start(world, ALL, LATER);
    expect(world.of(L1).metadata.capeswapProtectionExisting.rules).toEqual(ALL_RULES);
    expect(saved().started).toMatchObject({
      proofCode: '2026-12-21T10:00:00.000Z',
      flatLay: '2026-12-22T10:00:00.000Z',
    });
    expect(await check(world, L2)).toEqual({ needs: [] });
    // Never asked for a code photo before the later checks: that check still asks
    world.of(L1).price = { amount: 1000, currency: 'USD' };
    expect((await check(world, L1)).needs).toContain('flat-lay');
  });

  it('starts over after a check was switched off', async () => {
    const world = worldOf([lego(L1)]);
    await start(world);
    restart();
    await start(world, SERVER, LATER);
    expect(saved().started).toEqual({});
    world.of(L1).price = { amount: 31000, currency: 'USD' };
    restart();
    await start(world, ALL, LATER);
    expect(await check(world, L1)).toEqual({ needs: [] });
  });

  it('writes nothing on listings while every check is off', async () => {
    const world = worldOf([lego(L1)]);
    await start(world, SERVER);
    expect(world.writes).toEqual([]);
    expect(bucket.files.size).toBe(0);
    expect(await check(world, L1, SERVER)).toBe(null);
  });

  it('still counts when the seller adds a photo with the code', async () => {
    const world = worldOf([lego(L1)]);
    await start(world);
    world.of(L1).metadata.photoProofPending = { imageId: 'p3' };
    world.store.get(L1).relationships.images.data.push({ id: { uuid: 'p3' }, type: 'image' });
    expect(await check(world, L1)).toEqual({ needs: [] });
  });
});

describe('CapeSwap protection suite: a reused photo', () => {
  const PRINTS = ['a1b2c3d4e5f60718', 'a1b2c3d4e5f60719'];
  const pair = extra => [
    integrationListing({
      id: L1,
      imageIds: ['p1'],
      metadata: { capeswapPhotoPrints: { v: 1, images: { p1: PRINTS[0] } } },
      ...extra,
    }),
    integrationListing({
      id: L2,
      authorId: 'author-2',
      state: 'closed',
      imageIds: ['q1'],
      metadata: { capeswapPhotoPrints: { v: 1, images: { q1: PRINTS[1] } } },
    }),
  ];
  const images = ['p1', 'q1'].map(id => ({ type: 'image', id, attributes: { variants: {} } }));
  const lookAt = world => photoReuse.checkPhotoReuse({ client: world.client, listingId: L1 });
  const reviewOf = world => world.of(L1).metadata.capeswapReview;

  beforeEach(() => {
    process.env = { ...OLD_ENV, ...SERVER, PROTECT_EDITION_LOCK: 'true' };
  });

  it('flags a listing that was for sale before, and leaves it open until it changes', async () => {
    const world = worldOf(pair(), [seller('author-1'), seller('author-2'), ...images]);
    await start(world, process.env);
    await lookAt(world);
    expect(world.of(L1).state).toBe('published');
    expect(reviewOf(world)).toMatchObject({ state: 'open', closedByReview: false });
    expect((await lookAt(world)).matched).toBe(0);

    world.of(L1).price = { amount: 9900, currency: 'USD' };
    await lookAt(world);
    expect(world.of(L1).state).toBe('closed');
    expect(reviewOf(world)).toMatchObject({ state: 'open', closedByReview: true });
    expect(reviewOf(world).flags).toHaveLength(1);
  });

  it('closes a new listing, also one that was only flagged before', async () => {
    const world = worldOf([], [seller('author-1'), seller('author-2'), ...images]);
    await start(world, process.env);
    pair().forEach(l => world.store.set(l.id.uuid, l));
    world.of(L1).metadata.capeswapReview = {
      state: 'open',
      closedByReview: false,
      flags: [{ kind: 'photo-reuse', otherListingId: L2, at: '2026-12-22T04:00:39.407Z' }],
    };
    await lookAt(world);
    expect(world.of(L1).state).toBe('closed');
    expect(reviewOf(world).closedByReview).toBe(true);
    expect(reviewOf(world).flags).toHaveLength(1);
  });
});

describe('CapeSwap protection suite: the same edition number', () => {
  const statue = (id, extra = {}) =>
    integrationListing({
      id,
      title: 'Sideshow Batman Premium Format Figure',
      publicData: { categoryLevel1: 'statues', editionNumber: 142, editionSize: 500 },
      ...extra,
    });
  // The older Edition Number Guard is on by itself: off here, to see what the lock does
  const LOCK = {
    ...SERVER,
    PROTECT_EDITION_LOCK: 'true',
    FIRSTS_EDITION_GUARD_ENABLED: 'false',
  };
  const run = (world, id, env = LOCK) =>
    editionGuard({
      client: world.client,
      listingId: id,
      listing: world.store.get(id),
      env,
      now: LATER,
    });

  it('never closes two that were both for sale before', async () => {
    const world = worldOf([statue(L1), statue(L2, { authorId: 'author-2' })]);
    await start(world, LOCK);
    await run(world, L1);
    await run(world, L2);
    expect([world.of(L1).state, world.of(L2).state]).toEqual(['published', 'published']);
  });

  it('leaves what the older check does for those two as it was', async () => {
    const env = { ...SERVER, PROTECT_EDITION_LOCK: 'true' };
    const world = worldOf([
      statue(L1),
      statue(L2, { authorId: 'author-2', createdAt: '2026-11-01T10:00:00.000Z' }),
    ]);
    await start(world, env);
    await run(world, L1, env);
    expect([world.of(L1).state, world.of(L2).state]).toEqual(['closed', 'published']);
  });

  it('holds the new listing, whichever of the two is looked at', async () => {
    for (const lookedAt of [L1, L2]) {
      restart();
      bucket.files.clear();
      const world = worldOf([statue(L1)]);
      await start(world, LOCK);
      // Made long before as a draft, published now
      world.store.set(L2, statue(L2, { createdAt: '2026-01-01T10:00:00.000Z' }));
      await run(world, lookedAt);
      expect([world.of(L1).state, world.of(L2).state]).toEqual(['published', 'closed']);
      expect(world.of(L2).metadata.editionReview).toMatchObject({
        status: 'pending',
        otherListingId: L1,
        closedByReview: true,
      });
    }
  });
});

describe('CapeSwap protection suite: all listing checks together', () => {
  it('leave a listing that was for sale before as it is', async () => {
    process.env = { ...OLD_ENV, ...ALL };
    const world = worldOf([lego(L1), lego(L2)]);
    await start(world, process.env);
    const done = await runListingChecks({ client: world.client, listingId: L1 });
    expect(done).toMatchObject({ protectionNeeds: [], closed: false, underReview: false });
    world.store.set(L3, lego(L3));
    const later = await runListingChecks({ client: world.client, listingId: L3 });
    expect(later).toMatchObject({ protectionNeeds: ['proof', 'flat-lay'], closed: true });
  });
});
