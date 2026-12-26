/**
 * CapeSwap safety (22 features, batch 1): the server rules, run against a stand-in for
 * Sharetribe's Integration API (testWorld.js).
 */
const { createWorld } = require('./testWorld');
const { createKeeper } = require('./keeper');
const inbox = require('./inbox');
const blocks = require('./blocks');
const reports = require('./reports');
const links = require('./links');
const { limitsFor, setFoundingSeller } = require('./sellerLimits');
const { createMessageHandler } = require('./messageWatch');
const { runListingChecks, clearForTests } = require('../capeswapReview/listingChecks');
const reviewStore = require('../capeswapReview/reviewStore');
const flags = require('../capeswapReview/flags');
const { createEventWatcher, createPlace } = require('../capeswapEvents/eventWatcher');
const { createListingHandler } = require('../capeswapReview/listingWatcher');

const OWNER = '5f1b2c3d-0000-4000-8000-000000000001';
const env = { ...process.env };

const setUp = () => {
  const world = createWorld();
  world.addUser({ id: OWNER, displayName: 'Owner' });
  const keeper = createKeeper({ client: world.client, userId: OWNER });
  const seller = world.addUser({ displayName: 'Sam' });
  const buyer = world.addUser({ displayName: 'Bea' });
  const resource = user => ({
    id: { uuid: user.id },
    attributes: {
      profile: {
        displayName: user.displayName,
        privateData: user.privateData,
        metadata: user.metadata,
      },
    },
  });
  return { world, keeper, seller, buyer, client: world.client, resource };
};

beforeEach(() => {
  process.env = {
    ...env,
    // Only the rules under test: the AI checks and the 20 Firsts guards stay out of the way
    KNOCKOFF_CHECK_ENABLED: 'false',
    PHOTO_REUSE_CHECK_ENABLED: 'false',
    FIRSTS_IN_HAND_ENABLED: 'false',
    FIRSTS_FAMILY_MODE_ENABLED: 'false',
    FIRSTS_EDITION_GUARD_ENABLED: 'false',
    FIRSTS_CAPESWAP_HISTORY_ENABLED: 'false',
    FIRSTS_RECEIPT_ON_FILE_ENABLED: 'false',
  };
  clearForTests();
  reviewStore.clearCacheForTests();
  blocks.clearCacheForTests();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  process.env = env;
  jest.restoreAllMocks();
});

describe('Admin inbox', () => {
  it('keeps each entry once and makes room when a kind is full', async () => {
    const { keeper } = setUp();
    const entry = n => ({ id: inbox.entryId('message', n), k: 'message', at: `t${n}` });
    expect(await inbox.addEntry(keeper, entry(1))).toEqual({ ok: true });
    expect(await inbox.addEntry(keeper, entry(1))).toEqual({ ok: true, already: true });
    for (let n = 2; n <= inbox.CAPS.message + 2; n += 1) {
      await inbox.addEntry(keeper, entry(n));
    }
    await inbox.addEntry(keeper, { id: 'r1', k: 'report', at: 't' });
    const saved = await inbox.readInbox(keeper, { fresh: true });
    expect(saved.items.filter(i => i.k === 'message')).toHaveLength(inbox.CAPS.message);
    expect(saved.items.some(i => i.id === entry(1).id)).toBe(false);
    expect(saved.items.some(i => i.id === 'r1')).toBe(true);
    expect(saved.dropped).toBe(2);
    expect(JSON.stringify(saved).length).toBeLessThan(12000);
  });

  it('takes out what the owner decided', async () => {
    const { keeper } = setUp();
    await inbox.addEntry(keeper, { id: 'a', k: 'report', at: 't' });
    await inbox.addEntry(keeper, { id: 'b', k: 'link', at: 't' });
    expect(await inbox.removeEntries(keeper, i => i.id === 'a')).toHaveLength(1);
    expect(await inbox.removeEntries(keeper, i => i.id === 'a')).toHaveLength(0);
    expect((await inbox.readInbox(keeper)).items.map(i => i.id)).toEqual(['b']);
  });
});

