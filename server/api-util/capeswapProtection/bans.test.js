/**
 * Protection suite, Phase 4.1: bans that follow the person. Fake Sharetribe, storage, Stripe and
 * label company.
 */
jest.mock('../capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});
jest.mock('../capeswapIntegration', () => {
  const actual = jest.requireActual('../capeswapIntegration');
  return { ...actual, getIntegrationClient: jest.fn() };
});

const { requireUser } = require('../capeswapFirsts/routeHelpers');
const { getIntegrationClient } = require('../capeswapIntegration');
const { resetLabelsSetupForTests } = require('../capeswapLabels/setup');
const identifiers = require('../capeswapAntiScam/identifiers');
const { assertCheckoutAllowed } = require('../capeswapAntiScam/checkout');
const { runListingChecks } = require('../capeswapReview/listingChecks');
const flags = require('../capeswapReview/flags');
const standard = require('./standardAddress');
const routes = require('../../api/capeswapProtection');
const { isProtectionOn } = require('./settings');
const bans = require('./bans');
const { ENV: BASE, fakeBucket, fakeOrders, paidOrder } = require('./testHelpers');

const ENV = {
  ...BASE,
  PROTECT_BAN_GRAPH: 'true',
  ANTI_SCAM_HASH_SECRET: 'test-secret-0123456789',
  ANTI_SCAM_STRIPE_KEY: 'rk_test_abcdefghijkl',
  PROTECT_RADAR_STRIPE_KEY: 'rk_test_radarkey0123',
};
const BAD = '00000000-0000-4000-8000-00000000b001';
const OTHER = '00000000-0000-4000-8000-00000000b002';
const ADMIN = '00000000-0000-4000-8000-0000000000ad';
const LISTING = '00000000-0000-4000-8000-000000001001';
const THEIRS = '00000000-0000-4000-8000-000000001002';
const TX = '00000000-0000-4000-8000-0000000000f1';
const NOW = new Date('2026-12-21T12:00:00.000Z');

const world = () => ({
  users: [
    {
      id: BAD,
      type: 'user',
      stripeAccountId: 'acct_badseller01',
      attributes: {
        email: 'Bad.Buyer+toys@gmail.com',
        profile: {
          displayName: 'Bad B',
          metadata: {},
          protectedData: { phoneNumber: '(512) 555-0100' },
        },
      },
    },
    {
      id: OTHER,
      type: 'user',
      stripeAccountId: 'acct_otherseller',
      attributes: {
        email: 'someone@example.com',
        profile: { displayName: 'Other O', metadata: {} },
      },
    },
  ],
  listings: [
    { id: LISTING, authorId: BAD, attributes: { title: 'Thor', state: 'published', metadata: {} } },
    {
      id: THEIRS,
      authorId: OTHER,
      attributes: { title: 'Hulk', state: 'published', metadata: {} },
    },
  ],
  orders: [paidOrder({ id: TX, customerId: BAD })],
});

// Stripe: one card for each payment, block lists, and a payout bank for each account
const fakeStripe = ({ lists = true, banks = {} } = {}) => {
  const items = new Map();
  const answer = (status, body) => ({ ok: status < 300, status, json: async () => body });
  const transport = async (url, options = {}) => {
    const path = url.replace('https://api.stripe.com/v1/', '');
    if (path.startsWith('payment_intents/')) {
      return answer(200, {
        status: 'succeeded',
        payment_method: { card: { fingerprint: 'fpBadCard1234' } },
      });
    }
    if (path.startsWith('payment_methods/')) {
      return answer(200, { card: { fingerprint: 'fpBadCard1234' } });
    }
    if (path.startsWith('radar/value_lists?')) {
      return answer(200, {
        data: lists
          ? [
              {
                id: 'rsl_cards0',
                alias: 'card_fingerprint_blocklist',
                item_type: 'card_fingerprint',
              },
              { id: 'rsl_mail00', alias: 'my_email_blocks', name: 'x', item_type: 'email' },
              { id: 'rsl_allow0', alias: 'email_allowlist', name: 'x', item_type: 'email' },
            ]
          : [],
      });
    }
    if (path === 'radar/value_list_items' && options.method === 'POST') {
      const form = new URLSearchParams(options.body);
      const id = `rsli_item000${items.size + 1}`;
      items.set(id, `${form.get('value_list')} ${form.get('value')}`);
      return answer(200, { id });
    }
    if (path.startsWith('radar/value_list_items/') && options.method === 'DELETE') {
      items.delete(path.split('/').pop());
      return answer(200, {});
    }
    if (path.startsWith('accounts/')) {
      const bank = banks[path.split('/')[1]];
      return answer(200, { data: bank ? [{ fingerprint: bank }] : [] });
    }
    return answer(404, {});
  };
  return { items, transport };
};

const setUp = (options = {}) => {
  const bucket = fakeBucket();
  const stripe = fakeStripe(options);
  const base = world();
  const sharetribe = fakeOrders({
    ...base,
    listings: [...base.listings, ...(options.listings || [])],
  });
  // (storage and Stripe share one door in the code that reads cards)
  const transport = (url, o) =>
    url.startsWith('https://api.stripe.com') ? stripe.transport(url, o) : bucket.transport(url, o);
  return { bucket, stripe, sharetribe, transport, client: sharetribe.client };
};
const banIt = (w, extra = {}) =>
  bans.banAccount({
    client: w.client,
    userId: BAD,
    reason: 'swap-fraud',
    by: ADMIN,
    env: ENV,
    transport: w.transport,
    stripe: w.transport,
    now: NOW,
    ...extra,
  });
const match = (w, raw, env = ENV) =>
  identifiers.matchingKinds(raw, { env, transport: w.transport });

beforeEach(() => {
  bans.clearForTests();
  identifiers.clearForTests();
  standard.clearForTests();
  resetLabelsSetupForTests();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

describe('banning an account', () => {
  it('remembers email, phones, address, card and payout bank, and nothing in plain text', async () => {
    const w = setUp({ banks: { acct_badseller01: 'bankBad12345' } });
    const { ban } = await banIt(w);
    expect(ban.kinds).toEqual({ card: 1, address: 1, phone: 2, email: 1, bank: 1 });

    const stored = [...w.bucket.files.values()].map(b => b.toString('utf8')).join('\n');
    ['Bad', 'gmail', '512', '555', 'Main', '78701', 'fpBadCard', 'bankBad', 'acct_'].forEach(text =>
      expect(stored).not.toContain(text)
    );
    const logged = console.log.mock.calls.flat().join('\n'); // eslint-disable-line no-console
    expect(logged).not.toContain(BAD);
  });

  it("closes the account's live listings, with nothing about a ban on them", async () => {
    const w = setUp();
    expect((await banIt(w)).ban.listings).toBe(1);
    const shown = await w.client.get('listings/show', { id: LISTING });
    expect(shown.data.attributes.state).toBe('closed');
    expect(JSON.stringify(shown.data.attributes.metadata)).not.toMatch(/ban/i);
    expect(flags.mustStayClosed(shown.data.attributes.metadata)).toBe(true);
  });

  it('keeps a listing closed that was only waiting for a missing photo', async () => {
    const closed = (id, metadata) => ({
      id: `00000000-0000-4000-8000-00000000100${id}`,
      authorId: BAD,
      attributes: { title: 'Loki', state: 'closed', metadata },
    });
    const hold = { needs: ['flat-lay'], at: '2026-12-21T10:00:00.000Z', closed: true };
    const waiting = closed(3, { capeswapProtectionHold: hold });
    const ended = closed(4, {});
    const w = setUp({ listings: [waiting, ended] });
    expect((await banIt(w)).ban.listings).toBe(2);
    const metadataOf = async ({ id }) =>
      (await w.client.get('listings/show', { id })).data.attributes.metadata;
    // The photo arrives: a closed review now keeps it closed
    expect(flags.mustStayClosed(await metadataOf(waiting))).toBe(true);
    // One the seller ended is left alone
    expect(await metadataOf(ended)).toEqual({});
  });

  it("puts the card and email on Stripe's block lists, and takes them off when lifted", async () => {
    const w = setUp();
    const { ban } = await banIt(w);
    expect([...w.stripe.items.values()].sort()).toEqual([
      'rsl_cards0 fpBadCard1234',
      'rsl_mail00 Bad.Buyer+toys@gmail.com',
    ]);
    expect(ban.radar).toMatchObject({ done: true, counts: { card: 1, email: 1 } });

    const lifted = await bans.liftBan({
      userId: BAD,
      env: ENV,
      transport: w.transport,
      stripe: w.transport,
    });
    expect(lifted).toEqual({ lifted: true, radarLeft: 0 });
    expect(w.stripe.items.size).toBe(0);
    expect(await match(w, { emails: ['badbuyer@gmail.com'], userId: OTHER })).toEqual([]);
  });

  it('works without block lists or a key at Stripe, and says so', async () => {
    const w = setUp({ lists: false });
    expect((await banIt(w)).ban.radar).toMatchObject({ done: false, reason: 'no-list' });
    const { PROTECT_RADAR_STRIPE_KEY: gone, ...noKey } = ENV;
    expect((await banIt(w, { env: noKey })).ban.radar).toMatchObject({ reason: 'no-key' });
    // (banned twice is still one ban)
    const all = await bans.readBans({ env: ENV, transport: w.transport });
    expect(all.filter(bans.isOpen)).toHaveLength(1);
  });

  it('does nothing while the switch is off, and needs a real reason', async () => {
    const w = setUp();
    const off = { ...ENV, PROTECT_BAN_GRAPH: 'false' };
    expect(await banIt(w, { env: off })).toEqual({ problem: 'off' });
    expect(await banIt(w, { reason: 'annoying' })).toEqual({ problem: 'reason' });
    expect(w.bucket.files.size).toBe(0);
    expect(isProtectionOn('banGraph', { ...ENV, ANTI_SCAM_HASH_SECRET: '' })).toBe(false);
  });
});

describe('another account of the same person', () => {
  it('is found by its email, phone, address, card or payout bank', async () => {
    const w = setUp({ banks: { acct_badseller01: 'bankBad12345' } });
    await banIt(w);
    expect(await match(w, { emails: ['b.a.d.buyer@googlemail.com'] })).toEqual(['email']);
    expect(await match(w, { phones: ['+1 512 555 0100'] })).toEqual(['phone']);
    const address = { line1: '1 Main Street', postalCode: '78701-1234' };
    expect(await match(w, { addresses: [address] })).toEqual(['address']);
    expect(await match(w, { fingerprints: ['fpBadCard1234'] })).toEqual(['card']);
    expect(await match(w, { banks: ['bankBad12345'] })).toEqual(['bank']);
    expect(await match(w, { emails: ['good@example.com'], userId: OTHER })).toEqual([]);
    expect(await match(w, { userId: BAD })).toEqual(['account']);
  });

  it('is found when only USPS writes the two addresses the same way', async () => {
    const env = {
      ...ENV,
      CAPESWAP_LABELS_ENABLED: 'true',
      SHIPPO_API_TOKEN: 'shippo_test_0123456789',
    };
    const w = setUp();
    const typed = { line1: '1 Main St Rear', city: 'Austin', state: 'TX', postalCode: '78701' };
    const labels = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        validation_results: { is_valid: true },
        street1: '1 MAIN ST',
        street2: '',
        zip: '78701-0001',
      }),
      text: async () => '',
    }));
    await banIt(w, { env, labels });
    identifiers.clearForTests();
    standard.clearForTests();
    const kinds = await identifiers.matchingKinds(
      { addresses: [typed], userId: OTHER },
      { env, transport: w.transport, labels }
    );
    expect(labels).toHaveBeenCalled();
    expect(kinds).toEqual(['address']);
  });

  it('is stopped at checkout with the plain "under review" answer, and noted for the admins', async () => {
    const w = setUp();
    await banIt(w);
    const sdk = {
      currentUser: {
        show: async () => ({
          data: {
            data: { id: { uuid: OTHER }, attributes: { email: 'badbuyer@gmail.com', profile: {} } },
          },
        }),
      },
    };
    const checkout = {
      sdk,
      listing: { id: { uuid: LISTING } },
      bodyParams: { params: { protectedData: {} } },
      transition: 'transition/request-payment',
      isSpeculative: false,
      env: ENV,
      transport: w.transport,
    };
    await expect(assertCheckoutAllowed(checkout)).rejects.toMatchObject({
      status: 403,
      statusText: 'capeswapAccountReview',
    });
    const [review] = await identifiers.readReviews({ env: ENV, transport: w.transport });
    expect(review).toMatchObject({ buyerId: OTHER, kinds: ['email'], stage: 'checkout' });

    // An admin lets them through: the next checkout goes on, and can be stopped again
    const clear = value =>
      bans.clearAccount({ userId: OTHER, clear: value, env: ENV, transport: w.transport });
    await clear(true);
    await expect(assertCheckoutAllowed(checkout)).resolves.toBeUndefined();
    await clear(false);
    await expect(assertCheckoutAllowed(checkout)).rejects.toThrow();
  });

  it('has a new listing held for review', async () => {
    const w = setUp({
      banks: { acct_badseller01: 'bankSame0001', acct_otherseller: 'bankSame0001' },
    });
    await banIt(w);
    const options = { client: w.client, listingId: THEIRS, env: ENV };
    const found = await bans.sellerMatchOf({
      ...options,
      transport: w.transport,
      stripe: w.transport,
    });
    expect(found).toMatchObject({
      sellerId: OTHER,
      kinds: ['bank'],
      flag: { kind: 'account-check' },
    });
    // The answer is remembered for a few minutes, so a burst of edits asks once
    const reads = jest.spyOn(w.client, 'get');
    await bans.sellerMatchOf({ ...options, transport: w.transport });
    expect(reads.mock.calls.map(([path]) => path)).toEqual(['listings/show']);
  });

  it('is noted at signup', async () => {
    const w = setUp();
    await banIt(w);
    const handler = bans.createSignupHandler({ env: ENV, transport: w.transport });
    expect(handler.eventTypes).toEqual(['user/created']);
    const event = (id, email) => ({
      attributes: { resource: { id: { uuid: id }, attributes: { email, profile: {} } } },
    });
    await handler.handle([event(OTHER, 'bad.buyer@gmail.com'), event(ADMIN, 'ok@example.com')]);
    const reviews = await identifiers.readReviews({ env: ENV, transport: w.transport });
    expect(reviews.map(r => [r.buyerId, r.stage])).toEqual([[OTHER, 'signup']]);
  });
});

