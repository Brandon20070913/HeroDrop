/**
 * CapeSwap review page: the server refuses anyone whose email is not in ADMIN_EMAILS.
 * Sharetribe is faked.
 */
jest.mock('../api-util/sdk', () => ({ getSdk: jest.fn() }));

const { getSdk } = require('../api-util/sdk');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const reviewStore = require('../api-util/capeswapReview/reviewStore');
const {
  fakeSdk,
  fakeIntegration,
  integrationListing,
  mockReq,
  mockRes,
} = require('../api-util/capeswapAi/oneTapTestHelpers');
const review = require('./capeswap-review');

const L1 = '11111111-1111-4111-8111-111111111111';

describe('/api/capeswap/review', () => {
  const env = process.env;
  let fake;
  let logSpy;
  beforeEach(() => {
    process.env = { ...env, ADMIN_EMAILS: 'owner@capeswap.com' };
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    reviewStore.clearCacheForTests();
    fake = fakeIntegration([
      integrationListing({
        id: L1,
        title: 'KO Spider-Man',
        state: 'closed',
        metadata: {
          capeswapReview: {
            state: 'open',
            closedByReview: true,
            flags: [{ kind: 'knockoff', reason: 'Says KO', words: ['KO'], at: '2026-12-07' }],
          },
        },
      }),
    ]);
    setIntegrationClientForTests(fake.client);
  });
  afterEach(() => {
    process.env = env;
    setIntegrationClientForTests(null);
    logSpy.mockRestore();
  });

  it('asks a visitor to sign in', async () => {
    getSdk.mockReturnValue(fakeSdk());
    const res = mockRes();
    await review.list(mockReq(), res);
    expect(res.statusCode).toBe(401);
  });

  it('refuses a signed-in member who is not in ADMIN_EMAILS, for reading and for both buttons', async () => {
    getSdk.mockReturnValue(fakeSdk({ userId: 'u1', email: 'seller@example.com' }));
    const res = mockRes();
    await review.list(mockReq(), res);
    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ ok: false, error: 'not-allowed' });

    const approveRes = mockRes();
    await review.approve(mockReq({ listingId: L1 }), approveRes);
    expect(approveRes.statusCode).toBe(403);
    const keepRes = mockRes();
    await review.keepClosed(mockReq({ listingId: L1, reason: 'x' }), keepRes);
    expect(keepRes.statusCode).toBe(403);
    expect(fake.writes).toHaveLength(0);
  });

  it('refuses everyone when ADMIN_EMAILS is not set', async () => {
    process.env = { ...env, ADMIN_EMAILS: '' };
    getSdk.mockReturnValue(fakeSdk({ userId: 'u1', email: 'owner@capeswap.com' }));
    const res = mockRes();
    await review.list(mockReq(), res);
    expect(res.statusCode).toBe(403);
  });

  it('shows the list to the owner, and Approve opens the listing again', async () => {
    getSdk.mockReturnValue(fakeSdk({ userId: 'u1', email: 'Owner@CapeSwap.com' }));
    const res = mockRes();
    await review.list(mockReq(), res);
    expect(res.statusCode).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.aiToday).toEqual(expect.objectContaining({ budgetUsd: expect.any(Number) }));

    const approveRes = mockRes();
    await review.approve(mockReq({ listingId: L1 }), approveRes);
    expect(approveRes.statusCode).toBe(200);
    expect(fake.store.get(L1).attributes.state).toBe('published');
  });

  it('refuses a listing ID that is not an ID', async () => {
    getSdk.mockReturnValue(fakeSdk({ userId: 'u1', email: 'owner@capeswap.com' }));
    const res = mockRes();
    await review.approve(mockReq({ listingId: '../users' }), res);
    expect(res.statusCode).toBe(400);
  });
});