describe('Off-site deal blocker: the server’s own check', () => {
  const run = async (setup, content, sender) => {
    const { world, keeper, seller, buyer, client } = setup;
    const listing = world.addListing({ authorId: seller.id, silent: true });
    const tx = world.addTransaction({
      listingId: listing.id,
      providerId: seller.id,
      customerId: buyer.id,
    });
    world.addMessage({ transactionId: tx.id, senderId: (sender || buyer).id, content });
    const watcher = createEventWatcher({
      client,
      handlers: [createMessageHandler({ client, keeper })],
      place: createPlace(keeper),
      now: () => Date.parse('2027-01-05T12:00:00.000Z'),
    });
    await watcher.pollOnce();
    return { tx, items: (await inbox.readInbox(keeper, { fresh: true })).items };
  };

  it('puts a message with payment words in the inbox, with what was found', async () => {
    const setup = setUp();
    const { tx, items } = await run(setup, 'Can you do z e l l e? My cell is 555-123-4567');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      k: 'message',
      tx: tx.id,
      sender: setup.buyer.id,
      name: 'Bea',
      kinds: ['phone', 'payment', 'outside'],
      text: 'Can you do z e l l e? My cell is 555-123-4567',
    });
  });

  it('leaves an ordinary message alone', async () => {
    const { items } = await run(setUp(), 'Thanks! Shipping tomorrow with USPS.');
    expect(items).toHaveLength(0);
  });

  it('flags a message sent to someone who blocked the sender', async () => {
    const setup = setUp();
    setup.seller.privateData.capeswapBlocked = [setup.buyer.id];
    const { items } = await run(setup, 'Hello again');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kinds: [], toBlocker: true });
  });

  it('does nothing while both switches are off', async () => {
    process.env.FEATURE_DEAL_BLOCKER_ENABLED = 'false';
    process.env.FEATURE_BLOCK_REPORT_ENABLED = 'false';
    const { items } = await run(setUp(), 'venmo me');
    expect(items).toHaveLength(0);
  });

  it('keeps only a short piece of a long message', async () => {
    const { items } = await run(setUp(), `venmo ${'x'.repeat(500)}`);
    expect(items[0].text).toHaveLength(120);
  });
});

