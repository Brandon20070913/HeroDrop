const { createEventWatcher, createPlace } = require('./eventWatcher');
const { createKeeper } = require('../capeswapSafety/keeper');
const { createWorld } = require('../capeswapSafety/testWorld');

const OWNER = '5f1b2c3d-0000-4000-8000-000000000001';

const setUp = () => {
  let time = Date.parse('2027-01-05T12:00:00.000Z');
  const world = createWorld({ now: () => new Date(time) });
  world.addUser({ id: OWNER });
  const seller = world.addUser({ displayName: 'Sam' });
  const seen = { listings: [], messages: [] };
  const handlers = [
    {
      name: 'listings',
      eventTypes: ['listing/created', 'listing/updated'],
      handle: async events => {
        events.forEach(e => seen.listings.push(e.attributes.resourceId.uuid));
      },
    },
    {
      name: 'messages',
      eventTypes: ['message/created'],
      handle: async events => {
        events.forEach(e => seen.messages.push(e.attributes.resource.attributes.content));
      },
    },
  ];
  const start = (extra = {}) =>
    createEventWatcher({
      client: world.client,
      handlers,
      place: createPlace(createKeeper({ client: world.client, userId: OWNER })),
      now: () => time,
      ...extra,
    });
  return {
    world,
    seller,
    seen,
    handlers,
    start,
    later: ms => {
      time += ms;
    },
  };
};

describe('CapeSwap event watcher', () => {
  it('hands each kind of event to the check that wants it', async () => {
    const { world, seller, seen, start } = setUp();
    const listing = world.addListing({ authorId: seller.id });
    const tx = world.addTransaction({
      listingId: listing.id,
      providerId: seller.id,
      customerId: OWNER,
    });
    world.addMessage({ transactionId: tx.id, senderId: seller.id, content: 'Shipping tomorrow.' });
    const watcher = start();
    expect(await watcher.pollOnce()).toEqual({ events: 2, failed: 0 });
    expect(seen.listings).toEqual([listing.id]);
    expect(seen.messages).toEqual(['Shipping tomorrow.']);
    // Nothing new: nothing is handled twice
    expect(await watcher.pollOnce()).toEqual({ events: 0, failed: 0 });
    expect(seen.listings).toHaveLength(1);
  });

  it('remembers its place after a restart', async () => {
    const { world, seller, seen, start } = setUp();
    const first = world.addListing({ authorId: seller.id });
    const firstEvent = world.lastSequenceId();
    await start().pollOnce();
    expect(world.users.get(OWNER).privateData.capeswapEventPlace.sequenceId).toBe(firstEvent);

    // The server is off for two days. A listing is added meanwhile.
    const second = world.addListing({ authorId: seller.id });
    const afterRestart = start({ now: () => Date.parse('2027-01-07T12:00:00.000Z') });
    expect(await afterRestart.pollOnce()).toEqual({ events: 1, failed: 0 });
    expect(seen.listings).toEqual([first.id, second.id]);
  });

  it('looks back only ten minutes on its very first start', async () => {
    const { world, seller, seen, start, later } = setUp();
    world.addListing({ authorId: seller.id });
    later(60 * 60 * 1000);
    const fresh = world.addListing({ authorId: seller.id });
    await start().pollOnce();
    expect(seen.listings).toEqual([fresh.id]);
  });

  it('tries the same events again when a check fails, three times at most', async () => {
    const { world, seller, start, handlers } = setUp();
    const logs = [];
    let fail = true;
    const handled = [];
    handlers[0].handle = async events => {
      if (fail) {
        throw Object.assign(new Error('Sharetribe is slow'), { status: 503 });
      }
      events.forEach(e => handled.push(e.attributes.resourceId.uuid));
    };
    const listing = world.addListing({ authorId: seller.id });
    const watcher = start({ log: entry => logs.push(entry) });
    expect(await watcher.pollOnce()).toEqual({ events: 0, failed: 1 });
    expect(world.users.get(OWNER).privateData.capeswapEventPlace).toBeUndefined();
    fail = false;
    expect(await watcher.pollOnce()).toEqual({ events: 1, failed: 0 });
    expect(handled).toEqual([listing.id]);

    // A check that never works: after three looks the watcher moves on
    fail = true;
    world.addListing({ authorId: seller.id });
    const newest = world.lastSequenceId();
    await watcher.pollOnce();
    await watcher.pollOnce();
    expect(watcher.state().lastSequenceId).toBeLessThan(newest);
    await watcher.pollOnce();
    expect(watcher.state().lastSequenceId).toBe(newest);
    expect(logs.some(l => l.event === 'moved-on-after-failures')).toBe(true);
  });

  it('keeps working without a notebook, with its place in memory', async () => {
    const { world, seller, seen, handlers } = setUp();
    const watcher = createEventWatcher({
      client: world.client,
      handlers,
      now: () => Date.parse('2027-01-05T12:00:00.000Z'),
    });
    world.addListing({ authorId: seller.id });
    await watcher.pollOnce();
    world.addListing({ authorId: seller.id });
    await watcher.pollOnce();
    expect(seen.listings).toHaveLength(2);
    expect(world.writes()).toHaveLength(0);
  });

  it('never moves a saved place backwards', async () => {
    const { world } = setUp();
    const keeper = createKeeper({ client: world.client, userId: OWNER });
    const place = createPlace(keeper);
    await place.write(500);
    await place.write(120);
    expect(await place.read()).toBe(500);
  });

  it('reads on when a page is full', async () => {
    const { world, seller, seen, start } = setUp();
    for (let i = 0; i < 130; i += 1) {
      world.addListing({ authorId: seller.id });
    }
    expect(await start().pollOnce()).toEqual({ events: 130, failed: 0 });
    expect(seen.listings).toHaveLength(130);
  });
});
