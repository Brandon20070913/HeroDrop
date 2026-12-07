/**
 * CapeSwap AI one-tap features, Part 0: switches, the daily budget, saved answers, visitor
 * limits and the review flags. Claude and Sharetribe are faked: no test costs money.
 */
const settings = require('./settings');
const budget = require('./budget');
const claudeClient = require('./claudeClient');
const { createAnswerCache, cacheKey } = require('./answerCache');
const { createVisitorLimiter } = require('./visitorLimits');
const { fakeClaude } = require('./testHelpers');
const flags = require('../capeswapReview/flags');
const reviewStore = require('../capeswapReview/reviewStore');
const { isAdminEmail } = require('../capeswapReview/admins');
const { fakeIntegration, integrationListing, mockReq, mockRes } = require('./oneTapTestHelpers');

const KEY = 'fake-key-for-tests';
const L1 = '11111111-1111-4111-8111-111111111111';
const L2 = '22222222-2222-4222-8222-222222222222';

describe('the 20 switches', () => {
  it('has one switch for each of the 20 features, all off unless set', () => {
    const names = Object.values(settings.SWITCH_NAMES);
    [
      'AI_SAY_IT_SEARCH_ENABLED',
      'EXACT_ITEM_ENABLED',
      'AI_CATEGORY_PICKER_ENABLED',
      'AI_LISTING_BETTER_ENABLED',
      'AI_CONDITION_ENABLED',
      'AI_BOX_CONTENTS_ENABLED',
      'AI_PHOTO_PROOF_ENABLED',
      'PHOTO_REUSE_CHECK_ENABLED',
      'KNOCKOFF_CHECK_ENABLED',
      'AI_SHIPPING_HELPER_ENABLED',
      'AI_PACKING_GUIDE_ENABLED',
      'SELL_ANOTHER_ENABLED',
      'AI_BULK_EDIT_ENABLED',
      'AI_AT_A_GLANCE_ENABLED',
      'AI_TRANSLATE_ENABLED',
      'AI_HELP_ASSISTANT_ENABLED',
      'AI_SHOP_SETUP_ENABLED',
      'AI_ALT_TEXT_ENABLED',
      'AI_SEO_ENABLED',
      'CLOSEST_MATCHES_ENABLED',
    ].forEach(name => expect(names).toContain(name));
    const all = Object.values(settings.featureSwitches({ ANTHROPIC_API_KEY: KEY }));
    expect(all.every(on => on === false)).toBe(true);
  });

  it('turns on features without AI with the switch alone, AI features only with a key', () => {
    const env = {
      SELL_ANOTHER_ENABLED: 'true',
      CLOSEST_MATCHES_ENABLED: 'true',
      AI_SAY_IT_SEARCH_ENABLED: 'true',
    };
    expect(settings.featureSwitches(env)).toMatchObject({
      sellAnother: true,
      closestMatches: true,
      sayItSearch: false,
    });
    expect(settings.featureSwitches({ ...env, ANTHROPIC_API_KEY: KEY }).sayItSearch).toBe(true);
  });

  it('turns the AI features off when the day\'s budget is used up', () => {
    const env = {
      ANTHROPIC_API_KEY: KEY,
      AI_SAY_IT_SEARCH_ENABLED: 'true',
      AI_AT_A_GLANCE_ENABLED: 'true',
    };
    const switches = settings.featureSwitches(env, { budgetReached: true });
    expect(switches.sayItSearch).toBe(false);
    // At a glance is written from the rules when the AI can't smooth it
    expect(switches.atAGlance).toBe(true);
  });

  it('reads the daily budget, 5 dollars unless set', () => {
    expect(settings.dailyBudgetUsd({})).toBe(5);
    expect(settings.dailyBudgetUsd({ AI_DAILY_BUDGET_USD: '2.5' })).toBe(2.5);
    expect(settings.dailyBudgetUsd({ AI_DAILY_BUDGET_USD: 'lots' })).toBe(5);
  });
});

