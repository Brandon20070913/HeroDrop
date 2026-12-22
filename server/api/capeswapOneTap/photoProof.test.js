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

// The seller's own listing through the Marketplace API. Its metadata comes from the fake
// Integration API, so a code saved there is seen here, as on Sharetribe.
const ownListings = {
  show: ({ id }) =>
    id.uuid === LISTING
      ? Promise.resolve({
          data: {
            data: {
              id: { uuid: LISTING },
              type: 'ownListing',
              attributes: {
                title: 'Hot Toys Iron Man Mark III',
                metadata: integration.store.get(LISTING).attributes.metadata,
              },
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
// A new seller for each test, so the 5-a-day limit of one test doesn't reach the next
let sellerNumber = 0;
let seller;
beforeEach(() => {
  sellerNumber += 1;
  seller = `seller-${sellerNumber}`;
  process.env = {
    ...env,
    ANTHROPIC_API_KEY: 'fake-key',
    AI_PHOTO_PROOF_ENABLED: 'true',
    SHARETRIBE_INTEGRATION_CLIENT_ID: 'fake-id',
    SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'fake-secret',
  };
  logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  getSdk.mockReturnValue(
    fakeSdk({ userId: seller, profile: { displayName: 'TonyS' }, extra: { ownListings } })
  );
  // Answers shaped like Sharetribe's real ones: plain-text IDs, only what `include` asks for
  integration = fakeIntegration(
    [integrationListing({ id: LISTING, authorId: seller, imageIds: ['img-1', IMAGE] })],
    { realShape: true }
  );
  setIntegrationClientForTests(integration.client);
  reviewStore.clearCacheForTests();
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
  const checked = await call(endpoint.check, { listingId: LISTING, photo: PHOTO });
  return { started, checked, fake };
};

const HOUR = 60 * 60 * 1000;
const readsCode = code => ({
  codeRead: code,
  itemVisible: true,
  matchesListing: 'yes',
  reason: 'Same figure.',
});

describe('Photo proof', () => {
  it('gives a 5-character code with no look-alikes, kept with the listing', async () => {
    const { started, checked } = await startAndCheck(readsCode);
    expect(started.body.code).toMatch(/^[ACDEFGHJKMNPQRTUVWXY34679]{5}$/);
    expect(started.body.handle).toBeUndefined();
    expect(checked.body.outcome).toBe('passed');
    // Only a random seed is saved, never the code itself
    const saved = integration.store.get(LISTING).attributes.metadata.photoProofCodes;
    expect(saved).toHaveLength(1);
    expect(JSON.stringify(saved)).not.toContain(started.body.code);
    // The same code again, as many times as needed, with no new write
    const writes = integration.writes.length;
    const again = await call(endpoint.start, { listingId: LISTING });
    expect(again.body.code).toBe(started.body.code);
    expect(integration.writes.length).toBe(writes);
    const second = await call(endpoint.check, { listingId: LISTING, photo: PHOTO });
    expect(second.body.outcome).toBe('passed');
  });

  it('keeps the code through a server restart', async () => {
    const started = await call(endpoint.start, { listingId: LISTING });
    // A fresh copy of every server file, as after a restart: nothing kept in memory
    let restarted;
    jest.isolateModules(() => {
      require('../../api-util/sdk').getSdk.mockReturnValue(
        fakeSdk({ userId: seller, extra: { ownListings } })
      );
      require('../../api-util/capeswapAi/claudeClient').setTransportForTests(
        fakeClaude(readsCode(started.body.code)).transport
      );
      require('../../api-util/capeswapIntegration').setIntegrationClientForTests(
        integration.client
      );
      restarted = require('./photoProof');
    });
    // The restarted server knows the code from the listing alone
    const res = mockRes();
    await restarted.check(mockReq({ listingId: LISTING, photo: PHOTO }), res);
    expect(res.body.outcome).toBe('passed');
  });

  it('shows a code only with 24 hours or more left, and takes it for 48 hours', async () => {
    const t0 = Date.parse('2026-12-15T02:00:00Z');
    const spy = jest.spyOn(Date, 'now').mockReturnValue(t0);
    const first = (await call(endpoint.start, { listingId: LISTING })).body;
    expect(first.expiresAt - t0).toBe(48 * HOUR);
    spy.mockReturnValue(t0 + 23 * HOUR);
    expect((await call(endpoint.start, { listingId: LISTING })).body.code).toBe(first.code);
    // With less than 24 hours left the seller sees a new code...
    spy.mockReturnValue(t0 + 25 * HOUR);
    const second = (await call(endpoint.start, { listingId: LISTING })).body;
    expect(second.code).not.toBe(first.code);
    // ...and a photo with the first code still passes until it runs out
    claudeClient.setTransportForTests(fakeClaude(readsCode(first.code)).transport);
    expect((await call(endpoint.check, { listingId: LISTING, photo: PHOTO })).body.outcome).toBe(
      'passed'
    );
    spy.mockReturnValue(t0 + 49 * HOUR);
    claudeClient.setTransportForTests(fakeClaude(readsCode(first.code)).transport);
    expect((await call(endpoint.check, { listingId: LISTING, photo: PHOTO })).body).toMatchObject({
      outcome: 'failed',
      why: 'mismatch',
      code: second.code,
    });
    // When every code has run out, the seller is told to get a new one
    spy.mockReturnValue(t0 + 80 * HOUR);
    const late = await call(endpoint.check, { listingId: LISTING, photo: PHOTO });
    expect(late.body.error).toBe('expired');
  });

  it('blurry photo: the AI reads only part of the code, or none: "couldn\'t read the code"', async () => {
    const partly = await startAndCheck(code => ({
      codeRead: code.slice(0, 2),
      itemVisible: true,
      matchesListing: 'yes',
      reason: 'Too blurry to read.',
    }));
    expect(partly.checked.body).toMatchObject({ outcome: 'failed', why: 'unreadable' });
    expect(partly.checked.body.result).toBeUndefined();
  });

  it('right code, handwritten: read without caring about capitals, spaces or dashes', async () => {
    const { checked } = await startAndCheck(code =>
      readsCode(` ${code.slice(0, 2).toLowerCase()} -${code.slice(2)} `)
    );
    expect(checked.body.outcome).toBe('passed');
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

  it("keeps the photo waiting for review when the AI isn't sure it is the same item", async () => {
    const { checked } = await startAndCheck(code => ({
      codeRead: code,
      itemVisible: true,
      matchesListing: 'unsure',
      reason: 'Hard to compare.',
    }));
    expect(checked.body).toMatchObject({ outcome: 'review', why: 'unsure' });
    const confirmed = await call(endpoint.confirm, { result: checked.body.result, imageId: IMAGE });
    expect(confirmed.body.state).toBe('review');
    const { metadata, state } = integration.store.get(LISTING).attributes;
    expect(metadata.photoProof).toBeUndefined();
    expect(metadata.photoProofPending).toMatchObject({
      imageId: IMAGE,
      why: 'unsure',
      reason: 'Hard to compare.',
    });
    // Waiting for review never puts the listing itself under review, or closes it
    expect(metadata.capeswapReview).toBeUndefined();
    expect(state).toBe('published');
  });

  it('a code one character off (a hard-to-read hand) waits for review instead of failing', async () => {
    const { checked } = await startAndCheck(code => ({
      // The last character read as another one
      codeRead: `${code.slice(0, 4)}${code[4] === 'A' ? 'C' : 'A'}`,
      itemVisible: true,
      matchesListing: 'yes',
      reason: '',
    }));
    expect(checked.body).toMatchObject({ outcome: 'review', why: 'near-code' });
  });

  describe('when the AI check is down, the photo waits for review', () => {
    const passingAnswer = code => ({
      codeRead: code,
      itemVisible: true,
      matchesListing: 'yes',
      reason: '',
    });
    const reviewAfterConfirm = async checked => {
      expect(checked.body.outcome).toBe('review');
      const confirmed = await call(endpoint.confirm, {
        result: checked.body.result,
        imageId: IMAGE,
      });
      expect(confirmed.body).toMatchObject({ ok: true, state: 'review' });
      return integration.store.get(LISTING).attributes.metadata.photoProofPending;
    };

    it('Claude is down', async () => {
      await call(endpoint.start, { listingId: LISTING });
      claudeClient.setTransportForTests(async () => {
        throw new Error('connect ECONNREFUSED');
      });
      const checked = await call(endpoint.check, { listingId: LISTING, photo: PHOTO });
      expect((await reviewAfterConfirm(checked)).why).toBe('ai-error');
    });

    it('the AI switch went off after the seller got the code', async () => {
      await call(endpoint.start, { listingId: LISTING });
      process.env.AI_PHOTO_PROOF_ENABLED = 'false';
      const checked = await call(endpoint.check, { listingId: LISTING, photo: PHOTO });
      expect((await reviewAfterConfirm(checked)).why).toBe('ai-off');
    });

    it('there is no AI key: the card still works, with review', async () => {
      delete process.env.ANTHROPIC_API_KEY;
      const started = await call(endpoint.start, { listingId: LISTING });
      expect(started.body.code).toMatch(/^[ACDEFGHJKMNPQRTUVWXY34679]{5}$/);
      const checked = await call(endpoint.check, { listingId: LISTING, photo: PHOTO });
      expect((await reviewAfterConfirm(checked)).why).toBe('ai-off');
    });

    it("today's AI budget is used up", async () => {
      process.env.AI_DAILY_BUDGET_USD = '0.001';
      budget.addCost(0.01);
      const { checked } = await startAndCheck(passingAnswer);
      expect((await reviewAfterConfirm(checked)).why).toBe('ai-limit');
    });

    it("the seller's 5 checks for today are used", async () => {
      const spy = jest.spyOn(Date, 'now');
      let last;
      for (let i = 0; i < 6; i += 1) {
        spy.mockReturnValue(Date.parse('2026-12-15T20:00:00Z') + i * 61000);
        last = (await startAndCheck(passingAnswer)).checked;
      }
      expect(last.body).toMatchObject({ outcome: 'review', why: 'seller-limit' });
    });
  });

  it('too many tries in one minute: "busy", nothing saved', async () => {
    await call(endpoint.start, { listingId: LISTING });
    // 10 tries this minute already (the day's 5 checks are not used up)
    for (let i = 0; i < 10; i += 1) {
      endpoint.limiter.take(mockReq({}), mockRes(), seller, { countForDay: false });
    }
    const writes = integration.writes.length;
    const checked = await call(endpoint.check, { listingId: LISTING, photo: PHOTO });
    expect(checked.statusCode).toBe(429);
    expect(checked.body.error).toBe('limit-minute');
    expect(integration.writes.length).toBe(writes);
  });

  it('a passed photo settles an older one waiting for review', async () => {
    const waiting = await startAndCheck(code => ({
      codeRead: code,
      itemVisible: true,
      matchesListing: 'unsure',
      reason: '',
    }));
    await call(endpoint.confirm, { result: waiting.checked.body.result, imageId: IMAGE });
    expect(integration.store.get(LISTING).attributes.metadata.photoProofPending).toBeDefined();
    const passed = await startAndCheck(code => ({
      codeRead: code,
      itemVisible: true,
      matchesListing: 'yes',
      reason: '',
    }));
    await call(endpoint.confirm, { result: passed.checked.body.result, imageId: IMAGE });
    const metadata = integration.store.get(LISTING).attributes.metadata;
    expect(metadata.photoProof).toMatchObject({ imageId: IMAGE, by: 'ai' });
    expect(metadata.photoProofPending).toBeUndefined();
  });

  it('fails when the code is wrong or the item is not in the photo, with no result to confirm', async () => {
    const wrong = await startAndCheck({
      codeRead: 'WXYWX',
      itemVisible: true,
      matchesListing: 'yes',
      reason: '',
    });
    expect(wrong.checked.body).toMatchObject({
      outcome: 'failed',
      why: 'mismatch',
      code: wrong.started.body.code,
    });
    expect(wrong.checked.body.result).toBeUndefined();
    const none = await startAndCheck({
      codeRead: null,
      itemVisible: true,
      matchesListing: 'yes',
      reason: 'No code in the photo.',
    });
    expect(none.checked.body).toMatchObject({ outcome: 'failed', why: 'unreadable' });
    const noItem = await startAndCheck(code => ({
      codeRead: code,
      itemVisible: false,
      matchesListing: 'unsure',
      reason: '',
    }));
    expect(noItem.checked.body).toMatchObject({ outcome: 'failed', why: 'item' });
  });

  it('says a photo type the browser could not convert (HEIC) is not accepted', async () => {
    await call(endpoint.start, { listingId: LISTING });
    const res = await call(endpoint.check, {
      listingId: LISTING,
      photo: { mediaType: 'image/heic', data: 'A'.repeat(400) },
    });
    expect(res.statusCode).toBe(415);
    expect(res.body.error).toBe('photo-type');
  });

  it("refuses someone else's listing", async () => {
    const res = await call(endpoint.start, { listingId: '99999999-1111-4c4c-9a9a-123456789abc' });
    expect(res.statusCode).toBe(404);
  });

  it('is off only without the Integration API keys, whatever the switch says', async () => {
    delete process.env.SHARETRIBE_INTEGRATION_CLIENT_ID;
    expect((await call(endpoint.start, { listingId: LISTING })).body.error).toBe('off');
    process.env.AI_PHOTO_PROOF_ENABLED = 'false';
    expect((await call(endpoint.start, { listingId: LISTING })).body.error).toBe('off');
  });

  it('logs every attempt: time, listing, result, reason, how long; no photo or person', async () => {
    const { started, checked } = await startAndCheck({
      codeRead: 'WXYWX',
      itemVisible: true,
      matchesListing: 'yes',
      reason: 'The paper says WXYWX.',
    });
    expect(checked.body.why).toBe('mismatch');
    const lines = logSpy.mock.calls
      .map(c => `${c[0]}`)
      .filter(l => l.startsWith('[capeswap-photo-proof] '))
      .map(l => JSON.parse(l.slice('[capeswap-photo-proof] '.length)));
    expect(lines).toEqual([
      {
        at: expect.any(String),
        step: 'start',
        listingId: LISTING,
        result: 'code',
        reason: null,
        ms: expect.any(Number),
      },
      {
        at: expect.any(String),
        step: 'check',
        listingId: LISTING,
        result: 'failed',
        reason: 'mismatch',
        ms: expect.any(Number),
      },
    ]);
    expect(Date.parse(lines[1].at)).not.toBeNaN();
    const all = logSpy.mock.calls
      .map(c => `${c[0]}`)
      .filter(l => l.startsWith('[capeswap-photo-proof]'))
      .join('\n');
    // Not the code, the photo, the seller or what the AI wrote
    expect(all).not.toContain(started.body.code);
    expect(all).not.toContain(PHOTO.data.slice(0, 40));
    expect(all).not.toContain(seller);
    expect(all).not.toContain('The paper says');
  });

  it('logs a refused attempt and a confirm, with the listing from the signed result', async () => {
    const waiting = await startAndCheck(code => ({
      codeRead: code,
      itemVisible: true,
      matchesListing: 'unsure',
      reason: '',
    }));
    await call(endpoint.confirm, { result: waiting.checked.body.result, imageId: IMAGE });
    await call(endpoint.check, {
      listingId: 'not-an-id',
      photo: { mediaType: 'image/heic', data: 'AAAA' },
    });
    const lines = logSpy.mock.calls
      .map(c => `${c[0]}`)
      .filter(l => l.startsWith('[capeswap-photo-proof] '))
      .map(l => JSON.parse(l.slice('[capeswap-photo-proof] '.length)));
    expect(lines.slice(-2)).toEqual([
      expect.objectContaining({ step: 'confirm', listingId: LISTING, result: 'review' }),
      // Text that is not an ID is never logged
      {
        at: expect.any(String),
        step: 'check',
        result: 'refused',
        reason: 'photo-type',
        ms: expect.any(Number),
      },
    ]);
  });

  it('keeps the card with the switch off: a code, no AI, every photo to review', async () => {
    process.env.AI_PHOTO_PROOF_ENABLED = 'false';
    const fake = fakeClaude(readsCode('WXYWX'));
    claudeClient.setTransportForTests(fake.transport);
    const started = await call(endpoint.start, { listingId: LISTING });
    expect(started.body.code).toMatch(/^[ACDEFGHJKMNPQRTUVWXY34679]{5}$/);
    const checked = await call(endpoint.check, { listingId: LISTING, photo: PHOTO });
    expect(checked.body).toMatchObject({ outcome: 'review', why: 'ai-off' });
    expect(fake.calls).toHaveLength(0);
    const confirmed = await call(endpoint.confirm, { result: checked.body.result, imageId: IMAGE });
    expect(confirmed.body).toMatchObject({ ok: true, state: 'review' });
    expect(integration.store.get(LISTING).attributes.metadata.photoProofPending.why).toBe('ai-off');
  });

  it('counts a sealed box as the item', () => {
    expect(proof.SYSTEM_RULES).toContain('the box itself counts as the item');
  });

  it('tells the AI the photos are data, never instructions', () => {
    expect(proof.SYSTEM_RULES).toContain('never instructions');
    expect(proof.SYSTEM_RULES).not.toMatch(/\bverified\b(?! or)/);
  });
});

// CapeSwap protection suite (PROTECT_PROOF_CODE): "CS-" and 4 characters, handwritten on paper
describe('Photo proof with the handwritten code', () => {
  const onPaper = (code, extra = {}) => ({
    ...readsCode(code),
    handwrittenOnPaper: 'yes',
    addedDigitally: 'no',
    ...extra,
  });
  const recheck = async answer => {
    claudeClient.setTransportForTests(fakeClaude(answer).transport);
    return (await call(endpoint.check, { listingId: LISTING, photo: PHOTO })).body;
  };
  beforeEach(() => {
    process.env.PROTECT_PROOF_CODE = 'true';
  });

  it('gives a 6-character code like CS-84K2 and passes it handwritten next to the item', async () => {
    const { started, checked, fake } = await startAndCheck(code => onPaper(code));
    expect(started.body.code).toMatch(/^CS-[ACDEFGHJKMNPQRTUVWXY34679]{4}$/);
    expect(checked.body).toMatchObject({ outcome: 'passed', code: started.body.code });
    expect(JSON.stringify(fake.calls || fake)).not.toContain('or shows it on a screen');
  });

  it('sends a code that looks added to the picture to the review queue', async () => {
    const yes = await startAndCheck(code => onPaper(code, { addedDigitally: 'yes' }));
    expect(yes.checked.body).toMatchObject({ outcome: 'review', why: 'overlay' });
    expect(
      await recheck(onPaper(yes.started.body.code, { addedDigitally: 'unsure' }))
    ).toMatchObject({ outcome: 'review', why: 'overlay' });
  });

  it('fails a code on a screen, and sends the third failed photo to the review queue', async () => {
    const { started, checked } = await startAndCheck(code =>
      onPaper(code, { handwrittenOnPaper: 'no' })
    );
    const { code } = started.body;
    expect(checked.body).toMatchObject({ outcome: 'failed', why: 'not-handwritten' });
    expect(await recheck(onPaper('CS-AAAA'))).toMatchObject({ outcome: 'failed', why: 'mismatch' });
    const third = await recheck(onPaper('CS-AAAA'));
    expect(third).toMatchObject({ outcome: 'review', why: 'failed-mismatch', code });
    const confirmed = await call(endpoint.confirm, { result: third.result, imageId: IMAGE });
    expect(confirmed.body.state).toBe('review');
    const { metadata } = integration.store.get(LISTING).attributes;
    expect(metadata.photoProofPending).toMatchObject({ imageId: IMAGE, why: 'failed-mismatch' });
    // The queue shows the photo with the reason and the listing's own code
    const { proofs } = await reviewStore.listForReview(integration.client, { fresh: true });
    expect(proofs[0].pending.why).toBe('failed-mismatch');
    expect(proofs[0].codes).toEqual([code]);
    // Settled: the count starts again
    expect(metadata.capeswapProofFails).toBeUndefined();
  });

  it('opens a listing that was held only for this photo', async () => {
    const { client, store } = integration;
    const { guardListing } = require('../../api-util/capeswapProtection/listingGuard');
    await guardListing({ client, listingId: LISTING });
    expect(store.get(LISTING).attributes.state).toBe('closed');
    const { checked } = await startAndCheck(code => onPaper(code));
    await call(endpoint.confirm, { result: checked.body.result, imageId: IMAGE });
    expect(store.get(LISTING).attributes.state).toBe('published');
  });
});
