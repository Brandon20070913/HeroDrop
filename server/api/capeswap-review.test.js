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

  describe('Photo proof waiting for review', () => {
    const L2 = '22222222-2222-4222-8222-222222222222';
    const PROOF = 'aaaaaaaa-2222-4222-8222-222222222222';
    const waitingListing = () =>
      integrationListing({
        id: L2,
        title: 'LEGO Icons Toothless',
        imageIds: ['img-1', PROOF],
        metadata: {
          photoProofCodes: [{ n: 'ab12cd34ef56ab12', at: '2026-12-15T01:00:00.000Z' }],
          photoProofPending: {
            imageId: PROOF,
            date: '2026-12-15',
            at: '2026-12-15T02:00:00.000Z',
            why: 'ai-error',
            reason: '',
          },
        },
      });
    const owner = () =>
      getSdk.mockReturnValue(fakeSdk({ userId: 'u1', email: 'owner@capeswap.com' }));

    beforeEach(() => {
      fake = fakeIntegration([waitingListing()], {
        included: [
          {
            id: { uuid: PROOF },
            type: 'image',
            attributes: {
              variants: {
                'scaled-small': { url: 'https://x.test/proof-small.jpg' },
                'scaled-medium': { url: 'https://x.test/proof-medium.jpg' },
              },
            },
          },
          {
            id: { uuid: 'img-1' },
            type: 'image',
            attributes: { variants: { 'scaled-small': { url: 'https://x.test/1.jpg' } } },
          },
        ],
      });
      setIntegrationClientForTests(fake.client);
    });

    it('lists the photo, larger, beside the listing photos, with why it waits', async () => {
      owner();
      const res = mockRes();
      await review.list(mockReq(), res);
      expect(res.body.proofs).toHaveLength(1);
      expect(res.body.proofs[0]).toMatchObject({
        listing: { id: L2, title: 'LEGO Icons Toothless', photos: [{ id: 'img-1' }] },
        pending: { imageId: PROOF, why: 'ai-error' },
        photo: { id: PROOF, url: 'https://x.test/proof-medium.jpg' },
      });
      expect(res.body.proofs[0].codes).toEqual([
        require('../api-util/capeswapAi/proofCodes').listingCode(L2, 'ab12cd34ef56ab12'),
      ]);
      expect(res.body.proofs[0].codes[0]).toMatch(/^[ACDEFGHJKMNPQRTUVWXY34679]{5}$/);
      // Waiting for review is not a listing under review
      expect(res.body.items).toHaveLength(0);
    });

    it('Approve shows the Photo proof label', async () => {
      owner();
      const res = mockRes();
      await review.approveProof(mockReq({ listingId: L2 }), res);
      expect(res.statusCode).toBe(200);
      const { metadata } = fake.store.get(L2).attributes;
      expect(metadata.photoProof).toMatchObject({
        imageId: PROOF,
        date: '2026-12-15',
        by: 'review',
      });
      expect(metadata.photoProofPending).toBeUndefined();
    });

    it('Reject photo takes the photo off the listing, with no label', async () => {
      owner();
      const res = mockRes();
      await review.rejectProof(mockReq({ listingId: L2 }), res);
      expect(res.statusCode).toBe(200);
      const saved = fake.store.get(L2);
      expect(saved.attributes.metadata.photoProof).toBeUndefined();
      expect(saved.attributes.metadata.photoProofPending).toBeUndefined();
      expect(saved.attributes.metadata.photoProofRejected).toMatchObject({ date: '2026-12-15' });
      expect(saved.relationships.images.data.map(i => i.id.uuid)).toEqual(['img-1']);
      expect(saved.attributes.state).toBe('published');
    });

    it('both buttons are for admins only, and need a photo waiting', async () => {
      getSdk.mockReturnValue(fakeSdk({ userId: 'u2', email: 'seller@example.com' }));
      const notAdmin = mockRes();
      await review.approveProof(mockReq({ listingId: L2 }), notAdmin);
      expect(notAdmin.statusCode).toBe(403);
      expect(fake.writes).toHaveLength(0);

      owner();
      await review.rejectProof(mockReq({ listingId: L2 }), mockRes());
      const again = mockRes();
      await review.approveProof(mockReq({ listingId: L2 }), again);
      expect(again.statusCode).toBe(409);
      expect(fake.store.get(L2).attributes.metadata.photoProof).toBeUndefined();
    });
  });

  it('refuses a listing ID that is not an ID', async () => {
    getSdk.mockReturnValue(fakeSdk({ userId: 'u1', email: 'owner@capeswap.com' }));
    const res = mockRes();
    await review.approve(mockReq({ listingId: '../users' }), res);
    expect(res.statusCode).toBe(400);
  });
});