describe('the listing checks', () => {
  const before = { ...process.env };
  afterEach(() => {
    process.env = { ...before };
    delete global.fetch;
  });

  it('close a match once; an approved listing stays open', async () => {
    const w = setUp();
    await banIt(w);
    const { PROTECT_RADAR_STRIPE_KEY: gone, ...env } = ENV;
    Object.assign(process.env, env);
    const realFetch = global.fetch;
    global.fetch = w.transport;
    try {
      // A banned account opens its listing again
      const listing = () => w.client.get('listings/show', { id: LISTING });
      await w.client.post('listings/update', { id: LISTING, metadata: { capeswapReview: null } });
      await w.client.post('listings/open', { id: LISTING });
      const result = await runListingChecks({ client: w.client, listingId: LISTING });
      expect(result.accountCheck).toBe(true);
      const { metadata, state } = (await listing()).data.attributes;
      expect(state).toBe('closed');

      const approved = flags.approvedReview(flags.reviewOf(metadata));
      await w.client.post('listings/update', {
        id: LISTING,
        metadata: { capeswapReview: approved },
      });
      await w.client.post('listings/open', { id: LISTING });
      const second = await runListingChecks({ client: w.client, listingId: LISTING });
      expect(second.accountCheck).toBeUndefined();
      expect((await listing()).data.attributes.state).toBe('published');
    } finally {
      global.fetch = realFetch;
    }
  });
});

