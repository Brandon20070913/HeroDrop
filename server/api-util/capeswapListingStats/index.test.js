const { createListingStats } = require('./index');

const A = '11111111-1111-4111-8111-111111111111';
const NOW = Date.parse('2026-12-08T12:00:00Z');

const fakeClient = (metadataById = {}) => {
  const writes = [];
  return {
    writes,
    get: jest.fn(async (path, query) => {
      if (path === 'listings/show') {
        return { data: { attributes: { metadata: metadataById[query.id] || {} } } };
      }
      if (path === 'users/query') {
        return {
          data: [{ attributes: { profile: { privateData: { favorites: [A] } } } }],
          meta: { totalPages: 1 },
        };
      }
      return {};
    }),
    post: jest.fn(async (path, body) => {
      writes.push({ path, body });
      return { data: {} };
    }),
  };
};

describe('listing stats counter (fix #33)', () => {
  it('keeps counts in memory and saves them on the listing, nothing about the visitor', async () => {
    const client = fakeClient({ [A]: { capeswapStats: { views: { '2026-12-08': 1 } } } });
    const stats = createListingStats({ getClient: () => client, now: () => NOW });
    expect(stats.recordView(A)).toBe(true);
    expect(stats.recordView(A)).toBe(true);
    expect(stats.recordQuestion(A)).toBe(true);
    expect(stats.recordView('not-an-id')).toBe(false);
    expect(stats.pendingCount()).toBe(1);

    await stats.save();
    expect(client.writes).toEqual([
      {
        path: 'listings/update',
        body: {
          id: A,
          metadata: { capeswapStats: { views: { '2026-12-08': 3 }, aiQuestions: 1 } },
        },
      },
    ]);
    expect(stats.pendingCount()).toBe(0);
  });

  it('keeps the counts for next time when saving fails', async () => {
    const client = fakeClient();
    client.post.mockRejectedValueOnce(Object.assign(new Error('busy'), { status: 503 }));
    const stats = createListingStats({ getClient: () => client, now: () => NOW });
    stats.recordView(A);
    await stats.save();
    expect(stats.pendingCount()).toBe(1);
  });

  it('counts nothing without a client, and reads hearts when it can', async () => {
    const off = createListingStats({ getClient: () => null, now: () => NOW });
    off.recordView(A);
    expect(await off.save()).toEqual({ saved: 0 });
    expect(off.heartsFor([A])).toBeNull();

    const stats = createListingStats({ getClient: () => fakeClient(), now: () => NOW });
    await stats.readHearts();
    expect(stats.heartsFor([A, '22222222-2222-4222-8222-222222222222'])).toEqual({
      [A]: 1,
      '22222222-2222-4222-8222-222222222222': 0,
    });
  });

  it('hands each full read on, with the time it began (the totals on the item page)', async () => {
    const onUsers = jest.fn();
    const stats = createListingStats({ getClient: () => fakeClient(), now: () => NOW, onUsers });
    await stats.readHearts();
    expect(onUsers).toHaveBeenCalledTimes(1);
    expect(onUsers.mock.calls[0][0]).toHaveLength(1);
    expect(onUsers.mock.calls[0][1]).toBe(NOW);
  });
});
