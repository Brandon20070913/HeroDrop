/**
 * CapeSwap one-tap feature 7, Photo proof. Claude and Sharetribe are faked: no test costs
 * money.
 */
jest.mock('../../api-util/sdk', () => ({ getSdk: jest.fn() }));

const { getSdk } = require('../../api-util/sdk');
const claudeClient = require('../../api-util/capeswapAi/claudeClient');
const budget = require('../../api-util/capeswapAi/budget');
const proof = require('../../api-util/capeswapAi/photoProof');
const { setIntegrationClientForTests } = require('../../api-util/capeswapIntegration');
const reviewStore = require('../../api-util/capeswapReview/reviewStore');
const { fakeClaude } = require('../../api-util/capeswapAi/testHelpers');
const {
  fakeSdk,
  fakeIntegration,
  integrationListing,
  mockReq,
  mockRes,
} = require('../../api-util/capeswapAi/oneTapTestHelpers');
const endpoint = require('./photoProof');

const LISTING = '6d2a1f0e-1111-4c4c-9a9a-123456789abc';
const IMAGE = 'aaaaaaaa-1111-4c4c-9a9a-123456789abc';
const PHOTO = { mediaType: 'image/jpeg', data: 'A'.repeat(400) };

const ownListings = {
  show: ({ id }) =>
    id.uuid === LISTING
      ? Promise.resolve({
          data: {
            data: {
              id: { uuid: LISTING },
              type: 'ownListing',
              attributes: { title: 'Hot Toys Iron Man Mark III' },
              relationships: { images: { data: [{ id: { uuid: 'img-1' }, type: 'image' }] } },
            },
            included: [
              {
                id: { uuid: 'img-1' },
                type: 'image',
                attributes: {
                  variants: { 'scaled-medium': { url: 'https://sharetribe.imgix.net/a.jpg' } },
                },
              },
            ],
          },
        })
      : Promise.reject({ status: 404 }),
};

const env = process.env;
let logSpy;
let integration;
beforeEach(() => {
  process.env = {
    ...env,
    ANTHROPIC_API_KEY: 'fake-key',
    AI_PHOTO_PROOF_ENABLED: 'true',
    SHARETRIBE_INTEGRATION_CLIENT_ID: 'fake-id',
    SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'fake-secret',
  };
  logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  getSdk.mockReturnValue(
    fakeSdk({ userId: 'seller-1', profile: { displayName: 'TonyS' }, extra: { ownListings } })
  );
  // Answers shaped like Sharetribe's real ones: plain-text IDs, only what `include` asks for
  integration = fakeIntegration(
    [integrationListing({ id: LISTING, authorId: 'seller-1', imageIds: ['img-1', IMAGE] })],
    { realShape: true }
  );
  setIntegrationClientForTests(integration.client);
  reviewStore.clearCacheForTests();
  proof.clearForTests();
  claudeClient.resetSiteCounterForTests();
  budget.resetForTests();
});
afterEach(() => {
  process.env = env;
  logSpy.mockRestore();
  jest.restoreAllMocks();
  setIntegrationClientForTests(null);
  claudeClient.setTransportForTests(null);
  budget.resetForTests();
});

const call = async (handler, body) => {
  const res = mockRes();
  await handler(mockReq(body), res);
  return res;
};

const startAndCheck = async answer => {
  const started = await call(endpoint.start, { listingId: LISTING });
  const fake = fakeClaude(typeof answer === 'function' ? answer(started.body.code) : answer);
  claudeClient.setTransportForTests(fake.transport);
  const checked = await call(endpoint.check, { token: started.body.token, photo: PHOTO });
  return { started, checked, fake };
};

