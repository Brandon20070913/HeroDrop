const { createWorld } = require('../capeswapSafety/testWorld');
const { createKeeper } = require('../capeswapSafety/keeper');
const inbox = require('../capeswapSafety/inbox');
const shelfShots = require('./index');

const photo = n => ({
  id: `photo-${n}`,
  variants: {
    'square-small2x': { url: `https://sharetribe.imgix.net/market/photo-${n}?w=480&h=480` },
    'scaled-medium': { url: `https://sharetribe.imgix.net/market/photo-${n}?w=750` },
  },
});

// A finished order with the buyer's review, and the buyer's photo holder with 2 photos
const setUp = ({ reviewed = true, photos = [photo(1), photo(2)], holder = {} } = {}) => {
  const world = createWorld();
  const admin = world.addUser({ displayName: 'Owner' });
  const seller = world.addUser({ displayName: 'Sam' });
  const buyer = world.addUser({ displayName: 'Bea' });
  const listing = world.addListing({ authorId: seller.id, title: 'Iron Man statue', silent: true });
  const tx = world.addTransaction({
    customerId: buyer.id,
    providerId: seller.id,
    listingId: listing.id,
    lastTransition: reviewed ? 'transition/review-1-by-customer' : 'transition/auto-complete',
    transitions: [
      { transition: 'transition/confirm-payment' },
      { transition: 'transition/auto-complete' },
      ...(reviewed ? [{ transition: 'transition/review-1-by-customer' }] : []),
    ],
  });
  const draft = world.addListing({
    authorId: buyer.id,
    title: 'CapeSwap shelf shots',
    state: 'draft',
    price: null,
    publicData: { capeswapHolder: 'shelf-shot', transactionId: tx.id },
    images: photos,
    silent: true,
    ...holder,
  });
  const keeper = createKeeper({ client: world.client, userId: admin.id });
  const send = (overrides = {}) =>
    shelfShots.submitShots({
      client: world.client,
      keeper,
      userId: buyer.id,
      transactionId: tx.id,
      holderId: draft.id,
      ...overrides,
    });
  const waiting = async () => (await inbox.readInbox(keeper, { fresh: true })).items;
  return { world, admin, seller, buyer, listing, tx, draft, keeper, send, waiting };
};

