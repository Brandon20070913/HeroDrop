const { editionGuard } = require('./editionGuard');

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b2';
const C = '00000000-0000-4000-8000-0000000000c3';

const listing = (id, attributes = {}) => ({
  id: { uuid: id },
  attributes: {
    title: 'Batman Arkham Knight premium format',
    state: 'published',
    createdAt: '2026-11-01T00:00:00.000Z',
    publicData: { editionNumber: 123, editionSize: 1000 },
    metadata: {},
    ...attributes,
  },
});

// A fake Integration API client: listings/query answers with `listings`, writes are recorded
const fakeClient = listings => {
  const posts = [];
  return {
    posts,
    get: jest.fn(async path => {
      if (path === 'listings/query') {
        return { data: listings, meta: { totalPages: 1 } };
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

const NOW = Date.parse('2026-12-08T10:00:00.000Z');
const AT = '2026-12-08T10:00:00.000Z';

describe('CapeSwap Firsts: Edition Number Guard (6)', () => {
  it('marks a listing with no match "Unique on CapeSwap"', async () => {
    const self = listing(A);
    const other = listing(B, { publicData: { editionNumber: 124, editionSize: 1000 } });
    const client = fakeClient([self, other]);
    const done = await editionGuard({ client, listingId: A, listing: self, env: {}, now: NOW });
    expect(done).toBe('unique');
    expect(client.posts).toEqual([
      {
        path: 'listings/update',
        body: { id: A, metadata: { editionCheck: { key: '123/1000', unique: true, at: AT } } },
      },
    ]);
  });

  it("doesn't write again when it is already marked unique for the same numbers", async () => {
    const self = listing(A, {
      metadata: { editionCheck: { key: '123/1000', unique: true, at: 'x' } },
    });
    const client = fakeClient([self]);
    expect(await editionGuard({ client, listingId: A, listing: self, env: {}, now: NOW })).toBe(
      null
    );
    expect(client.posts).toEqual([]);
  });

  it('closes the newer of two matching listings and sends both to the queue', async () => {
    const older = listing(B, {
      title: 'Arkham Knight Batman premium format statue',
      createdAt: '2026-10-01T00:00:00.000Z',
    });
    const self = listing(A);
    const client = fakeClient([self, older]);
    const done = await editionGuard({ client, listingId: A, listing: self, env: {}, now: NOW });
    expect(done).toBe('held');
    expect(client.posts.map(p => [p.path, p.body.id])).toEqual([
      ['listings/update', A],
      ['listings/close', A],
      ['listings/update', B],
    ]);
    expect(client.posts[0].body.metadata).toEqual({
      editionCheck: { key: '123/1000', unique: false, at: AT },
      editionReview: {
        status: 'pending',
        otherListingId: B,
        kind: 'duplicate',
        closedByReview: true,
        at: AT,
      },
    });
    expect(client.posts[2].body.metadata).toEqual({
      editionCheck: { key: '123/1000', unique: false, at: AT },
    });
  });

  it('closes the other listing when it is the newer one', async () => {
    const newer = listing(B, { createdAt: '2026-11-20T00:00:00.000Z' });
    const self = listing(A);
    const client = fakeClient([self, newer]);
    const done = await editionGuard({ client, listingId: A, listing: self, env: {}, now: NOW });
    expect(done).toBe('held-other');
    expect(client.posts.map(p => [p.path, p.body.id])).toEqual([
      ['listings/update', B],
      ['listings/close', B],
      ['listings/update', A],
    ]);
    expect(client.posts[0].body.metadata.editionReview.otherListingId).toBe(A);
  });

  it('counts a listing held for review, and not closed, sold or other numbers', async () => {
    const held = listing(B, {
      state: 'closed',
      createdAt: '2026-10-01T00:00:00.000Z',
      metadata: { editionReview: { status: 'pending', otherListingId: C } },
    });
    const self = listing(A);
    const client = fakeClient([self, held]);
    expect(await editionGuard({ client, listingId: A, listing: self, env: {}, now: NOW })).toBe(
      'held'
    );

    const closed = listing(B, { state: 'closed', createdAt: '2026-10-01T00:00:00.000Z' });
    const alike = listing(C, { title: 'Superman statue' });
    const client2 = fakeClient([self, closed, alike]);
    expect(
      await editionGuard({ client: client2, listingId: A, listing: self, env: {}, now: NOW })
    ).toBe('unique');
  });

  it('never holds a pair the team already decided on', async () => {
    const older = listing(B, { createdAt: '2026-10-01T00:00:00.000Z' });
    const self = listing(A, {
      metadata: {
        editionCheck: { key: '123/1000', unique: false, at: 'x' },
        editionReview: { status: 'approved', otherListingId: B },
      },
    });
    const client = fakeClient([self, older]);
    expect(await editionGuard({ client, listingId: A, listing: self, env: {}, now: NOW })).toBe(
      'not-unique'
    );
    expect(client.posts).toEqual([]);
  });

  it('leaves drafts, listings without an edition and switched-off guards alone', async () => {
    const client = fakeClient([]);
    const draft = listing(A, { state: 'draft' });
    expect(await editionGuard({ client, listingId: A, listing: draft, env: {} })).toBe(null);
    const plain = listing(A, { publicData: {} });
    expect(await editionGuard({ client, listingId: A, listing: plain, env: {} })).toBe(null);
    const off = { FIRSTS_EDITION_GUARD_ENABLED: 'false' };
    expect(await editionGuard({ client, listingId: A, listing: listing(A), env: off })).toBe(null);
    expect(client.get).not.toHaveBeenCalled();
    expect(client.posts).toEqual([]);
  });
});

describe('Edition Number Guard (6) with CapeSwap History (17)', () => {
  it('a sold listing whose buyer listed the item again doesn’t count as a duplicate', async () => {
    // B was bought here; its buyer listed the same item again as A
    const sold = listing(B, {
      createdAt: '2026-10-01T00:00:00.000Z',
      metadata: { editionHandedOn: { key: '123/1000', at: AT } },
    });
    const self = listing(A, { metadata: { history: [{ monthYear: '2026-11' }] } });
    const client = fakeClient([self, sold]);
    expect(await editionGuard({ client, listingId: A, listing: self, env: {}, now: NOW })).toBe(
      'unique'
    );
    // And saving the sold listing doesn't hold the new one either
    const client2 = fakeClient([self, sold]);
    expect(
      await editionGuard({ client: client2, listingId: B, listing: sold, env: {}, now: NOW })
    ).toBe(null);
    expect(client2.posts).toEqual([]);
  });

  it('only for the numbers it was handed on with', async () => {
    const changed = listing(B, {
      createdAt: '2026-10-01T00:00:00.000Z',
      metadata: { editionHandedOn: { key: '5/1000', at: AT } },
    });
    const self = listing(A);
    const client = fakeClient([self, changed]);
    expect(await editionGuard({ client, listingId: A, listing: self, env: {}, now: NOW })).toBe(
      'held'
    );
  });
});
