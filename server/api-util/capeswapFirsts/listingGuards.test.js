const { inHandGuard, anyGuardOn } = require('./listingGuards');

const ID = '00000000-0000-4000-8000-0000000000aa';

const listingWith = (attributes = {}) => ({
  id: { uuid: ID },
  attributes: {
    title: 'Hot Toys figure',
    description: '',
    state: 'published',
    metadata: {},
    ...attributes,
  },
});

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

describe('CapeSwap Firsts: In-Hand Promise guard (8)', () => {
  it('closes a live listing that says pre-order and notes why', async () => {
    const client = fakeClient();
    const listing = listingWith({ description: 'Pre-order, ships in March' });
    const done = await inHandGuard({ client, listingId: ID, listing, env: {}, now: 0 });
    expect(done).toBe('closed');
    expect(client.posts.map(p => p.path)).toEqual(['listings/update', 'listings/close']);
    expect(client.posts[0].body.metadata.inHandBlock).toEqual({
      words: 'Pre-order',
      at: '1970-01-01T00:00:00.000Z',
      closed: true,
    });
  });

  it('opens it again once the words are gone, unless a review keeps it closed', async () => {
    const client = fakeClient();
    const block = { words: 'presale', at: 'x', closed: true };
    const closed = listingWith({ state: 'closed', metadata: { inHandBlock: block } });
    expect(await inHandGuard({ client, listingId: ID, listing: closed, env: {} })).toBe('reopened');
    expect(client.posts.map(p => p.path)).toEqual(['listings/update', 'listings/open']);
    expect(client.posts[0].body.metadata).toEqual({ inHandBlock: null });

    const client2 = fakeClient();
    const underReview = listingWith({
      state: 'closed',
      metadata: {
        inHandBlock: block,
        capeswapReview: { state: 'open', closedByReview: true, flags: [] },
      },
    });
    expect(
      await inHandGuard({ client: client2, listingId: ID, listing: underReview, env: {} })
    ).toBe('cleared');
    expect(client2.posts.map(p => p.path)).toEqual(['listings/update']);
  });

  it('leaves drafts, clean listings and switched-off guards alone', async () => {
    const client = fakeClient();
    const draft = listingWith({ state: 'draft', title: 'Coming soon: statue' });
    expect(await inHandGuard({ client, listingId: ID, listing: draft, env: {} })).toBe(null);
    const clean = listingWith({ title: 'Statue, in hand' });
    expect(await inHandGuard({ client, listingId: ID, listing: clean, env: {} })).toBe(null);
    const off = { FIRSTS_IN_HAND_ENABLED: 'false' };
    const preorder = listingWith({ title: 'Preorder statue' });
    expect(await inHandGuard({ client, listingId: ID, listing: preorder, env: off })).toBe(null);
    expect(client.posts).toEqual([]);
    expect(anyGuardOn(off)).toBe(false);
    expect(anyGuardOn({})).toBe(true);
  });
});
