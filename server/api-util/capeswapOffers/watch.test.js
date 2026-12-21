/**
 * CapeSwap offers (Build 6, OFFERS): what the event watcher does after an offer or an order
 * moves on, with a stand-in for Sharetribe's Integration API.
 */
const watch = require('./watch');

const LISTING = 'listing-1';
const TX = 'tx-1';
const AT = '2026-12-16T10:00:00.000Z';
const NOW = Date.parse('2026-12-16T12:00:00.000Z');
const step = name => `transition/${name}`;

const moved = (last, extra = {}) => ({
  attributes: {
    eventType: 'transaction/transitioned',
    createdAt: AT,
    resourceId: TX,
    resource: {
      id: TX,
      attributes: { lastTransition: step(last), ...extra },
      relationships: { listing: { data: { id: LISTING } } },
    },
  },
});

const tx = (id, last, extra = {}) => ({
  id,
  attributes: { lastTransition: step(last), lastTransitionedAt: AT, ...extra },
});

let client;
let orders;
let listing;
let order;
// The order's listing as Sharetribe includes it: null (published), or its attributes
let orderListing;

const setUp = () => {
  orders = [];
  listing = { attributes: { metadata: {}, privateData: {} }, stock: 1 };
  order = { attributes: { metadata: {} } };
  orderListing = null;
  client = {
    get: jest.fn(async (path, query) => {
      if (path === 'transactions/query') {
        const wanted = query.lastTransitions.split(',');
        expect(query.listingId).toBe(LISTING);
        return { data: orders.filter(o => wanted.includes(o.attributes.lastTransition)) };
      }
      if (path === 'transactions/show') {
        const included =
          `${query.include || ''}`.split(',').includes('listing') && orderListing
            ? [{ id: LISTING, type: 'listing', attributes: orderListing }]
            : [];
        return { data: order, included };
      }
      if (path === 'listings/show') {
        return {
          data: { id: LISTING, attributes: listing.attributes },
          included: [{ type: 'stock', attributes: { quantity: listing.stock } }],
        };
      }
      throw new Error(`unexpected read: ${path}`);
    }),
    post: jest.fn().mockResolvedValue({}),
  };
};
const run = (...events) => watch.createOffersHandler({ client, now: () => NOW }).handle(events);
const postsTo = path => client.post.mock.calls.filter(call => call[0] === path).map(c => c[1]);