describe('the daily budget', () => {
  const env = process.env;
  let logSpy;
  beforeEach(() => {
    process.env = { ...env, ANTHROPIC_API_KEY: KEY, AI_DAILY_BUDGET_USD: '0.01' };
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    claudeClient.resetSiteCounterForTests();
  });
  afterEach(() => {
    process.env = env;
    logSpy.mockRestore();
    claudeClient.setTransportForTests(null);
    budget.resetForTests();
  });

  it('uses the Pacific day', () => {
    // 07:30 UTC on Dec 8 is still Dec 7 in California
    expect(budget.pacificDay(Date.parse('2026-12-08T07:30:00Z'))).toBe('2026-12-07');
    expect(budget.pacificDay(Date.parse('2026-12-08T08:30:00Z'))).toBe('2026-12-08');
  });

  it('stops every AI call once the day passes the cap, and starts again at midnight Pacific', async () => {
    let now = Date.parse('2026-12-07T20:00:00Z');
    budget.resetForTests({ now: () => now });
    const fake = fakeClaude({ ok: true });
    claudeClient.setTransportForTests(fake.transport);
    const call = () =>
      claudeClient.callClaude({
        feature: 'sayItSearch',
        system: 'rules',
        content: [{ type: 'text', text: 'hi' }],
        maxTokens: 100,
        schema: { type: 'object' },
        timeoutMs: 1000,
      });

    // The fake answer costs 1000 input + 200 output tokens = 0.008 dollars on Opus 5.5
    await call();
    expect(budget.today().usd).toBeCloseTo(0.008, 4);
    await call();
    expect(budget.isReached()).toBe(true);
    await expect(call()).rejects.toMatchObject({ code: 'budget' });
    expect(fake.calls).toHaveLength(2);
    const lines = logSpy.mock.calls.map(c => c[0]).join('\n');
    expect(lines).toContain('"result":"budget-reached"');
    expect(lines).not.toContain(KEY);

    // Midnight Pacific is 08:00 UTC in December
    now = Date.parse('2026-12-08T08:00:01Z');
    expect(budget.isReached()).toBe(false);
    await call();
    expect(fake.calls).toHaveLength(3);
  });

  it('logs the feature, model, tokens, cost and cache miss for each call', async () => {
    budget.resetForTests();
    const fake = fakeClaude({ ok: true });
    claudeClient.setTransportForTests(fake.transport);
    await claudeClient.callClaude({
      feature: 'translate',
      system: 'rules',
      content: [{ type: 'text', text: 'hi' }],
      maxTokens: 100,
      schema: { type: 'object' },
      timeoutMs: 1000,
    });
    const line = logSpy.mock.calls.map(c => c[0]).find(l => l.includes('"feature":"translate"'));
    const entry = JSON.parse(line.replace('[capeswap-ai] ', ''));
    expect(entry).toMatchObject({
      feature: 'translate',
      cache: 'miss',
      model: settings.DEFAULT_MODEL,
      inputTokens: 1000,
      outputTokens: 200,
      result: 'ok',
    });
    expect(entry.estCostUsd).toBeGreaterThan(0);
  });
});