describe('a claim that ends in a ban', () => {
  const options = w => ({ env: ENV, transport: w.transport, stripe: w.transport });

  it("is remembered, and forgotten when the buyer's pause is lifted", async () => {
    const w = setUp();
    await bans.banAfterClaim({ client: w.client, userId: BAD, ...options(w) });
    expect(await match(w, { userId: BAD })).toEqual(['account']);
    await bans.liftAfterClaim({ userId: BAD, ...options(w) });
    expect(await match(w, { userId: BAD })).toEqual([]);
  });

  it("doesn't lift a ban an admin made", async () => {
    const w = setUp();
    await banIt(w);
    expect(await bans.liftAfterClaim({ userId: BAD, ...options(w) })).toBeNull();
    // Forgetting a paused buyer keeps it too
    await identifiers.syncBuyer({ client: w.client, buyerId: BAD, ...options(w) });
    expect(await match(w, { userId: BAD })).toEqual(['account']);
  });

  it('never stops the claim itself when something fails', async () => {
    const client = { get: async () => Promise.reject(new Error('down')) };
    await expect(bans.banAfterClaim({ client, userId: BAD, env: ENV })).resolves.toBeNull();
  });
});

describe('the admin page', () => {
  const call = async (w, name, body, options = {}) => {
    const res = { set: () => res, end: () => res };
    res.status = code => Object.assign(res, { statusCode: code });
    res.json = res.send = b => Object.assign(res, { body: b });
    await routes[name]({ body, query: {} }, res, {
      env: ENV,
      transport: w.transport,
      stripe: w.transport,
      ...options,
    });
    return res;
  };
  const signedIn = w => {
    getIntegrationClient.mockReturnValue(w.client);
    requireUser.mockResolvedValue({ userId: ADMIN, user: { id: { uuid: ADMIN } } });
  };

  it('bans from a profile link, lists it with who matches, and lifts it', async () => {
    const w = setUp();
    signedIn(w);
    const link = `https://www.capeswap.com/u/${BAD}`;
    const made = await call(w, 'ban', { account: link, reason: 'counterfeit', note: 'Fake Thor' });
    expect(made.body).toMatchObject({ ok: true, listings: 1, radar: { done: true } });
    await identifiers.flagForReview(
      { buyerId: OTHER, kinds: ['email'], stage: 'signup' },
      { env: ENV, transport: w.transport }
    );
    const shown = (await call(w, 'adminBans')).body;
    expect(shown.bans).toMatchObject([{ userId: BAD, name: 'Bad B', reason: 'counterfeit' }]);
    expect(shown.matches).toMatchObject([
      { userId: OTHER, name: 'Other O', times: 1, cleared: false },
    ]);
    // No hash, and no id of a Stripe list item, ever leaves the server
    expect(JSON.stringify(shown)).not.toMatch(/rsli_|"h":/);

    expect((await call(w, 'unban', { userId: BAD })).body).toMatchObject({ ok: true });
    expect((await call(w, 'adminBans')).body.bans).toEqual([]);
  });

  it('refuses your own account, text without an account, and everything while off', async () => {
    const w = setUp();
    signedIn(w);
    const own = await call(w, 'ban', { account: ADMIN, reason: 'counterfeit' });
    expect(own.body).toMatchObject({ ok: false, reason: 'own-account' });
    expect((await call(w, 'ban', { account: 'bob', reason: 'counterfeit' })).body.ok).toBe(false);
    const off = { env: { ...ENV, PROTECT_BAN_GRAPH: '' } };
    expect((await call(w, 'adminBans', {}, off)).body.ok).toBe(false);
    expect((await call(w, 'ban', { account: BAD, reason: 'counterfeit' }, off)).body.ok).toBe(
      false
    );
  });
});