describe('Verified collector links', () => {
  it('gives a code, waits for the owner, and shows the link once approved', async () => {
    const { world, keeper, seller, client, resource } = setUp();
    const asked = await links.requestLink({
      client,
      keeper,
      user: resource(seller),
      platform: 'instagram',
      link: 'https://www.instagram.com/SamCollects/',
    });
    expect(asked.ok).toBe(true);
    expect(asked.links.instagram).toMatchObject({ handle: 'samcollects', status: 'pending' });
    expect(asked.links.instagram.code).toMatch(/^CAPE-[A-Z2-9]{6}$/);
    // A name that waits is not public
    expect(seller.privateData.capeswapLinkRequests.instagram.status).toBe('pending');
    expect(JSON.stringify(seller.metadata)).not.toContain('samcollects');
    const waiting = (await inbox.readInbox(keeper, { fresh: true })).items;
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({
      k: 'link',
      user: seller.id,
      name: 'Sam',
      platform: 'instagram',
      handle: 'samcollects',
      code: asked.links.instagram.code,
    });

    // The same request again changes nothing
    const again = await links.requestLink({
      client,
      keeper,
      user: resource(seller),
      platform: 'instagram',
      link: '@samcollects',
    });
    expect(again.unchanged).toBe(true);

    const decided = await links.decideLink({
      client,
      keeper,
      userId: seller.id,
      platform: 'instagram',
      handle: 'samcollects',
      action: 'approve',
    });
    expect(decided).toEqual({ ok: true });
    const saved = world.users.get(seller.id);
    expect(saved.metadata.capeswapLinks).toEqual({
      instagram: {
        handle: 'samcollects',
        url: 'https://www.instagram.com/samcollects/',
        status: 'approved',
      },
    });
    expect(saved.privateData.capeswapLinkRequests).toEqual({});
    expect(links.linksForOwner(resource(saved)).instagram).toEqual(
      expect.objectContaining({ status: 'approved', code: asked.links.instagram.code })
    );
    expect((await inbox.readInbox(keeper, { fresh: true })).items).toHaveLength(0);
  });

  it('starts over when the seller changes the name', async () => {
    const { keeper, seller, client, resource } = setUp();
    seller.metadata.capeswapLinks = {
      reddit: { handle: 'Sam_One', status: 'approved', code: 'CAPE-AAAAAA' },
    };
    const asked = await links.requestLink({
      client,
      keeper,
      user: resource(seller),
      platform: 'reddit',
      link: 'u/Sam_Two',
    });
    expect(asked.links.reddit).toMatchObject({ handle: 'Sam_Two', status: 'pending' });
    expect(asked.links.reddit.code).not.toBe('CAPE-AAAAAA');
  });

  it('keeps a name that was turned down private', async () => {
    const { keeper, seller, client, resource } = setUp();
    const ask = { client, keeper, platform: 'reddit' };
    await links.requestLink({ ...ask, user: resource(seller), link: 'u/Sam_One' });
    const decision = { userId: seller.id, handle: 'Sam_One', action: 'reject' };
    expect(await links.decideLink({ ...ask, ...decision })).toEqual({ ok: true });
    expect(links.linksForOwner(resource(seller)).reddit.status).toBe('rejected');
    expect(JSON.stringify(seller.metadata)).not.toContain('Sam_One');
  });

  it('approves nothing a seller wrote in their own private data', async () => {
    const { keeper, seller, client, resource } = setUp();
    seller.privateData.capeswapLinkRequests = {
      instagram: { handle: 'someonefamous', status: 'approved' },
    };
    const ask = { client, keeper, platform: 'reddit' };
    await links.requestLink({ ...ask, user: resource(seller), link: 'u/Sam_One' });
    expect(seller.metadata.capeswapLinks).toEqual({});
    // Nor another address under the name the owner looked at
    seller.privateData.capeswapLinkRequests.reddit.url = 'https://example.com/';
    await links.decideLink({
      ...ask,
      userId: seller.id,
      handle: 'Sam_One',
      action: 'approve',
    });
    expect(seller.metadata.capeswapLinks).toEqual({
      reddit: {
        handle: 'Sam_One',
        url: 'https://www.reddit.com/user/Sam_One',
        status: 'approved',
      },
    });
  });

  it('gives different sellers different codes for the same name', () => {
    expect(links.codeFor('user-a', 'instagram', 'sam')).not.toBe(
      links.codeFor('user-b', 'instagram', 'sam')
    );
    expect(links.codeFor('user-a', 'instagram', 'sam')).toBe(
      links.codeFor('user-a', 'instagram', 'sam')
    );
  });

  it('refuses a link that is not that place’s, and an old tap on a changed request', async () => {
    const { keeper, seller, client, resource } = setUp();
    const bad = await links.requestLink({
      client,
      keeper,
      user: resource(seller),
      platform: 'instagram',
      link: 'https://example.com/sam',
    });
    expect(bad).toEqual({ ok: false, error: 'bad-link' });
    await links.requestLink({
      client,
      keeper,
      user: resource(seller),
      platform: 'whatnot',
      link: 'sam',
    });
    const stale = await links.decideLink({
      client,
      keeper,
      userId: seller.id,
      platform: 'whatnot',
      handle: 'someone-else',
      action: 'approve',
    });
    expect(stale).toEqual({ ok: false, error: 'changed' });
    expect(seller.privateData.capeswapLinkRequests.whatnot.status).toBe('pending');
  });

  it('removes a link and its request', async () => {
    const { keeper, seller, client, resource } = setUp();
    await links.requestLink({
      client,
      keeper,
      user: resource(seller),
      platform: 'discord',
      link: 'sam.c',
    });
    const removed = await links.removeLink({
      client,
      keeper,
      user: resource(seller),
      platform: 'discord',
    });
    expect(removed.links.discord).toBe(null);
    expect(seller.metadata.capeswapLinks).toEqual({});
    expect((await inbox.readInbox(keeper, { fresh: true })).items).toHaveLength(0);
  });
});