beforeEach(() => {
  shelfShots.forgetFreshCache();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('Shelf shot reviews (22 features, 22): a buyer sends photos', () => {
  it('puts them in the admin inbox and marks the order as waiting', async () => {
    const s = setUp();
    expect(await s.send()).toEqual({ ok: true, count: 2 });
    const [entry] = await s.waiting();
    expect(entry).toMatchObject({
      k: 'shot',
      tx: s.tx.id,
      holder: s.draft.id,
      buyer: s.buyer.id,
      buyerName: 'Bea',
      seller: s.seller.id,
      sellerName: 'Sam',
      listing: s.listing.id,
      title: 'Iron Man statue',
    });
    // The inbox line holds no photo address: the photos stay with Sharetribe
    expect(JSON.stringify(entry)).not.toContain('imgix');
    expect(s.world.transactions.get(s.tx.id).metadata.capeswapShelfShots).toMatchObject({
      status: 'waiting',
      count: 2,
    });
    // Nothing is public yet
    expect(s.world.users.get(s.seller.id).metadata.capeswapShelfShots).toBeUndefined();
  });

  it('only takes them from the buyer of that order', async () => {
    const s = setUp();
    expect(await s.send({ userId: s.seller.id })).toEqual({ ok: false, error: 'not-found' });
    const stranger = s.world.addUser({});
    expect(await s.send({ userId: stranger.id })).toEqual({ ok: false, error: 'not-found' });
    expect(await s.waiting()).toEqual([]);
  });

  it('needs the buyer’s review first', async () => {
    const s = setUp({ reviewed: false });
    expect(await s.send()).toEqual({ ok: false, error: 'no-review' });
  });

  it('takes 1 or 2 photos, from the buyer’s own holder for this order', async () => {
    expect(await setUp({ photos: [] }).send()).toEqual({ ok: false, error: 'bad-photos' });
    expect(await setUp({ photos: [photo(1), photo(2), photo(3)] }).send()).toEqual({
      ok: false,
      error: 'bad-photos',
    });
    // A published listing is not a holder
    expect(await setUp({ holder: { state: 'published' } }).send()).toEqual({
      ok: false,
      error: 'bad-photos',
    });
    // Somebody else's holder
    const s = setUp();
    const other = s.world.addUser({});
    s.world.listings.get(s.draft.id).authorId = other.id;
    expect(await s.send()).toEqual({ ok: false, error: 'bad-photos' });
    // A holder made for another order
    const t = setUp();
    t.world.listings.get(t.draft.id).publicData.transactionId = 'another-order';
    expect(await t.send()).toEqual({ ok: false, error: 'bad-photos' });
  });

  it('takes them once for an order', async () => {
    const s = setUp();
    await s.send();
    expect(await s.send()).toEqual({ ok: false, error: 'already' });
    expect(await s.waiting()).toHaveLength(1);
  });
});

describe('Shelf shot reviews: the owner decides', () => {
  it('shows the waiting photos on the admin page', async () => {
    const s = setUp();
    await s.send();
    const [shown] = await shelfShots.waitingShots({
      client: s.world.client,
      entries: await s.waiting(),
    });
    expect(shown.photos).toEqual([
      {
        url: 'https://sharetribe.imgix.net/market/photo-1?w=480&h=480',
        full: 'https://sharetribe.imgix.net/market/photo-1?w=750',
      },
      {
        url: 'https://sharetribe.imgix.net/market/photo-2?w=480&h=480',
        full: 'https://sharetribe.imgix.net/market/photo-2?w=750',
      },
    ]);
  });

  it('approve: the photos go on the seller’s shop and in the home page list', async () => {
    const s = setUp();
    await s.send();
    const [entry] = await s.waiting();
    const result = await shelfShots.decideShots({
      client: s.world.client,
      keeper: s.keeper,
      entry,
      action: 'approve',
    });
    expect(result).toEqual({ ok: true, shown: 2 });
    const onShop = s.world.users.get(s.seller.id).metadata.capeswapShelfShots;
    expect(onShop).toHaveLength(2);
    expect(onShop[0]).toMatchObject({
      url: 'https://sharetribe.imgix.net/market/photo-1?w=480&h=480',
      tx: s.tx.id,
      by: 'Bea',
      title: 'Iron Man statue',
      listing: s.listing.id,
      seller: s.seller.id,
    });
    expect(await shelfShots.approvedShots(s.keeper)).toHaveLength(2);
    expect(s.world.transactions.get(s.tx.id).metadata.capeswapShelfShots.status).toBe('approved');
    expect(await s.waiting()).toEqual([]);
    // And the buyer can't send more for this order
    expect(await s.send()).toEqual({ ok: false, error: 'already' });
  });

  it('reject: nothing is shown, and the buyer may send other photos', async () => {
    const s = setUp();
    await s.send();
    const [entry] = await s.waiting();
    expect(
      await shelfShots.decideShots({
        client: s.world.client,
        keeper: s.keeper,
        entry,
        action: 'reject',
      })
    ).toEqual({ ok: true });
    expect(s.world.users.get(s.seller.id).metadata.capeswapShelfShots).toBeUndefined();
    expect(await shelfShots.approvedShots(s.keeper)).toEqual([]);
    expect(s.world.transactions.get(s.tx.id).metadata.capeswapShelfShots.status).toBe('rejected');
    expect(await s.waiting()).toEqual([]);
    expect(await s.send()).toEqual({ ok: true, count: 2 });
  });

  it('approve with the photos gone: nothing to show', async () => {
    const s = setUp();
    await s.send();
    const [entry] = await s.waiting();
    s.world.listings.delete(s.draft.id);
    expect(
      await shelfShots.decideShots({
        client: s.world.client,
        keeper: s.keeper,
        entry,
        action: 'approve',
      })
    ).toEqual({ ok: false, error: 'changed' });
    expect(await s.waiting()).toEqual([]);
  });

  it('keeps the newest 12 on a shop', async () => {
    const s = setUp();
    const old = [...Array(12).keys()].map(i => ({
      url: `https://sharetribe.imgix.net/market/old-${i}`,
      tx: `old-${i}`,
    }));
    s.world.users.get(s.seller.id).metadata.capeswapShelfShots = old;
    await s.send();
    const [entry] = await s.waiting();
    await shelfShots.decideShots({
      client: s.world.client,
      keeper: s.keeper,
      entry,
      action: 'approve',
    });
    const onShop = s.world.users.get(s.seller.id).metadata.capeswapShelfShots;
    expect(onShop).toHaveLength(12);
    expect(onShop[0].tx).toBe(s.tx.id);
    expect(onShop[11].tx).toBe('old-9');
  });

  it('take down: the photos leave the shop and the home page list', async () => {
    const s = setUp();
    await s.send();
    const [entry] = await s.waiting();
    await shelfShots.decideShots({
      client: s.world.client,
      keeper: s.keeper,
      entry,
      action: 'approve',
    });
    await shelfShots.takeDownShots({
      client: s.world.client,
      keeper: s.keeper,
      transactionId: s.tx.id,
    });
    expect(s.world.users.get(s.seller.id).metadata.capeswapShelfShots).toEqual([]);
    expect(await shelfShots.approvedShots(s.keeper)).toEqual([]);
  });
});

describe('Shelf shot reviews: the home page row', () => {
  const shot = n => ({
    url: `https://sharetribe.imgix.net/market/fresh-${n}`,
    tx: `tx-${n}`,
    by: 'Bea',
    title: `Item ${n}`,
    listing: `listing-${n}`,
    seller: 'seller',
    at: '2027-01-05T12:00:00.000Z',
  });
  const withShots = async count => {
    const world = createWorld();
    const admin = world.addUser({});
    const keeper = createKeeper({ client: world.client, userId: admin.id });
    await keeper.update(shelfShots.FRESH_KEY, () => [...Array(count).keys()].map(shot));
    return keeper;
  };

  it('stays hidden until there are 4 approved photos', async () => {
    expect(await shelfShots.freshShots({ keeper: await withShots(3) })).toEqual([]);
    shelfShots.forgetFreshCache();
    expect(await shelfShots.freshShots({ keeper: await withShots(4) })).toHaveLength(4);
  });

  it('shows 12 at most, and only what the row needs', async () => {
    const shots = await shelfShots.freshShots({ keeper: await withShots(20) });
    expect(shots).toHaveLength(12);
    expect(shots[0]).toEqual({
      url: 'https://sharetribe.imgix.net/market/fresh-0',
      by: 'Bea',
      title: 'Item 0',
      listing: 'listing-0',
      seller: 'seller',
    });
  });

  it('leaves out anything that is not a Sharetribe photo', async () => {
    const world = createWorld();
    const admin = world.addUser({});
    const keeper = createKeeper({ client: world.client, userId: admin.id });
    await keeper.update(shelfShots.FRESH_KEY, () => [
      ...[...Array(4).keys()].map(shot),
      { url: 'https://elsewhere.example/a.jpg', tx: 'x' },
    ]);
    expect(await shelfShots.freshShots({ keeper })).toHaveLength(4);
  });
});
