const { fakeIntegration, integrationListing } = require('../capeswapAi/oneTapTestHelpers');
const { guardListing } = require('./listingGuard');
const { runListingChecks, clearForTests } = require('../capeswapReview/listingChecks');
const reviewStore = require('../capeswapReview/reviewStore');
const photoReuse = require('../capeswapReview/photoReuse');
const { editionGuard } = require('../capeswapFirsts/editionGuard');

const L1 = '00000000-0000-4000-8000-0000000000a1';
const L2 = '00000000-0000-4000-8000-0000000000b2';
const NOW = Date.parse('2026-12-21T10:00:00.000Z');
const ENV = {
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'secret',
};
const ALL = {
  ...ENV,
  PROTECT_PROOF_CODE: 'true',
  PROTECT_EDITION_LOCK: 'true',
  PROTECT_FLAT_LAY: 'true',
  PROTECT_CERT_PHOTO: 'true',
};

const seller = (id, successfulSales, extra = {}) => ({
  type: 'user',
  id,
  attributes: { profile: { metadata: { successfulSales } }, ...extra },
});

const worldOf = (listings, users) =>
  fakeIntegration(listings, { included: users, realShape: true });

const OLD = { ...process.env };
beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  clearForTests();
});
afterEach(() => {
  console.log.mockRestore();
  process.env = { ...OLD };
});

describe('CapeSwap protection suite: the listing guard', () => {
  const lego = extra =>
    integrationListing({
      id: L1,
      title: 'LEGO 76178 Daily Bugle',
      price: { amount: 30000, currency: 'USD' },
      publicData: { categoryLevel1: 'lego-sets', box: 'opened', contents: 'complete' },
      imageIds: ['p1', 'p2'],
      ...extra,
    });

  it('does nothing while every switch is off', async () => {
    const { client, writes } = worldOf([lego()], [seller('author-1', 0)]);
    expect(await guardListing({ client, listingId: L1, env: ENV, now: NOW })).toBe(null);
    expect(writes).toEqual([]);
  });

  it('closes a live listing without its code photo and flat lay, and says why', async () => {
    const { client, store } = worldOf([lego()], [seller('author-1', 0)]);
    const done = await guardListing({ client, listingId: L1, env: ALL, now: NOW });
    expect(done).toEqual({ needs: ['proof', 'flat-lay'], closed: true });
    const { state, metadata } = store.get(L1).attributes;
    expect(state).toBe('closed');
    expect(metadata.capeswapProtectionHold).toEqual({
      needs: ['proof', 'flat-lay'],
      at: '2026-12-21T10:00:00.000Z',
      closed: true,
    });
  });

  it('opens it again by itself once nothing is missing', async () => {
    const { client, store } = worldOf([lego()], [seller('author-1', 0)]);
    await guardListing({ client, listingId: L1, env: ALL, now: NOW });
    const l = store.get(L1).attributes;
    l.metadata.photoProof = { imageId: 'p1' };
    l.publicData.capeswapProtectionPhotos = { flatLay: 'p2' };
    const done = await guardListing({ client, listingId: L1, env: ALL, now: NOW });
    expect(done).toMatchObject({ needs: [], reopened: true });
    expect(store.get(L1).attributes.state).toBe('published');
    expect(store.get(L1).attributes.metadata.capeswapProtectionHold).toBeUndefined();
  });

  it('never opens a listing the team keeps closed', async () => {
    const { client, store } = worldOf([lego()], [seller('author-1', 0)]);
    await guardListing({ client, listingId: L1, env: ALL, now: NOW });
    const l = store.get(L1).attributes;
    l.metadata.photoProof = { imageId: 'p1' };
    l.metadata.capeswapReview = { state: 'kept-closed', flags: [], closedByReview: true };
    l.publicData.capeswapProtectionPhotos = { flatLay: 'p2' };
    await guardListing({ client, listingId: L1, env: ALL, now: NOW });
    expect(store.get(L1).attributes.state).toBe('closed');
  });

  it('opens what it held when the switches are turned off', async () => {
    const { client, store } = worldOf([lego()], [seller('author-1', 0)]);
    await guardListing({ client, listingId: L1, env: ALL, now: NOW });
    await guardListing({ client, listingId: L1, env: ENV, now: NOW });
    expect(store.get(L1).attributes.state).toBe('published');
  });

  it("leaves a seller's own closed listing and a draft alone", async () => {
    for (const state of ['closed', 'draft']) {
      const { client, writes } = worldOf([lego({ state })], [seller('author-1', 0)]);
      expect(await guardListing({ client, listingId: L1, env: ALL, now: NOW })).toBe(null);
      expect(writes).toEqual([]);
    }
  });

  it('keeps a listing held while its code photo waits, and lets it go with Approve', async () => {
    Object.assign(process.env, ALL, { PROTECT_FLAT_LAY: '' });
    const { client, store } = worldOf(
      [lego({ metadata: { photoProofPending: { imageId: 'p1', date: '2026-12-21' } } })],
      [seller('author-1', 0)]
    );
    const first = await runListingChecks({ client, listingId: L1, now: NOW });
    expect(first.protectionNeeds).toEqual(['proof-waiting']);
    expect(first.closed).toBe(true);
    await reviewStore.approveProof({ client, listingId: L1 });
    await guardListing({ client, listingId: L1, now: NOW });
    expect(store.get(L1).attributes.state).toBe('published');
  });
});