describe('New seller limits', () => {
  it('tells the form what applies to a seller', async () => {
    const { world, seller, client } = setUp();
    for (let i = 0; i < 4; i += 1) {
      world.addListing({ authorId: seller.id, silent: true });
    }
    world.addListing({ authorId: seller.id, state: 'closed', silent: true });
    world.addListing({
      authorId: seller.id,
      publicData: { listingType: 'capeswap-collection' },
      silent: true,
    });
    expect(await limitsFor({ client, userId: seller.id, metadata: seller.metadata })).toMatchObject(
      {
        limited: true,
        sales: 0,
        salesNeeded: 3,
        openListings: 4,
        maxListings: 10,
        maxPriceCents: 50000,
      }
    );
    expect(
      await limitsFor({ client, userId: seller.id, metadata: { successfulSales: 3 } })
    ).toMatchObject({ limited: false });
  });

  it('closes a new seller’s listing over $500, and opens it once the price fits', async () => {
    const { world, seller, client } = setUp();
    const listing = world.addListing({ authorId: seller.id, price: 75000, silent: true });
    const result = await runListingChecks({ client, listingId: listing.id });
    expect(result.sellerLimit).toBe('price');
    expect(listing.state).toBe('closed');
    expect(listing.metadata.capeswapSellerLimit).toMatchObject({ reason: 'price', closed: true });

    // The seller opens it again without changing the price: closed again
    listing.state = 'published';
    await runListingChecks({ client, listingId: listing.id });
    expect(listing.state).toBe('closed');

    listing.price = 45000;
    const fixed = await runListingChecks({ client, listingId: listing.id });
    expect(fixed.sellerLimit).toBeUndefined();
    expect(listing.state).toBe('published');
    expect(listing.metadata.capeswapSellerLimit).toBe(null);
  });

  it('closes the 11th open listing, but not a collection item', async () => {
    const { world, seller, client } = setUp();
    for (let i = 0; i < 10; i += 1) {
      world.addListing({ authorId: seller.id, silent: true });
    }
    const collection = world.addListing({
      authorId: seller.id,
      publicData: { listingType: 'capeswap-collection' },
      silent: true,
    });
    await runListingChecks({ client, listingId: collection.id });
    expect(collection.state).toBe('published');

    const eleventh = world.addListing({ authorId: seller.id, silent: true });
    const result = await runListingChecks({ client, listingId: eleventh.id });
    expect(result.sellerLimit).toBe('count');
    expect(eleventh.state).toBe('closed');
  });

  it('leaves sellers with 3 sales and founding sellers alone', async () => {
    const { world, seller, client } = setUp();
    seller.metadata.successfulSales = 3;
    const pricey = world.addListing({ authorId: seller.id, price: 250000, silent: true });
    await runListingChecks({ client, listingId: pricey.id });
    expect(pricey.state).toBe('published');

    const founder = world.addUser({ displayName: 'Fay' });
    expect(await setFoundingSeller({ client, userId: founder.id, on: true })).toMatchObject({
      ok: true,
    });
    expect(founder.metadata.foundingSeller).toBe(true);
    const grail = world.addListing({ authorId: founder.id, price: 900000, silent: true });
    await runListingChecks({ client, listingId: grail.id });
    expect(grail.state).toBe('published');
  });

  it('opens a listing it closed once the seller becomes a founding seller', async () => {
    const { world, seller, client } = setUp();
    const listing = world.addListing({ authorId: seller.id, price: 75000, silent: true });
    await runListingChecks({ client, listingId: listing.id });
    expect(listing.state).toBe('closed');
    await setFoundingSeller({ client, userId: seller.id, on: true });
    await runListingChecks({ client, listingId: listing.id });
    expect(listing.state).toBe('published');
  });

  it('does nothing while its switch is off', async () => {
    process.env.FEATURE_SELLER_LIMITS_ENABLED = 'false';
    const { world, seller, client } = setUp();
    const listing = world.addListing({ authorId: seller.id, price: 75000, silent: true });
    await runListingChecks({ client, listingId: listing.id });
    expect(listing.state).toBe('published');
  });
});

