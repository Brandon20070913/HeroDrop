/**
 * CapeSwap feature 8, Reused photo catcher. Sharetribe is faked and the photos are small
 * made-up pictures (fixtures/): nothing goes over the network.
 */
const fs = require('fs');
const path = require('path');

const fingerprint = require('./photoFingerprint');
const photoReuse = require('./photoReuse');
const reviewStore = require('./reviewStore');
const flags = require('./flags');
const listingChecks = require('./listingChecks');
const { WATCHED_FEATURES } = require('./listingWatcher');
const { fakeIntegration, integrationListing } = require('../capeswapAi/oneTapTestHelpers');

const photo = name => fs.readFileSync(path.join(__dirname, 'fixtures', `${name}.jpg`));
const PHOTOS = {
  figure: photo('photo-figure'),
  // The same picture, made smaller and saved again at a lower quality
  copy: photo('photo-figure-copy'),
  other: photo('photo-other'),
  plain: photo('photo-plain'),
};

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const C = 'cccccccc-0000-4000-8000-000000000003';
const D = 'dddddddd-0000-4000-8000-000000000004';
const E = 'eeeeeeee-0000-4000-8000-000000000005';

// image id => which picture
const IMAGE_PHOTOS = {
  'img-a1': 'figure',
  'img-a2': 'plain',
  'img-b1': 'copy',
  'img-c1': 'copy',
  'img-d1': 'other',
  'img-e1': 'figure',
};
const imageResource = id => ({
  id: { uuid: id },
  type: 'image',
  attributes: {
    variants: { 'scaled-small': { url: `https://img.example/${id}.jpg`, width: 320 } },
  },
});

const env = process.env;
let logSpy;
let fetched;

const setup = listings =>
  fakeIntegration(listings, { included: Object.keys(IMAGE_PHOTOS).map(imageResource) });

beforeEach(() => {
  process.env = {
    ...env,
    PHOTO_REUSE_CHECK_ENABLED: 'true',
    SHARETRIBE_INTEGRATION_CLIENT_ID: 'fake-id',
    SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'fake-secret',
  };
  logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  fetched = [];
  photoReuse.setPhotoFetcherForTests(async url => {
    fetched.push(url);
    const id = url.match(/\/(img-[a-z0-9]+)\.jpg$/)[1];
    return PHOTOS[IMAGE_PHOTOS[id]];
  });
  photoReuse.clearForTests();
  reviewStore.clearCacheForTests();
  listingChecks.clearForTests();
});

afterEach(() => {
  process.env = env;
  logSpy.mockRestore();
  photoReuse.setPhotoFetcherForTests(null);
});

describe('Reused photo catcher: fingerprints', () => {
  it('gives the same photo, resized and saved again, nearly the same fingerprint', () => {
    const a = fingerprint.fingerprintJpeg(PHOTOS.figure);
    const b = fingerprint.fingerprintJpeg(PHOTOS.copy);
    const c = fingerprint.fingerprintJpeg(PHOTOS.other);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(fingerprint.isSamePhoto(a, b)).toBe(true);
    expect(fingerprint.isSamePhoto(a, c)).toBe(false);
    expect(fingerprint.distance(a, c)).toBeGreaterThan(15);
  });

  it('gives no fingerprint to a plain photo or a file that is not a JPEG', () => {
    expect(fingerprint.fingerprintJpeg(PHOTOS.plain)).toBeNull();
    expect(fingerprint.fingerprintJpeg(Buffer.from('not a photo at all'))).toBeNull();
    expect(fingerprint.fingerprintJpeg(PHOTOS.figure.subarray(0, 300))).toBeNull();
  });
});

