const { lookOnce } = require('./index');

const NOW = Date.parse('2026-12-08T12:00:00Z');
const SELLER = 'aaaaaaaa-1111-4111-8111-111111111111';
const OTHER = 'bbbbbbbb-1111-4111-8111-111111111111';
const L1 = '11111111-1111-4111-8111-111111111111';
const L2 = '22222222-2222-4222-8222-222222222222';
const L3 = '33333333-3333-4333-8333-333333333333';
const L4 = '44444444-4444-4444-8444-444444444444';

const listings = {
  [L1]: { author: SELLER, state: 'closed', metadata: {} },
  // A review keeps this one closed
  [L2]: {
    author: SELLER,
    state: 'closed',
    metadata: { capeswapReview: { state: 'open', closedByReview: true, flags: [] } },
  },
  // Someone else's listing, put on the list by hand
  [L3]: { author: OTHER, state: 'closed', metadata: {} },
  // The seller opened it already
  [L4]: { author: SELLER, state: 'published', metadata: {} },
};

const fakeClient = () => {
  const posts = [];
  return {
    posts,
    get: jest.fn(async (path, query) => {
      if (path === 'users/query') {
        return {
          data: [
            {
              id: { uuid: SELLER },
              attributes: {
                profile: {
                  publicData: { awayUntil: '2026-12-08', awayReopenAt: '2026-12-08T05:00:00Z' },
                  privateData: { capeswapAway: { listingIds: [L1, L2, L3, L4] } },
                },
              },
            },
            {
              id: { uuid: OTHER },
              attributes: {
                profile: {
                  publicData: { awayUntil: '2027-01-05', awayReopenAt: '2027-01-05T05:00:00Z' },
                  privateData: { capeswapAway: { listingIds: [L3] } },
                },
              },
            },
          ],
          meta: { totalPages: 1 },
        };
      }
      if (path === 'listings/show') {
        const l = listings[query.id];
        return {
          data: {
            id: { uuid: query.id },
            attributes: { state: l.state, metadata: l.metadata },
            relationships: { author: { data: { id: { uuid: l.author } } } },
          },
        };
      }
      return {};
    }),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      return { data: {} };
    }),
  };
};

describe('away mode job (fix #34)', () => {
  it("opens only the seller's own listings that nothing keeps closed, then ends away mode", async () => {
    const client = fakeClient();
    const result = await lookOnce({ client, now: NOW });
    expect(result).toEqual({ sellers: 1, reopened: 1, keptClosed: 1, failed: 0 });
    expect(client.posts).toEqual([
      { path: 'listings/open', body: { id: L1 } },
      {
        path: 'users/update_profile',
        body: {
          id: SELLER,
          publicData: { awayUntil: null, awayReopenAt: null },
          privateData: { capeswapAway: null },
        },
      },
    ]);
  });
});