describe('Too-good-to-be-true check', () => {
  const lowListing = (world, seller) =>
    world.addListing({
      authorId: seller.id,
      price: 4000,
      publicData: { retailPrice: 40000 },
      silent: true,
    });

  it('holds a listing priced under 40% of retail for review, with the reason', async () => {
    const { world, seller, client } = setUp();
    const listing = lowListing(world, seller);
    const result = await runListingChecks({ client, listingId: listing.id });
    expect(result).toMatchObject({ lowPrice: true, underReview: true, closed: true });
    const review = flags.reviewOf(listing.metadata);
    expect(review.flags).toEqual([
      expect.objectContaining({
        kind: 'low-price',
        reason: 'Price far below retail.',
        price: 4000,
        retail: 40000,
      }),
    ]);
    const { items } = await reviewStore.listForReview(client, { fresh: true });
    expect(items.map(i => i.listing.id)).toEqual([listing.id]);
  });

  it('goes live with Approve, and the same price is not flagged again', async () => {
    const { world, seller, client } = setUp();
    const listing = lowListing(world, seller);
    await runListingChecks({ client, listingId: listing.id });
    expect(await reviewStore.approve({ client, listingId: listing.id })).toMatchObject({
      ok: true,
    });
    expect(listing.state).toBe('published');
    clearForTests();
    const again = await runListingChecks({ client, listingId: listing.id });
    expect(again.lowPrice).toBeUndefined();
    expect(listing.state).toBe('published');
    // A new, even lower price is a new question
    listing.price = 1000;
    expect((await runListingChecks({ client, listingId: listing.id })).lowPrice).toBe(true);
  });

  it('clears by itself when the seller corrects the typo', async () => {
    const { world, seller, client } = setUp();
    const listing = lowListing(world, seller);
    await runListingChecks({ client, listingId: listing.id });
    expect(listing.state).toBe('closed');
    listing.price = 40000;
    const fixed = await runListingChecks({ client, listingId: listing.id });
    expect(fixed).toMatchObject({ underReview: false, closed: false });
    expect(listing.state).toBe('published');
    // Nobody approved the low price, so going back to it is flagged again
    listing.price = 4000;
    const back = await runListingChecks({ client, listingId: listing.id });
    expect(back).toMatchObject({ lowPrice: true, closed: true });
  });

  it('says nothing without a retail price, at 40% or more, or with its switch off', async () => {
    const { world, seller, client } = setUp();
    const noRetail = world.addListing({ authorId: seller.id, price: 500, silent: true });
    const fair = world.addListing({
      authorId: seller.id,
      price: 16000,
      publicData: { retailPrice: 40000 },
      silent: true,
    });
    expect((await runListingChecks({ client, listingId: noRetail.id })).lowPrice).toBeUndefined();
    expect((await runListingChecks({ client, listingId: fair.id })).lowPrice).toBeUndefined();
    process.env.FEATURE_PRICE_CHECK_ENABLED = 'false';
    const low = lowListing(world, seller);
    await runListingChecks({ client, listingId: low.id });
    expect(low.state).toBe('published');
  });
});

