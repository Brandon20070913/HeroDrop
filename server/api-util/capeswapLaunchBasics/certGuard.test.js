const { certGuard } = require('./certGuard');

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b2';
const C = '00000000-0000-4000-8000-0000000000c3';

const ON = { LAUNCH_CERT_CHECK_ENABLED: 'true' };
const NOW = Date.parse('2026-12-13T10:00:00.000Z');
const AT = '2026-12-13T10:00:00.000Z';

const listing = (id, attributes = {}, stock) => ({
  id: { uuid: id },
  type: 'listing',
  attributes: {
    title: 'X-Men #1',
    state: 'published',
    createdAt: '2026-11-01T00:00:00.000Z',
    publicData: { gradingCompany: 'cgc', gradeScore: '9.8', certNumber: '4363925001' },
    metadata: {},
    ...attributes,
  },
  relationships:
    stock === undefined ? {} : { currentStock: { data: { id: { uuid: `stock-${id}` } } } },
});

const stockOf = (id, quantity) => ({
  id: { uuid: `stock-${id}` },
  type: 'stock',
  attributes: { quantity },
});

// A fake Integration API client: listings/query answers with `listings`, writes are recorded
const fakeClient = (listings, included = []) => {
  const posts = [];
  return {
    posts,
    get: jest.fn(async path => {
      if (path === 'listings/query') {
        return { data: listings, included, meta: { totalPages: 1 } };
      }
      return {};
    }),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      return { data: {} };
    }),
  };
};

beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterAll(() => {
  console.log.mockRestore();
});

describe('Launch basics, Build 2: duplicate certificate check', () => {
  it('does nothing while Build 2 is off', async () => {
    const self = listing(A);
    const client = fakeClient([self, listing(B)]);
    expect(await certGuard({ client, listingId: A, listing: self, env: {}, now: NOW })).toBe(null);
    expect(client.get).not.toHaveBeenCalled();
    expect(client.posts).toEqual([]);
  });

  it('holds both listings with the same company and number, spaces and dashes aside', async () => {
    const older = listing(B, {
      createdAt: '2026-10-01T00:00:00.000Z',
      publicData: { gradingCompany: 'cgc', gradeScore: '9.6', certNumber: '4363925-001' },
    });
    const self = listing(A);
    const client = fakeClient([self, older]);
    const done = await certGuard({ client, listingId: A, listing: self, env: ON, now: NOW });
    expect(done).toBe('held');
    const review = otherListingId => ({
      certReview: {
        status: 'pending',
        otherListingId,
        key: 'cgc:4363925001',
        closedByReview: true,
        at: AT,
      },
    });
    expect(client.posts).toEqual([
      { path: 'listings/update', body: { id: A, metadata: review(B) } },
      { path: 'listings/close', body: { id: A } },
      { path: 'listings/update', body: { id: B, metadata: review(A) } },
      { path: 'listings/close', body: { id: B } },
    ]);
  });

  it("doesn't close a listing that waits for approval, but still holds it", async () => {
    const self = listing(A, { state: 'pendingApproval' });
    const client = fakeClient([self, listing(B)]);
    await certGuard({ client, listingId: A, listing: self, env: ON, now: NOW });
    expect(client.posts.map(p => `${p.path} ${p.body.id}`)).toEqual([
      `listings/update ${A}`,
      `listings/update ${B}`,
      `listings/close ${B}`,
    ]);
    expect(client.posts[0].body.metadata.certReview.closedByReview).toBe(false);
  });

  it('leaves different numbers, different companies and "other" alone', async () => {
    const self = listing(A);
    const client = fakeClient([
      self,
      listing(B, { publicData: { gradingCompany: 'cgc', certNumber: '4363925002' } }),
      listing(C, { publicData: { gradingCompany: 'psa', certNumber: '4363925001' } }),
    ]);
    expect(await certGuard({ client, listingId: A, listing: self, env: ON, now: NOW })).toBe(null);
    const other = listing(A, { publicData: { gradingCompany: 'other', certNumber: '1' } });
    const client2 = fakeClient([
      other,
      listing(B, { publicData: { gradingCompany: 'other', certNumber: '1' } }),
    ]);
    expect(await certGuard({ client: client2, listingId: A, listing: other, env: ON })).toBe(null);
    expect(client.posts).toEqual([]);
    expect(client2.posts).toEqual([]);
  });

  it('leaves out sold-out listings, closed listings and collection items', async () => {
    const self = listing(A, {}, 1);
    const client = fakeClient(
      [
        self,
        listing(B, {}, 0),
        listing(C, { state: 'closed' }),
        listing('d', {
          publicData: {
            listingType: 'capeswap-collection',
            certNumber: '4363925001',
            gradingCompany: 'cgc',
          },
        }),
      ],
      [stockOf(A, 1), stockOf(B, 0)]
    );
    expect(await certGuard({ client, listingId: A, listing: self, env: ON, now: NOW })).toBe(null);
    expect(client.posts).toEqual([]);
  });

  it("doesn't check a sold-out listing itself", async () => {
    const self = listing(A, {}, 0);
    const client = fakeClient([self, listing(B)], [stockOf(A, 0)]);
    expect(await certGuard({ client, listingId: A, listing: self, env: ON, now: NOW })).toBe(null);
    expect(client.posts).toEqual([]);
  });

  it('sends nothing new for a pair the team has already seen', async () => {
    const self = listing(A, {
      metadata: { certReview: { status: 'approved', otherListingId: B } },
    });
    const client = fakeClient([self, listing(B)]);
    expect(await certGuard({ client, listingId: A, listing: self, env: ON, now: NOW })).toBe(null);
    expect(client.posts).toEqual([]);
  });

  it('matches a listing already held, without changing that one', async () => {
    const held = listing(B, {
      state: 'closed',
      metadata: { certReview: { status: 'pending', otherListingId: C, closedByReview: true } },
    });
    const self = listing(A);
    const client = fakeClient([self, held]);
    expect(await certGuard({ client, listingId: A, listing: self, env: ON, now: NOW })).toBe(
      'held'
    );
    expect(client.posts.map(p => `${p.path} ${p.body.id}`)).toEqual([
      `listings/update ${A}`,
      `listings/close ${A}`,
    ]);
    expect(client.posts[0].body.metadata.certReview.otherListingId).toBe(B);
  });
});