describe('saved answers', () => {
  let logSpy;
  beforeEach(() => {
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => logSpy.mockRestore());

  it('gives the same answer to the same question, logs the hit, and forgets after the time', async () => {
    let now = 0;
    const cache = createAnswerCache({ ttlMs: 1000, now: () => now });
    const compute = jest.fn(async () => 'answer');
    const key = cacheKey('q', { a: 1 });
    expect(await cache.remember('sayItSearch', key, compute)).toEqual({
      value: 'answer',
      cached: false,
    });
    expect(await cache.remember('sayItSearch', key, compute)).toEqual({
      value: 'answer',
      cached: true,
    });
    expect(compute).toHaveBeenCalledTimes(1);
    expect(logSpy.mock.calls.map(c => c[0]).join('')).toContain('"cache":"hit"');
    now = 1001;
    await cache.remember('sayItSearch', key, compute);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('makes one call when two people ask at once, and keeps at most maxEntries', async () => {
    const cache = createAnswerCache({ ttlMs: 1000, maxEntries: 2 });
    let release;
    const compute = jest.fn(() => new Promise(resolve => (release = resolve)));
    const a = cache.remember('f', 'k', compute);
    const b = cache.remember('f', 'k', compute);
    release('x');
    expect((await a).value).toBe('x');
    expect((await b).value).toBe('x');
    expect(compute).toHaveBeenCalledTimes(1);
    cache.set('k2', 1);
    cache.set('k3', 1);
    expect(cache.size()).toBe(2);
    expect(cache.get('k')).toBeUndefined();
  });

  it('does not save a failed answer', async () => {
    const cache = createAnswerCache({ ttlMs: 1000 });
    await expect(
      cache.remember('f', 'k', async () => {
        throw new Error('no');
      })
    ).rejects.toThrow('no');
    expect(cache.get('k')).toBeUndefined();
  });
});

describe('visitor limits', () => {
  it('counts a visitor by a short-lived id and their address, and a member by user ID', () => {
    const limiter = createVisitorLimiter({ perDay: 2, perMinute: 100 });
    const res = mockRes();
    const req = mockReq();
    expect(limiter.take(req, res, null).ok).toBe(true);
    // The id was set as a cookie; the next request carries it
    const id = res.cookies.cs_aid;
    expect(id).toMatch(/^[a-f0-9]{32}$/);
    const again = mockReq({}, { cookies: { cs_aid: id } });
    expect(limiter.take(again, mockRes(), null).ok).toBe(true);
    expect(limiter.take(again, mockRes(), null)).toMatchObject({ ok: false, reason: 'day' });

    // A new id from the same address gets its own 2, up to 3 times 2 for the address
    const fresh = () => mockReq({}, { cookies: {} });
    expect(limiter.take(fresh(), mockRes(), null).ok).toBe(true);
    expect(limiter.take(fresh(), mockRes(), null).ok).toBe(true);
    expect(limiter.take(fresh(), mockRes(), null).ok).toBe(true);
    expect(limiter.take(fresh(), mockRes(), null).ok).toBe(true);
    expect(limiter.take(fresh(), mockRes(), null)).toMatchObject({ ok: false });

    // Signed in: counted by the user ID only
    expect(limiter.take(mockReq(), mockRes(), 'user-1').ok).toBe(true);
    expect(limiter.take(mockReq(), mockRes(), 'user-1').ok).toBe(true);
    expect(limiter.take(mockReq(), mockRes(), 'user-1').ok).toBe(false);
  });
});

describe('review flags', () => {
  it('opens a review, replaces a flag of the same kind, and keeps the listing closed until approved', () => {
    let review = flags.reviewOf({});
    review = flags.withFlag(
      review,
      { kind: 'knockoff', reason: 'Says KO', words: ['KO'] },
      { closed: true, at: '2026-12-07T10:00:00Z' }
    );
    review = flags.withFlag(review, { kind: 'knockoff', reason: 'Says KO again', words: ['KO'] });
    expect(review.flags).toHaveLength(1);
    expect(review.closedByReview).toBe(true);
    expect(flags.mustStayClosed({ capeswapReview: review })).toBe(true);

    const approved = flags.approvedReview(review);
    expect(approved).toMatchObject({ state: 'approved', flags: [], closedByReview: false });
    expect(approved.approvedFlags[0].words).toEqual(['KO']);
    expect(flags.mustStayClosed({ capeswapReview: approved })).toBe(false);

    const kept = flags.keptClosedReview(review, { reason: 'A recast' });
    expect(kept).toMatchObject({ state: 'kept-closed', decisionReason: 'A recast' });
    expect(flags.mustStayClosed({ capeswapReview: kept })).toBe(true);
  });

  it('refuses an unknown kind', () => {
    expect(() => flags.withFlag(flags.reviewOf({}), { kind: 'other' })).toThrow();
  });
});

describe('the review store', () => {
  let logSpy;
  beforeEach(() => {
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    reviewStore.clearCacheForTests();
  });
  afterEach(() => logSpy.mockRestore());

  it('flags and closes a listing, lists it newest first, then Approve opens it again', async () => {
    const { client, store, writes } = fakeIntegration([
      integrationListing({ id: L1, title: 'KO Iron Man' }),
      integrationListing({ id: L2, title: 'Batman statue' }),
    ]);
    await reviewStore.flagListing({
      client,
      listingId: L1,
      flag: { kind: 'knockoff', reason: 'The title says KO', words: ['KO'] },
      close: true,
    });
    await reviewStore.flagListing({
      client,
      listingId: L2,
      flag: { kind: 'photo-reuse', reason: 'Same photo as another listing', otherListingId: L1 },
    });
    expect(store.get(L1).attributes.state).toBe('closed');
    expect(store.get(L2).attributes.state).toBe('published');

    const { items } = await reviewStore.listForReview(client, { fresh: true });
    expect(items.map(i => i.listing.id)).toEqual([L2, L1]);
    expect(items[0].others.map(o => o.id)).toEqual([L1]);

    expect(await reviewStore.approve({ client, listingId: L1 })).toEqual({
      ok: true,
      reopened: true,
    });
    expect(store.get(L1).attributes.state).toBe('published');
    const { falseAlarms } = await reviewStore.listForReview(client, { fresh: true });
    expect(falseAlarms).toEqual([expect.objectContaining({ listingId: L1, words: ['KO'] })]);
    expect(writes.map(w => w.path)).toContain('listings/open');
  });

  it('Keep closed closes the listing and saves the reason', async () => {
    const { client, store } = fakeIntegration([integrationListing({ id: L1 })]);
    await reviewStore.flagListing({
      client,
      listingId: L1,
      flag: { kind: 'photo-reuse', reason: 'Same photo', otherListingId: L2 },
    });
    await reviewStore.keepClosed({ client, listingId: L1, reason: 'Stolen photos' });
    expect(store.get(L1).attributes.state).toBe('closed');
    expect(store.get(L1).attributes.metadata.capeswapReview).toMatchObject({
      state: 'kept-closed',
      decisionReason: 'Stolen photos',
    });
  });

  it('an approved photo proof gets its badge', async () => {
    const { client, store } = fakeIntegration([integrationListing({ id: L1 })]);
    await reviewStore.flagListing({
      client,
      listingId: L1,
      flag: {
        kind: 'photo-proof',
        reason: 'The code is hard to read',
        imageId: 'img-9',
        proofDate: '2026-12-07',
      },
    });
    await reviewStore.approve({ client, listingId: L1 });
    expect(store.get(L1).attributes.metadata.photoProof).toMatchObject({
      imageId: 'img-9',
      date: '2026-12-07',
    });
  });
});

describe('who may open the review page', () => {
  it('only emails in ADMIN_EMAILS, any case', () => {
    const env = { ADMIN_EMAILS: ' Owner@CapeSwap.com , second@capeswap.com' };
    expect(isAdminEmail('owner@capeswap.com', env)).toBe(true);
    expect(isAdminEmail('second@capeswap.com', env)).toBe(true);
    expect(isAdminEmail('someone@capeswap.com', env)).toBe(false);
    expect(isAdminEmail('owner@capeswap.com', {})).toBe(false);
    expect(isAdminEmail(undefined, env)).toBe(false);
  });
});