describe('Listing review gate', () => {
  beforeEach(() => {
    process.env.FEATURE_REVIEW_GATE_ENABLED = 'true';
  });

  it('approves a clean pending listing from the events feed', async () => {
    const { world, keeper, seller, client } = setUp();
    const listing = world.addListing({ authorId: seller.id, state: 'pendingApproval' });
    const watcher = createEventWatcher({
      client,
      handlers: [createListingHandler({ client })],
      place: createPlace(keeper),
      now: () => Date.parse('2027-01-05T12:00:00.000Z'),
    });
    await watcher.pollOnce();
    expect(listing.state).toBe('published');
    // Its own approval is not checked again
    const listingWrites = () => world.writes().filter(c => c.path.startsWith('listings/')).length;
    const before = listingWrites();
    await watcher.pollOnce();
    expect(listingWrites()).toBe(before);
  });

  it('holds back a flagged listing until the owner approves it', async () => {
    const { world, seller, client } = setUp();
    const listing = world.addListing({
      authorId: seller.id,
      state: 'pendingApproval',
      price: 4000,
      publicData: { retailPrice: 40000 },
      silent: true,
    });
    const result = await runListingChecks({ client, listingId: listing.id });
    expect(result).toMatchObject({ lowPrice: true, approved: false, underReview: true });
    expect(listing.state).toBe('pendingApproval');
    await runListingChecks({ client, listingId: listing.id });
    expect(listing.state).toBe('pendingApproval');
    expect(await reviewStore.approve({ client, listingId: listing.id })).toMatchObject({
      ok: true,
      reopened: true,
    });
    expect(listing.state).toBe('published');
  });

  it('holds back a new seller’s listing over the limit, and one the owner kept closed', async () => {
    const { world, seller, client } = setUp();
    const pricey = world.addListing({
      authorId: seller.id,
      state: 'pendingApproval',
      price: 75000,
      silent: true,
    });
    await runListingChecks({ client, listingId: pricey.id });
    expect(pricey.state).toBe('pendingApproval');
    expect(pricey.metadata.capeswapSellerLimit).toMatchObject({ reason: 'price', closed: false });
    pricey.price = 45000;
    await runListingChecks({ client, listingId: pricey.id });
    expect(pricey.state).toBe('published');

    const low = world.addListing({
      authorId: seller.id,
      state: 'pendingApproval',
      price: 4000,
      publicData: { retailPrice: 40000 },
      silent: true,
    });
    await runListingChecks({ client, listingId: low.id });
    await reviewStore.keepClosed({ client, listingId: low.id, reason: 'Looks wrong' });
    await runListingChecks({ client, listingId: low.id });
    expect(low.state).toBe('pendingApproval');
  });

  it('approves nothing while its switch is off', async () => {
    process.env.FEATURE_REVIEW_GATE_ENABLED = 'false';
    const { world, seller, client } = setUp();
    const listing = world.addListing({
      authorId: seller.id,
      state: 'pendingApproval',
      silent: true,
    });
    await runListingChecks({ client, listingId: listing.id });
    expect(listing.state).toBe('pendingApproval');
  });
});