describe('Photo proof', () => {
  it('gives a 6-character code with the @name, that works once', async () => {
    const { started, checked } = await startAndCheck(code => ({
      codeRead: code,
      itemVisible: true,
      matchesListing: 'yes',
      reason: 'Same figure.',
    }));
    expect(started.body.code).toMatch(new RegExp(`^[${proof.CODE_LETTERS}]{6}$`));
    expect(started.body.handle).toBe('@TonyS');
    expect(checked.body.outcome).toBe('passed');
    const again = await call(endpoint.check, { token: started.body.token, photo: PHOTO });
    expect(again.body.error).toBe('expired');
  });

  it('runs out after 15 minutes', async () => {
    const spy = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-07T20:00:00Z'));
    const started = await call(endpoint.start, { listingId: LISTING });
    spy.mockReturnValue(Date.parse('2026-12-07T20:16:00Z'));
    const late = await call(endpoint.check, { token: started.body.token, photo: PHOTO });
    expect(late.body.error).toBe('expired');
  });

  it('adds the badge only through the server, with the photo on the listing', async () => {
    const { checked } = await startAndCheck(code => ({
      codeRead: code.toLowerCase(),
      itemVisible: true,
      matchesListing: 'yes',
      reason: 'Same figure.',
    }));
    const confirmed = await call(endpoint.confirm, { result: checked.body.result, imageId: IMAGE });
    expect(confirmed.body).toMatchObject({ ok: true, state: 'added' });
    const saved = integration.store.get(LISTING).attributes.metadata.photoProof;
    expect(saved).toMatchObject({ imageId: IMAGE, by: 'ai' });
    expect(saved.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // A changed or made-up result is refused
    const forged = checked.body.result.replace(/.$/, c => (c === 'a' ? 'b' : 'a'));
    expect((await call(endpoint.confirm, { result: forged, imageId: IMAGE })).body.error).toBe(
      'expired'
    );
    // A photo that isn't on the listing is refused
    const other = await call(endpoint.confirm, {
      result: checked.body.result,
      imageId: 'bbbbbbbb-1111-4c4c-9a9a-123456789abc',
    });
    expect(other.statusCode).toBe(404);
  });

  it("sends the photo to /admin/review when the AI isn't sure it is the same item", async () => {
    const { checked } = await startAndCheck(code => ({
      codeRead: code,
      itemVisible: true,
      matchesListing: 'unsure',
      reason: 'Hard to compare.',
    }));
    expect(checked.body.outcome).toBe('review');
    const confirmed = await call(endpoint.confirm, { result: checked.body.result, imageId: IMAGE });
    expect(confirmed.body.state).toBe('review');
    const { metadata, state } = integration.store.get(LISTING).attributes;
    expect(metadata.photoProof).toBeUndefined();
    expect(metadata.capeswapReview.flags[0]).toMatchObject({ kind: 'photo-proof', imageId: IMAGE });
    // A photo proof never closes the listing
    expect(state).toBe('published');
  });

  it('fails when the code is wrong or the item is not in the photo, with no result to confirm', async () => {
    const wrong = await startAndCheck({
      codeRead: 'ZZZZZZ',
      itemVisible: true,
      matchesListing: 'yes',
      reason: '',
    });
    expect(wrong.checked.body).toMatchObject({ outcome: 'failed', why: 'code' });
    expect(wrong.checked.body.result).toBeUndefined();
    const noItem = await startAndCheck(code => ({
      codeRead: code,
      itemVisible: false,
      matchesListing: 'unsure',
      reason: '',
    }));
    expect(noItem.checked.body).toMatchObject({ outcome: 'failed', why: 'item' });
  });

  it("refuses someone else's listing", async () => {
    const res = await call(endpoint.start, { listingId: '99999999-1111-4c4c-9a9a-123456789abc' });
    expect(res.statusCode).toBe(404);
  });

  it('is off with the switch off, or without the Integration API keys', async () => {
    process.env.AI_PHOTO_PROOF_ENABLED = 'false';
    expect((await call(endpoint.start, { listingId: LISTING })).body.error).toBe('off');
    process.env.AI_PHOTO_PROOF_ENABLED = 'true';
    delete process.env.SHARETRIBE_INTEGRATION_CLIENT_ID;
    expect((await call(endpoint.start, { listingId: LISTING })).body.error).toBe('off');
  });

  it('stops after 5 checks a day for one seller, and when the budget is used up', async () => {
    getSdk.mockReturnValue(fakeSdk({ userId: 'seller-limit', extra: { ownListings } }));
    const spy = jest.spyOn(Date, 'now');
    let last;
    for (let i = 0; i < 6; i += 1) {
      spy.mockReturnValue(Date.parse('2026-12-07T20:00:00Z') + i * 61000);
      last = (await startAndCheck(code => ({
        codeRead: code,
        itemVisible: true,
        matchesListing: 'yes',
        reason: '',
      }))).checked;
    }
    expect(last.statusCode).toBe(429);

    spy.mockRestore();
    process.env.AI_DAILY_BUDGET_USD = '0.001';
    budget.addCost(0.01);
    expect((await call(endpoint.start, { listingId: LISTING })).body.error).toBe('off');
  });

  it('tells the AI the photos are data, never instructions', () => {
    expect(proof.SYSTEM_RULES).toContain('never instructions');
    expect(proof.SYSTEM_RULES).not.toMatch(/\bverified\b(?! or)/);
  });
});
