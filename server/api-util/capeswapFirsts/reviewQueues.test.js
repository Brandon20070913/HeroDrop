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

describe('CapeSwap Firsts review queues', () => {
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

  it('refuses rows that are not waiting', async () => {
    const client = fakeClient([listing(A, {})]);
    const result = await queues.decide({ client, queue: 'receipts', id: A, action: 'approve' });
    expect(result).toEqual({ ok: false, error: 'nothing-to-review' });
    expect(client.posts).toEqual([]);
  });
});