describe('Block', () => {
  it('saves the block on the blocker, a copy on the other person, and stops the order', async () => {
    const { seller, buyer, client, resource } = setUp();
    const done = await blocks.setBlock({
      client,
      user: resource(seller),
      targetId: buyer.id,
      on: true,
    });
    expect(done).toMatchObject({ ok: true, blocked: [buyer.id], names: { [buyer.id]: 'Bea' } });
    expect(await done.copied).toBe(true);
    expect(seller.privateData.capeswapBlocked).toEqual([buyer.id]);
    expect(buyer.privateData.capeswapBlockedBy).toEqual([seller.id]);
    await expect(
      blocks.assertCanBuy({ client, sellerId: seller.id, buyerId: buyer.id })
    ).rejects.toMatchObject({ status: 403, statusText: 'capeswapSafety/blocked' });
    // The other way round is not stopped: the buyer did not block the seller
    await expect(
      blocks.assertCanBuy({ client, sellerId: buyer.id, buyerId: seller.id })
    ).resolves.toBeUndefined();

    const undone = await blocks.setBlock({
      client,
      user: resource(seller),
      targetId: buyer.id,
      on: false,
    });
    expect(undone).toMatchObject({ ok: true, blocked: [], names: {} });
    await undone.copied;
    expect(buyer.privateData.capeswapBlockedBy).toEqual([]);
    await expect(
      blocks.assertCanBuy({ client, sellerId: seller.id, buyerId: buyer.id })
    ).resolves.toBeUndefined();
  });

  it('refuses blocking yourself or someone who does not exist', async () => {
    const { seller, client, resource } = setUp();
    expect(
      await blocks.setBlock({ client, user: resource(seller), targetId: seller.id, on: true })
    ).toEqual({
      ok: false,
      error: 'bad-request',
    });
    expect(
      await blocks.setBlock({
        client,
        user: resource(seller),
        targetId: '99999999-0000-4000-8000-000000000000',
        on: true,
      })
    ).toEqual({ ok: false, error: 'not-found' });
  });

  it('lets the order go on when the check itself fails', async () => {
    const { world, seller, buyer, client } = setUp();
    world.failNextWith(Object.assign(new Error('slow'), { status: 503 }));
    await expect(
      blocks.assertCanBuy({ client, sellerId: seller.id, buyerId: buyer.id })
    ).resolves.toBeUndefined();
    await expect(
      blocks.assertCanBuy({ client: null, sellerId: seller.id, buyerId: buyer.id })
    ).resolves.toBeUndefined();
  });
});

describe('Report', () => {
  it('saves a report about a person once, without saying who reported', async () => {
    const { keeper, seller, buyer, client } = setUp();
    const report = {
      client,
      keeper,
      reporterId: buyer.id,
      type: 'user',
      targetId: seller.id,
      reason: 'scam',
    };
    expect(await reports.addReport(report)).toEqual({ ok: true });
    expect(await reports.addReport(report)).toEqual({ ok: true, already: true });
    const { items } = await inbox.readInbox(keeper, { fresh: true });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      k: 'report',
      type: 'user',
      target: seller.id,
      about: seller.id,
      reason: 'scam',
    });
    expect(JSON.stringify(items)).not.toContain(buyer.id);
  });

  it('lets only the two people in an order report its chat', async () => {
    const { world, keeper, seller, buyer, client } = setUp();
    const stranger = world.addUser({ displayName: 'Zed' });
    const listing = world.addListing({ authorId: seller.id, silent: true });
    const tx = world.addTransaction({
      listingId: listing.id,
      providerId: seller.id,
      customerId: buyer.id,
    });
    const base = { client, keeper, type: 'thread', targetId: tx.id, reason: 'rude-or-abusive' };
    expect(await reports.addReport({ ...base, reporterId: stranger.id })).toEqual({
      ok: false,
      error: 'not-found',
    });
    expect(await reports.addReport({ ...base, reporterId: buyer.id })).toEqual({ ok: true });
    const { items } = await inbox.readInbox(keeper, { fresh: true });
    expect(items[0]).toMatchObject({
      type: 'thread',
      target: tx.id,
      about: seller.id,
      name: 'Sam',
    });
  });

  it('refuses a report about yourself, an unknown person or an unknown reason', async () => {
    const { keeper, seller, client } = setUp();
    const base = { client, keeper, reporterId: seller.id, type: 'user', reason: 'scam' };
    expect(await reports.addReport({ ...base, targetId: seller.id })).toEqual({
      ok: false,
      error: 'own',
    });
    expect(
      await reports.addReport({ ...base, targetId: '99999999-0000-4000-8000-000000000000' })
    ).toEqual({ ok: false, error: 'not-found' });
    expect(await reports.addReport({ ...base, targetId: OWNER, reason: 'because' })).toEqual({
      ok: false,
      error: 'bad-request',
    });
  });
});
