const queues = require('./reviewQueues');

const listing = (id, metadata, extra = {}) => ({
  id: { uuid: id },
  type: 'listing',
  attributes: { title: `Listing ${id}`, state: 'published', metadata, publicData: {}, ...extra },
  relationships: { images: { data: [] }, author: { data: { id: { uuid: 'u1' } } } },
});

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';

const fakeClient = listings => {
  const posts = [];
  return {
    posts,
    get: jest.fn(async (path, query) => {
      if (path === 'listings/query') {
        return { data: listings, included: [], meta: { totalPages: 1 } };
      }
      if (path === 'listings/show') {
        return { data: listings.find(l => l.id.uuid === query.id) };
      }
      if (path === 'transactions/query') {
        return { data: [], included: [], meta: { totalPages: 1 } };
      }
      return {};
    }),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      return { data: {} };
    }),
  };
};

// Made-up storage settings: the Receipts and Return mismatches queues need storage to be on
const STORAGE = {
  PRIVATE_STORAGE_ENDPOINT: 'https://storage.example.com',
  PRIVATE_STORAGE_BUCKET: 'test-bucket',
  PRIVATE_STORAGE_KEY_ID: 'test-key-id',
  PRIVATE_STORAGE_SECRET: 'test-secret',
};

describe('CapeSwap Firsts review queues', () => {
  const saved = {};
  beforeAll(() => {
    Object.keys(STORAGE).forEach(key => {
      saved[key] = process.env[key];
      process.env[key] = STORAGE[key];
    });
  });
  afterAll(() => {
    Object.keys(STORAGE).forEach(key => {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    });
  });
  beforeEach(() => queues.clearCacheForTests());

  it('lists the waiting listings in their queues', async () => {
    const client = fakeClient([
      listing(A, { matureFlag: 'pending', matureReview: { at: '2026-12-08T10:00:00Z' } }),
      listing(B, { matureFlag: 'cleared' }),
      listing(C, {
        editionReview: { status: 'pending', otherListingId: A, closedByReview: true },
      }),
    ]);
    const value = await queues.listQueues(client, { fresh: true });
    expect(value.mature.map(i => i.id)).toEqual([A]);
    expect(value.edition.map(i => i.id)).toEqual([C]);
    expect(value.edition[0].other.id).toBe(A);
  });

  it('approves a mature flag as mature, and rejecting clears it', async () => {
    const client = fakeClient([listing(A, { matureFlag: 'pending' })]);
    await queues.decide({ client, queue: 'mature', id: A, action: 'approve' });
    expect(client.posts[0].body.metadata.matureFlag).toBe('confirmed');

    const client2 = fakeClient([listing(A, { matureFlag: 'pending' })]);
    await queues.decide({ client: client2, queue: 'mature', id: A, action: 'reject' });
    expect(client2.posts[0].body.metadata.matureFlag).toBe('cleared');
  });

  it('opens a closed edition duplicate again on approve, keeps it closed with a reason on reject', async () => {
    const closed = listing(
      C,
      { editionReview: { status: 'pending', otherListingId: A, closedByReview: true } },
      { state: 'closed' }
    );
    const client = fakeClient([closed]);
    await queues.decide({ client, queue: 'edition', id: C, action: 'approve' });
    expect(client.posts.map(p => p.path)).toEqual(['listings/update', 'listings/open']);

    const client2 = fakeClient([closed]);
    await queues.decide({
      client: client2,
      queue: 'edition',
      id: C,
      action: 'reject',
      reason: ' Same photos ',
    });
    expect(client2.posts.map(p => p.path)).toEqual(['listings/update']);
    expect(client2.posts[0].body.metadata.editionReview).toMatchObject({
      status: 'rejected',
      reason: 'Same photos',
    });
  });

  it('CapeSwap History (17): a changed edition number shows next to the earlier listing', async () => {
    const changed = listing(
      C,
      { editionReview: { status: 'pending', kind: 'history', closedByReview: false, key: '9' } },
      { privateData: { historyFrom: { listingId: B } } }
    );
    const client = fakeClient([listing(B, {}), changed]);
    const value = await queues.listQueues(client, { fresh: true });
    expect(value.edition).toHaveLength(1);
    expect(value.edition[0]).toMatchObject({ id: C, kind: 'history' });
    expect(value.edition[0].other.id).toBe(B);
  });

  it('CapeSwap History (17): approve leaves it open, reject closes it with the reason', async () => {
    const changed = listing(C, {
      editionReview: { status: 'pending', kind: 'history', closedByReview: false, key: '9' },
    });
    const client = fakeClient([changed]);
    await queues.decide({ client, queue: 'edition', id: C, action: 'approve' });
    expect(client.posts.map(p => p.path)).toEqual(['listings/update']);
    expect(client.posts[0].body.metadata.editionReview.status).toBe('approved');

    const client2 = fakeClient([changed]);
    await queues.decide({
      client: client2,
      queue: 'edition',
      id: C,
      action: 'reject',
      reason: 'Not the same piece',
    });
    expect(client2.posts.map(p => p.path)).toEqual(['listings/update', 'listings/close']);
    expect(client2.posts[0].body.metadata.editionReview).toMatchObject({
      status: 'rejected',
      reason: 'Not the same piece',
      closedByReview: true,
    });
  });

  it('shows the store and month only to the team, and makes them public on approve', async () => {
    const receipt = {
      photoKey: `receipt/${'a'.repeat(32)}.jpg`,
      store: 'Sideshow',
      month: '2021-03',
    };
    const waiting = () =>
      listing(A, { receipt: { status: 'pending', at: 'x' } }, { privateData: { receipt } });
    const value = await queues.listQueues(fakeClient([waiting()]), { fresh: true });
    expect(value.receipts[0]).toMatchObject({ id: A, store: 'Sideshow', month: '2021-03' });

    const client = fakeClient([waiting()]);
    await queues.decide({ client, queue: 'receipts', id: A, action: 'approve', now: new Date(0) });
    expect(client.posts[0].body.metadata.receipt).toEqual({
      status: 'approved',
      at: 'x',
      decidedAt: '1970-01-01T00:00:00.000Z',
      store: 'Sideshow',
      month: '2021-03',
    });

    const client2 = fakeClient([waiting()]);
    await queues.decide({ client: client2, queue: 'receipts', id: A, action: 'reject' });
    expect(client2.posts[0].body.metadata.receipt.status).toBe('rejected');
    expect(client2.posts[0].body.metadata.receipt.store).toBeUndefined();
    expect(client2.posts[0].body.metadata.receipt.month).toBeUndefined();
  });

  it('refuses rows that are not waiting', async () => {
    const client = fakeClient([listing(A, {})]);
    const result = await queues.decide({ client, queue: 'receipts', id: A, action: 'approve' });
    expect(result).toEqual({ ok: false, error: 'nothing-to-review' });
    expect(client.posts).toEqual([]);
  });
});