describe('Reused photo catcher: checking a listing', () => {
  const LISTINGS = {
    // The first seller's listing, already sold (closed): its photos are still compared
    A: integrationListing({
      id: A,
      authorId: 'seller-1',
      title: 'Spider-Man figure',
      state: 'closed',
      imageIds: ['img-a1', 'img-a2'],
    }),
    // Another seller using the same photo
    B: integrationListing({ id: B, authorId: 'seller-2', title: 'Spidey', imageIds: ['img-b1'] }),
    // The first seller using their own photo again
    C: integrationListing({
      id: C,
      authorId: 'seller-1',
      title: 'Spider-Man',
      imageIds: ['img-c1'],
    }),
    // Another seller with a different photo
    D: integrationListing({ id: D, authorId: 'seller-3', title: 'Groot', imageIds: ['img-d1'] }),
  };
  const listings = (...names) => names.map(n => LISTINGS[n]);

  it("flags another seller's copy for review, with both listings, and leaves it open", async () => {
    const integration = setup(listings('A', 'B', 'D'));
    const result = await photoReuse.checkPhotoReuse({ client: integration.client, listingId: B });
    expect(result.matched).toBe(1);
    const b = integration.store.get(B);
    expect(b.attributes.state).toBe('published');
    expect(integration.writes.some(w => w.path === 'listings/close')).toBe(false);
    const review = flags.reviewOf(b.attributes.metadata);
    expect(review.state).toBe('open');
    expect(review.flags).toEqual([
      expect.objectContaining({
        kind: 'photo-reuse',
        otherListingId: A,
        imageIds: ['img-b1', 'img-a1'],
      }),
    ]);
    // The fingerprints are saved in the listing's metadata
    expect(b.attributes.metadata[photoReuse.PRINTS_KEY].images['img-b1']).toMatch(/^[0-9a-f]{16}$/);
    // Both listings show side by side on /admin/review
    const list = await reviewStore.listForReview(integration.client, { fresh: true });
    const item = list.items.find(i => i.listing.id === B);
    expect(item.others.map(o => o.id)).toEqual([A]);
  });

  it('lets a seller use their own photos again, and lets different photos through', async () => {
    const integration = setup(listings('A', 'C', 'D'));
    expect(
      (await photoReuse.checkPhotoReuse({ client: integration.client, listingId: C })).matched
    ).toBe(0);
    expect(
      (await photoReuse.checkPhotoReuse({ client: integration.client, listingId: D })).matched
    ).toBe(0);
    expect(flags.reviewOf(integration.store.get(C).attributes.metadata).state).toBeNull();
    expect(flags.reviewOf(integration.store.get(D).attributes.metadata).state).toBeNull();
  });

  it('reads each photo once: saved fingerprints are used again', async () => {
    const integration = setup(listings('A', 'B', 'C', 'D'));
    await photoReuse.checkPhotoReuse({ client: integration.client, listingId: D });
    const firstRound = fetched.length;
    photoReuse.clearForTests();
    await photoReuse.checkPhotoReuse({ client: integration.client, listingId: D });
    expect(fetched.length).toBe(firstRound);
  });

  it('does not flag a pair again once the owner approved it', async () => {
    const integration = setup(listings('A', 'B', 'D'));
    await photoReuse.checkPhotoReuse({ client: integration.client, listingId: B });
    await reviewStore.approve({ client: integration.client, listingId: B });
    expect(flags.reviewOf(integration.store.get(B).attributes.metadata).state).toBe('approved');
    await photoReuse.checkPhotoReuse({ client: integration.client, listingId: B });
    expect(flags.reviewOf(integration.store.get(B).attributes.metadata).state).toBe('approved');
    // A third seller copying the same photo is still caught
    integration.store.set(
      E,
      integrationListing({ id: E, authorId: 'seller-4', title: 'Spider', imageIds: ['img-e1'] })
    );
    photoReuse.clearForTests();
    const third = await photoReuse.checkPhotoReuse({ client: integration.client, listingId: E });
    expect(third.matched).toBe(2);
  });

  it('skips collection items, and listings that are not live', async () => {
    const integration = setup([
      ...listings('A', 'B', 'C', 'D'),
      integrationListing({
        id: E,
        authorId: 'seller-4',
        title: 'My Spider-Man',
        publicData: { listingType: 'capeswap-collection' },
        imageIds: ['img-e1'],
      }),
    ]);
    expect(
      (await photoReuse.checkPhotoReuse({ client: integration.client, listingId: E })).skipped
    ).toBe('collection');
    expect(
      (await photoReuse.checkPhotoReuse({ client: integration.client, listingId: A })).skipped
    ).toBe('not-live');
  });
});

describe('Reused photo catcher: in the listing checks', () => {
  it('runs from the listing checks and the watcher when switched on', async () => {
    expect(WATCHED_FEATURES).toContain('photoReuse');
    const integration = setup([
      integrationListing({
        id: A,
        authorId: 'seller-1',
        title: 'Spider-Man',
        imageIds: ['img-a1'],
      }),
      integrationListing({ id: B, authorId: 'seller-2', title: 'Spidey', imageIds: ['img-b1'] }),
    ]);
    const result = await listingChecks.runListingChecks({
      client: integration.client,
      listingId: B,
    });
    expect(result.photoReuse).toBe(1);
    expect(result.underReview).toBe(true);
    expect(result.closed).toBe(false);
  });

  it('does nothing with the switch off, or without the Integration API keys', async () => {
    const integration = setup([
      integrationListing({
        id: A,
        authorId: 'seller-1',
        title: 'Spider-Man',
        imageIds: ['img-a1'],
      }),
      integrationListing({ id: B, authorId: 'seller-2', title: 'Spidey', imageIds: ['img-b1'] }),
    ]);
    process.env.PHOTO_REUSE_CHECK_ENABLED = 'false';
    let result = await listingChecks.runListingChecks({ client: integration.client, listingId: B });
    expect(result.photoReuse).toBeUndefined();
    process.env.PHOTO_REUSE_CHECK_ENABLED = 'true';
    delete process.env.SHARETRIBE_INTEGRATION_CLIENT_ID;
    result = await listingChecks.runListingChecks({ client: integration.client, listingId: B });
    expect(result.photoReuse).toBeUndefined();
    expect(fetched).toHaveLength(0);
  });
});