beforeEach(() => {
  setUp();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('offers watcher', () => {
  it('is wanted only while OFFERS is on', () => {
    expect(watch.offersWatchWanted({})).toBe(false);
    expect(watch.offersWatchWanted({ OFFERS: 'yes' })).toBe(false);
    expect(watch.offersWatchWanted({ OFFERS: 'true' })).toBe(true);
  });

  it('marks the listing on hold after an offer was accepted', async () => {
    orders = [tx(TX, 'accept-offer-1')];
    expect(await run(moved('accept-offer-1'))).toEqual({});
    expect(postsTo('listings/update')).toEqual([
      { id: LISTING, metadata: { capeswapOfferHold: { until: '2026-12-17T10:00:00.000Z' } } },
    ]);
  });

  it('leaves the mark alone when it is already right', async () => {
    orders = [tx(TX, 'accept-offer-1')];
    listing.attributes.metadata = { capeswapOfferHold: { until: '2026-12-17T10:00:00.000Z' } };
    await run(moved('accept-offer-1'));
    expect(client.post).not.toHaveBeenCalled();
  });

  it('takes the mark away when the hold is over and no other hold runs', async () => {
    listing.attributes.metadata = { capeswapOfferHold: { until: '2026-12-17T10:00:00.000Z' } };
    for (const last of ['cancel-offer-hold', 'cancel-offer-payment']) {
      client.post.mockClear();
      await run(moved(last));
      expect(postsTo('listings/update')).toEqual([
        { id: LISTING, metadata: { capeswapOfferHold: null } },
      ]);
    }
  });

  it('keeps the mark of another hold that still runs on the listing', async () => {
    // Two units: one hold ran out, another buyer's still runs
    orders = [
      tx('tx-2', 'request-payment-for-offer', {
        transitions: [
          { transition: step('accept-counter-1'), createdAt: '2026-12-16T11:00:00.000Z' },
        ],
      }),
    ];
    listing.attributes.metadata = { capeswapOfferHold: { until: '2026-12-17T10:00:00.000Z' } };
    order.attributes.metadata = { capeswapOfferHoldMissed: AT };
    await run(moved('expire-offer-hold'));
    expect(postsTo('listings/update')).toEqual([
      { id: LISTING, metadata: { capeswapOfferHold: { until: '2026-12-17T11:00:00.000Z' } } },
    ]);
  });

  it('counts an unpaid hold as one failed deal for the buyer, once', async () => {
    for (const last of ['expire-offer-hold', 'expire-offer-payment']) {
      setUp();
      await run(moved(last));
      expect(postsTo('transactions/update_metadata')).toEqual([
        {
          id: TX,
          metadata: {
            capeswapBuyerFault: expect.objectContaining({ markedAt: AT }),
            capeswapOfferHoldMissed: AT,
          },
        },
      ]);
    }
    // The same event again (the watcher may run an event twice), or after an admin took the
    // mark away: nothing is written
    setUp();
    order.attributes.metadata = {
      capeswapBuyerFault: { markedAt: AT, liftedAt: '2026-12-16T11:00:00.000Z' },
      capeswapOfferHoldMissed: AT,
    };
    await run(moved('expire-offer-hold'));
    expect(postsTo('transactions/update_metadata')).toEqual([]);
  });

  it('never counts a hold the seller ended by closing or deleting the listing', async () => {
    for (const ended of [{ state: 'closed' }, { deleted: true, state: null }]) {
      setUp();
      orderListing = ended;
      await run(moved('expire-offer-hold'));
      expect(postsTo('transactions/update_metadata')).toEqual([]);
    }
    // Still published: counted
    setUp();
    orderListing = { state: 'published' };
    await run(moved('expire-offer-hold'));
    expect(postsTo('transactions/update_metadata')).toHaveLength(1);
  });

  it('never marks a hold CapeSwap ended, or one that was paid', async () => {
    await run(
      moved('cancel-offer-hold'),
      moved('cancel-offer-payment'),
      moved('confirm-offer-payment')
    );
    expect(postsTo('transactions/update_metadata')).toEqual([]);
  });

  it('ends every other open offer when the last unit was paid for', async () => {
    listing.stock = 0;
    orders = [
      tx('tx-2', 'make-offer-1'),
      tx('tx-3', 'counter-offer-2'),
      tx('tx-4', 'make-offer-3'),
      tx('tx-5', 'decline-offer-1'),
      tx(TX, 'confirm-offer-payment'),
    ];
    for (const last of ['confirm-payment', 'confirm-offer-payment']) {
      client.post.mockClear();
      expect(await run(moved(last))).toEqual({});
      expect(postsTo('transactions/transition')).toEqual([
        { id: 'tx-2', transition: step('close-offer-1'), params: {} },
        { id: 'tx-3', transition: step('close-counter-2'), params: {} },
        { id: 'tx-4', transition: step('close-offer-3'), params: {} },
      ]);
    }
  });

  it('leaves open offers alone while a unit is still for sale', async () => {
    listing.stock = 2;
    orders = [tx('tx-2', 'make-offer-1')];
    await run(moved('confirm-payment'));
    expect(postsTo('transactions/transition')).toEqual([]);
  });

  it('ends open offers when the listing is closed or deleted', async () => {
    orders = [tx('tx-2', 'make-offer-1')];
    const listingEvent = (eventType, state, before) => ({
      attributes: {
        eventType,
        createdAt: AT,
        resourceId: LISTING,
        resource: { id: LISTING, attributes: { state } },
        previousValues: before ? { attributes: { state: before } } : {},
      },
    });
    await run(listingEvent('listing/updated', 'closed', 'published'));
    expect(postsTo('transactions/transition')).toHaveLength(1);
    client.post.mockClear();
    await run(listingEvent('listing/deleted', 'published'));
    expect(postsTo('transactions/transition')).toHaveLength(1);
    // Any other change to a listing (a new price, a new photo): nothing
    client.post.mockClear();
    client.get.mockClear();
    await run(listingEvent('listing/updated', 'published'));
    await run(listingEvent('listing/updated', 'published', 'closed'));
    expect(client.get).not.toHaveBeenCalled();
    expect(client.post).not.toHaveBeenCalled();
  });

  it('ends the holds still waiting for payment when the listing is closed or deleted', async () => {
    orders = [
      tx('tx-2', 'accept-offer-1'),
      tx('tx-3', 'accept-counter-2'),
      // A payment under way is left to its own steps
      tx('tx-4', 'request-payment-for-offer'),
      tx('tx-5', 'confirm-offer-payment'),
    ];
    const listingEvent = (eventType, state, before) => ({
      attributes: {
        eventType,
        createdAt: AT,
        resourceId: LISTING,
        resource: { id: LISTING, attributes: { state } },
        previousValues: before ? { attributes: { state: before } } : {},
      },
    });
    for (const event of [
      listingEvent('listing/updated', 'closed', 'published'),
      listingEvent('listing/deleted', 'published'),
    ]) {
      client.post.mockClear();
      expect(await run(event)).toEqual({});
      expect(postsTo('transactions/transition')).toEqual([
        { id: 'tx-2', transition: step('cancel-offer-hold'), params: {} },
        { id: 'tx-3', transition: step('cancel-offer-hold'), params: {} },
      ]);
    }
    // A hold that moved on by itself (paid, or ran out) in the meantime is fine; a real
    // failure is tried again
    client.post.mockReset();
    client.post.mockRejectedValueOnce(Object.assign(new Error('conflict'), { status: 409 }));
    client.post.mockResolvedValue({});
    expect(await run(listingEvent('listing/deleted', 'published'))).toEqual({});
    client.post.mockReset();
    client.post.mockResolvedValueOnce({});
    client.post.mockRejectedValueOnce(Object.assign(new Error('down'), { status: 500 }));
    expect(await run(listingEvent('listing/deleted', 'published'))).toEqual({ failed: 1 });
  });

  it('does not mind an offer that moved on by itself, but tries again after a real failure', async () => {
    listing.stock = 0;
    orders = [tx('tx-2', 'make-offer-1'), tx('tx-3', 'make-offer-1')];
    client.post.mockRejectedValueOnce(Object.assign(new Error('conflict'), { status: 409 }));
    expect(await run(moved('confirm-payment'))).toEqual({});
    expect(postsTo('transactions/transition')).toHaveLength(2);

    client.post.mockReset();
    client.post.mockRejectedValueOnce(Object.assign(new Error('down'), { status: 500 }));
    client.post.mockResolvedValue({});
    // The watcher hands the same events over again
    expect(await run(moved('confirm-payment'))).toEqual({ failed: 1 });
  });

  it('ends the private price for Hearts after the first order paid at it', async () => {
    listing.attributes.metadata = {
      capeswapHeartsOffer: {
        sentAt: '2026-12-16T08:00:00.000Z',
        until: '2026-12-18T08:00:00.000Z',
      },
    };
    await run(moved('confirm-payment', { protectedData: { capeswapHeartsPrice: true } }));
    expect(postsTo('listings/update')).toEqual([
      {
        id: LISTING,
        privateData: { capeswapHeartsOffer: null },
        // The time it was sent stays: the next one is still at most once in 7 days
        metadata: {
          capeswapHeartsOffer: { sentAt: '2026-12-16T08:00:00.000Z', until: AT },
        },
      },
    ]);
    // An order at the normal price leaves the private price running
    client.post.mockClear();
    await run(moved('confirm-payment'));
    expect(postsTo('listings/update')).toEqual([]);
  });

  it('ignores every other order step', async () => {
    await run(moved('make-offer-1'), moved('decline-offer-1'), moved('mark-delivered'));
    expect(client.get).not.toHaveBeenCalled();
    expect(client.post).not.toHaveBeenCalled();
  });

  it('never writes a person, a listing or an amount to the log', async () => {
    listing.stock = 0;
    orders = [tx('tx-2', 'make-offer-1')];
    await run(moved('confirm-payment'), moved('expire-offer-hold'));
    const logged = console.log.mock.calls.map(call => call.join(' ')).join('\n'); // eslint-disable-line no-console
    expect(logged).toContain('open-offers-closed');
    expect(logged).not.toContain(LISTING);
    expect(logged).not.toContain(TX);
    expect(logged).not.toContain('tx-2');
  });
});