describe('CapeSwap protection suite: a held listing is checked again before it goes live', () => {
  const statue = (id, createdAt, publicData, extra = {}) =>
    integrationListing({
      id,
      title: 'Sideshow Hulk Premium Format statue',
      createdAt,
      authorId: `seller-${id.slice(-2)}`,
      price: { amount: 60000, currency: 'USD' },
      publicData: { categoryLevel1: 'statues', ...publicData },
      imageIds: ['p1'],
      ...extra,
    });
  const NUMBER = { editionNumber: 12, editionSize: 500 };
  const setUp = extra => {
    Object.assign(process.env, ENV, {
      PROTECT_EDITION_LOCK: 'true',
      PROTECT_PROOF_CODE: 'true',
      KNOCKOFF_CHECK_ENABLED: 'false',
      FEATURE_SELLER_LIMITS_ENABLED: 'false',
      FEATURE_PRICE_CHECK_ENABLED: 'false',
      FIRSTS_FAMILY_MODE_ENABLED: 'false',
      ANTHROPIC_API_KEY: ' ',
      ...extra,
    });
    return worldOf(
      [statue(L2, '2026-12-01T10:00:00.000Z', NUMBER), statue(L1, '2026-12-03T10:00:00.000Z', {})],
      [seller('seller-a1', 0), seller('seller-b2', 0)]
    );
  };
  const finish = attributes => {
    Object.assign(attributes.publicData, NUMBER, {
      capeswapProtectionPhotos: { edition: 'p1' },
    });
    attributes.metadata.photoProof = { imageId: 'p1' };
  };

  it('stays closed when its new edition number is already on another listing', async () => {
    const { client, store } = setUp();
    const mine = () => store.get(L1).attributes;
    const first = await runListingChecks({ client, listingId: L1, now: NOW });
    expect(first.closed).toBe(true);
    finish(mine());
    await guardListing({ client, listingId: L1, now: NOW });
    expect(mine().state).toBe('closed');
    expect(mine().metadata.editionReview).toMatchObject({
      status: 'pending',
      otherListingId: L2,
      closedByReview: true,
    });
    // Nothing is missing any more: from here on it waits for the team, not for the seller
    expect(mine().metadata.capeswapProtectionHold).toBeUndefined();
  });

  it('is looked through for copy words again', async () => {
    const { client, store } = setUp({ KNOCKOFF_CHECK_ENABLED: 'true' });
    store.delete(L2);
    const mine = () => store.get(L1).attributes;
    await runListingChecks({ client, listingId: L1, now: NOW });
    finish(mine());
    mine().title = 'Sideshow Hulk Premium Format statue KO recast';
    await guardListing({ client, listingId: L1, now: NOW });
    expect(mine().metadata.capeswapReview.flags.map(f => f.kind)).toContain('knockoff');
  });

  it('closes again, and keeps its note, when a check could not run', async () => {
    const { client, store } = setUp();
    const mine = () => store.get(L1).attributes;
    await runListingChecks({ client, listingId: L1, now: NOW });
    finish(mine());
    const { get } = client;
    let live = false;
    client.get = async (path, query) => {
      live = live || mine().state === 'published';
      if (live) {
        throw Object.assign(new Error('down'), { status: 503 });
      }
      return get(path, query);
    };
    await expect(guardListing({ client, listingId: L1, now: NOW })).rejects.toThrow('down');
    expect(mine().state).toBe('closed');
    expect(mine().metadata.capeswapProtectionHold.closed).toBe(true);
  });
});