describe('CapeSwap Firsts review queues: Return Fingerprint (16)', () => {
  const TX = '00000000-0000-4000-8000-0000000000e1';
  const fp = c => `fingerprint/${c.repeat(32)}.jpg`;
  const sellerListing = (fingerprint = []) => ({
    id: { uuid: A },
    type: 'listing',
    attributes: { title: 'Statue', state: 'closed', privateData: { fingerprint }, metadata: {} },
    relationships: { images: { data: [] }, author: { data: { id: { uuid: 'u1' } } } },
  });
  const twoSpots = [
    { name: 'Base number', photoKey: fp('a') },
    { name: 'Left boot scuff', photoKey: fp('b') },
  ];
  const order = (attributes = {}) => ({
    id: { uuid: TX },
    type: 'transaction',
    attributes: { lastTransition: 'transition/dispute', metadata: {}, ...attributes },
    relationships: { listing: { data: { id: { uuid: A }, type: 'listing' } } },
  });
  const txClient = (tx, listing) => {
    const posts = [];
    return {
      posts,
      get: jest.fn(async path => {
        if (path === 'transactions/query') {
          return { data: [tx], included: [listing], meta: { totalPages: 1 } };
        }
        if (path === 'transactions/show') {
          return { data: tx, included: [listing] };
        }
        if (path === 'listings/query') {
          return { data: [], included: [], meta: { totalPages: 1 } };
        }
        return {};
      }),
      post: jest.fn(async (path, body) => {
        posts.push({ path, body });
        return { data: {} };
      }),
    };
  };
  const saved = {};
  beforeAll(() => {
    Object.keys(STORAGE).forEach(key => {
      saved[key] = process.env[key];
      process.env[key] = STORAGE[key];
    });
  });
  afterAll(() => {
    Object.keys(STORAGE).forEach(key => {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    });
  });
  beforeEach(() => queues.clearCacheForTests());

  it('lists a claim for the return decision, with the spot names only', async () => {
    const value = await queues.listQueues(txClient(order(), sellerListing(twoSpots)), {
      fresh: true,
    });
    expect(value.returns).toEqual([
      expect.objectContaining({
        id: TX,
        kind: 'approve',
        spots: [{ name: 'Base number' }, { name: 'Left boot scuff' }],
      }),
    ]);
  });

  it('approving the return asks the buyer for photos of the named spots first', async () => {
    const client = txClient(order(), sellerListing(twoSpots));
    const now = new Date('2026-12-08T12:00:00.000Z');
    await queues.decide({ client, queue: 'returns', id: TX, action: 'approve', now });
    expect(client.posts[0]).toEqual({
      path: 'transactions/update_metadata',
      body: {
        id: TX,
        metadata: {
          returnFingerprint: {
            status: 'photos-needed',
            spots: ['Base number', 'Left boot scuff'],
            approvedAt: '2026-12-08T12:00:00.000Z',
          },
        },
      },
    });
  });

  it('without a fingerprint, the seller is told to send the label within a day', async () => {
    const client = txClient(order(), sellerListing([]));
    const now = new Date('2026-12-08T12:00:00.000Z');
    await queues.decide({ client, queue: 'returns', id: TX, action: 'approve', now });
    expect(client.posts[0].body.metadata.returnFingerprint).toEqual({
      status: 'label-due',
      spots: [],
      approvedAt: '2026-12-08T12:00:00.000Z',
      labelDueBy: '2026-12-09T12:00:00.000Z',
    });

    const client2 = txClient(order(), sellerListing(twoSpots));
    await queues.decide({ client: client2, queue: 'returns', id: TX, action: 'reject', now });
    expect(client2.posts[0].body.metadata.returnFingerprint.status).toBe('declined');
  });

  it('a mismatch shows both sides, and the team decides', async () => {
    const mismatch = order({
      lastTransition: 'transition/dispute',
      metadata: {
        returnFingerprint: {
          status: 'mismatch',
          spots: ['Base number', 'Left boot scuff'],
          buyerPhotos: [
            { photoKey: `return-photo/${'c'.repeat(32)}.jpg` },
            { photoKey: `return-photo/${'d'.repeat(32)}.jpg` },
          ],
          comparedAt: 'x',
          reason: 'No scuff',
        },
      },
    });
    const value = await queues.listQueues(txClient(mismatch, sellerListing(twoSpots)), {
      fresh: true,
    });
    const row = value.returns[0];
    expect(row).toMatchObject({ kind: 'mismatch', reason: 'No scuff' });
    expect(row.spots[1].name).toBe('Left boot scuff');
    expect(row.spots[1].sellerUrl).toContain(`fingerprint/${'b'.repeat(32)}.jpg`);
    expect(row.spots[1].buyerUrl).toContain(`return-photo/${'d'.repeat(32)}.jpg`);

    const client = txClient(mismatch, sellerListing(twoSpots));
    await queues.decide({ client, queue: 'returns', id: TX, action: 'reject' });
    expect(client.posts[0].body.metadata.returnFingerprint.status).toBe('cleared');
  });

  it('leaves orders that are not claims alone', async () => {
    const delivered = order({ lastTransition: 'transition/mark-delivered' });
    const value = await queues.listQueues(txClient(delivered, sellerListing(twoSpots)), {
      fresh: true,
    });
    expect(value.returns).toEqual([]);
    const result = await queues.decide({
      client: txClient(delivered, sellerListing(twoSpots)),
      queue: 'returns',
      id: TX,
      action: 'approve',
    });
    expect(result).toEqual({ ok: false, error: 'nothing-to-review' });
  });
});