describe('CapeSwap protection suite: reused photos', () => {
  const setPrints = prints => ({
    capeswapPhotoPrints: { v: 1, images: prints },
  });

  it("holds a listing whose photo is another seller's, for the review queue", async () => {
    const prints = ['a1b2c3d4e5f60718', 'a1b2c3d4e5f60719'];
    const mine = integrationListing({
      id: L1,
      authorId: 'author-1',
      imageIds: ['p1'],
      metadata: setPrints({ p1: prints[0] }),
    });
    const theirs = integrationListing({
      id: L2,
      authorId: 'author-2',
      title: 'Their listing',
      imageIds: ['q1'],
      metadata: setPrints({ q1: prints[1] }),
    });
    const included = [
      seller('author-1', 50),
      { type: 'image', id: 'p1', attributes: { variants: {} } },
      { type: 'image', id: 'q1', attributes: { variants: {} } },
    ];
    for (const [lock, state] of [['true', 'closed'], ['', 'published']]) {
      process.env = { ...OLD, ...ENV, PROTECT_EDITION_LOCK: lock };
      photoReuse.clearForTests();
      const { client, store } = fakeIntegration([mine, theirs], { included });
      const found = photoReuse.printsOf(mine.attributes.metadata);
      expect(Object.keys(found)).toEqual(['p1']);
      const { matched } = await photoReuse.checkPhotoReuse({ client, listingId: L1, now: NOW });
      expect(matched).toBe(1);
      const after = store.get(L1).attributes;
      expect(after.state).toBe(state);
      expect(after.metadata.capeswapReview.flags[0]).toMatchObject({
        kind: 'photo-reuse',
        otherListingId: L2,
      });
    }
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
  const LOCK = { ...ENV, PROTECT_EDITION_LOCK: 'true' };
  const run = (world, env = LOCK) =>
    editionGuard({
      client: world.client,
      listingId: L1,
      listing: world.store.get(L1),
      env,
      now: NOW,
    });

  it('holds the newer of two live listings, even when the edition sizes differ', async () => {
    const world = worldOf(
      [
        statue(L1),
        statue(L2, {
          authorId: 'author-2',
          createdAt: '2026-11-01T10:00:00.000Z',
          publicData: { categoryLevel1: 'statues', editionNumber: 142, editionSize: 501 },
        }),
      ],
      []
    );
    expect(await run(world)).toBe('held');
    expect(world.store.get(L1).attributes.state).toBe('closed');
    expect(world.store.get(L2).attributes.state).toBe('published');
  });

  it('holds a listing with the number of one that was kept closed', async () => {
    const world = worldOf(
      [
        statue(L1),
        statue(L2, {
          state: 'closed',
          // Newer than the live one: the live one is held all the same
          createdAt: '2026-12-20T10:00:00.000Z',
          metadata: { capeswapReview: { state: 'kept-closed', flags: [] } },
        }),
      ],
      []
    );
    expect(await run(world)).toBe('held');
    expect(world.store.get(L1).attributes.metadata.editionReview).toMatchObject({
      status: 'pending',
      otherListingId: L2,
      banned: true,
      closedByReview: true,
    });
  });

  it("holds a listing with the number of a banned seller's listing", async () => {
    const world = fakeIntegration([statue(L1), statue(L2, { state: 'closed', authorId: 'bad' })], {
      included: [seller('bad', 0, { banned: true })],
    });
    const { client } = world;
    const get = client.get;
    client.get = async (path, query) => {
      const res = await get(path, query);
      return path === 'listings/query'
        ? {
            ...res,
            data: res.data.map(l => ({
              ...l,
              relationships: {
                author: { data: { id: l.relationships.author.data.id.uuid, type: 'user' } },
              },
            })),
          }
        : res;
    };
    expect(await run(world)).toBe('held');
  });

  it('finds a third listing after the team let two pass side by side', async () => {
    const L3 = '00000000-0000-4000-8000-0000000000c3';
    const world = worldOf(
      [
        statue(L1),
        statue(L2, { createdAt: '2026-11-01T10:00:00.000Z' }),
        statue(L3, { createdAt: '2026-11-02T10:00:00.000Z' }),
      ],
      []
    );
    const mine = () => world.store.get(L1).attributes;
    const approve = () => {
      mine().metadata.editionReview = { ...mine().metadata.editionReview, status: 'approved' };
      mine().state = 'published';
    };
    expect(await run(world)).toBe('held');
    approve();
    expect(await run(world)).toBe('held');
    expect(mine().metadata.editionReview.otherListingId).toBe(L3);
    approve();
    // Both pairs were approved: it stays live, however often it is looked at
    expect(await run(world)).toBe('not-unique');
    expect(await run(world)).toBe('not-unique');
    expect(mine().state).toBe('published');
  });

  it('never closes an approved listing again while the lock is off', async () => {
    const L3 = '00000000-0000-4000-8000-0000000000c3';
    const world = worldOf(
      [
        statue(L1),
        statue(L2, { createdAt: '2026-11-01T10:00:00.000Z' }),
        statue(L3, { createdAt: '2026-11-02T10:00:00.000Z' }),
      ],
      []
    );
    const off = { ...ENV, FIRSTS_EDITION_GUARD_ENABLED: 'true' };
    const mine = () => world.store.get(L1).attributes;
    expect(await run(world, off)).toBe('held');
    mine().metadata.editionReview = { ...mine().metadata.editionReview, status: 'approved' };
    mine().state = 'published';
    expect(await run(world, off)).toBe('not-unique');
    expect(mine().state).toBe('published');
  });

  it('lets a plain closed (sold or ended) listing go by', async () => {
    const world = worldOf([statue(L1), statue(L2, { state: 'closed' })], []);
    expect(await run(world)).toBe('unique');
  });
});
