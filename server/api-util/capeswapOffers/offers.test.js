/**
 * CapeSwap offers (Build 6, OFFERS): the server's checks and the steps it runs, with a
 * stand-in for Sharetribe.
 */
const { types } = require('sharetribe-flex-sdk');

jest.mock('../sdk', () => ({
  fetchCommission: jest.fn(),
}));

const sdkUtil = require('../sdk');
const offers = require('./index');

const { Money, UUID } = types;
const LISTING = '0a0b0c0d-0000-4000-8000-000000000001';
const TX = '0a0b0c0d-0000-4000-8000-0000000000aa';
const BUYER = 'buyer-1';
const SELLER = 'seller-1';
const NOW = Date.parse('2026-12-16T10:00:00.000Z');
const AT = '2026-12-16T10:00:00.000Z';
const step = name => `transition/${name}`;

const commissionAsset = {
  data: {
    data: [{ type: 'jsonAsset', attributes: { data: { providerCommission: { percentage: 10 } } } }],
  },
};

const listingOf = ({
  price = 10000,
  publicData = {},
  state = 'published',
  metadata = {},
} = {}) => ({
  id: new UUID(LISTING),
  type: 'listing',
  attributes: {
    state,
    deleted: false,
    price: new Money(price, 'USD'),
    metadata,
    publicData: {
      unitType: 'item',
      listingType: 'sell-items',
      shippingEnabled: true,
      shippingPriceInSubunitsOneItem: 500,
      ...publicData,
    },
  },
  relationships: {
    author: { data: { id: new UUID(SELLER), type: 'user' } },
    currentStock: { data: { id: new UUID('stock-1'), type: 'stock' } },
  },
});
const includedOf = stock => [
  { id: new UUID(SELLER), type: 'user', attributes: { profile: {} } },
  { id: new UUID('stock-1'), type: 'stock', attributes: { quantity: stock } },
];
const userOf = (id = BUYER, attributes = {}) => ({
  id: new UUID(id),
  type: 'currentUser',
  attributes: { emailVerified: true, banned: false, deleted: false, profile: {}, ...attributes },
});
const noteOf = (...amounts) => ({
  capeswapOffer: {
    amounts: amounts.map(([by, inCents]) => ({ by, inCents, at: AT })),
  },
});
const offerTx = ({ last, metadata = {}, lineItems = [] }) => ({
  id: new UUID(TX),
  type: 'transaction',
  attributes: { lastTransition: step(last), lastTransitionedAt: AT, metadata, lineItems },
  relationships: {
    listing: { data: { id: new UUID(LISTING), type: 'listing' } },
    customer: { data: { id: new UUID(BUYER), type: 'user' } },
    provider: { data: { id: new UUID(SELLER), type: 'user' } },
  },
});
// One of the buyer's own orders, as the order list gives it
const ownOrder = ({ listing = LISTING, last, names = [], metadata = {} }) => ({
  id: new UUID(`order-${Math.random()}`),
  type: 'transaction',
  attributes: {
    lastTransition: step(last),
    transitions: names.map(n => ({ transition: step(n) })),
    metadata,
  },
  relationships: { listing: { data: { id: new UUID(listing), type: 'listing' } } },
});

let sdk;
let trustedSdk;
let client;

const setUp = ({
  listing = listingOf(),
  stock = 1,
  tx = null,
  orders = [],
  privateData = {},
} = {}) => {
  sdk = {
    listings: {
      show: jest.fn().mockResolvedValue({ data: { data: listing, included: includedOf(stock) } }),
    },
    transactions: {
      show: jest.fn().mockResolvedValue({
        data: { data: tx, included: listing ? [listing, ...includedOf(stock)] : [] },
      }),
      query: jest.fn().mockResolvedValue({ data: { data: orders, meta: { totalPages: 1 } } }),
      transition: jest.fn().mockResolvedValue({ data: { data: { id: new UUID(TX) } } }),
    },
  };
  trustedSdk = {
    transactions: {
      initiate: jest.fn().mockResolvedValue({ data: { data: { id: new UUID(TX) } } }),
      transition: jest.fn().mockResolvedValue({ data: { data: { id: new UUID(TX) } } }),
    },
  };
  client = {
    get: jest.fn().mockResolvedValue({ data: { attributes: { privateData, metadata: {} } } }),
    post: jest.fn().mockResolvedValue({}),
  };
  sdkUtil.fetchCommission.mockResolvedValue(commissionAsset);
};

const make = (extra = {}) =>
  offers.makeOffer({
    sdk,
    getTrustedSdk: async () => trustedSdk,
    client,
    user: userOf(),
    listingId: LISTING,
    amountInCents: 8000,
    env: {},
    now: NOW,
    ...extra,
  });
const answer = (extra = {}) =>
  offers.answerOffer({
    sdk,
    getTrustedSdk: async () => trustedSdk,
    client,
    user: userOf(SELLER),
    transactionId: TX,
    env: {},
    now: NOW,
    ...extra,
  });
const problemOf = async promise => {
  try {
    await promise;
    return null;
  } catch (e) {
    return offers.isOfferError(e) ? e.problem : `not an offer error: ${e.message}`;
  }
};
const lineOf = (lineItems, code) => lineItems.find(line => line.code === code);

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('offers: a buyer makes a first offer', () => {
  it('starts an order on the offers process with the price lines at the amount', async () => {
    setUp();
    const made = await make();
    expect(made).toEqual({
      transactionId: TX,
      state: 'offer-1-pending',
      auto: null,
      autopay: null,
    });
    expect(trustedSdk.transactions.initiate).toHaveBeenCalledTimes(1);
    const body = trustedSdk.transactions.initiate.mock.calls[0][0];
    expect(body.processAlias).toBe('default-purchase/offers-1');
    expect(body.transition).toBe(step('make-offer-1'));
    expect(body.params.listingId.uuid).toBe(LISTING);
    // No stock is held until an offer is accepted
    expect(body.params.stockReservationQuantity).toBeUndefined();
    expect(body.params.metadata).toEqual({
      capeswapOffer: { amounts: [{ by: 'customer', inCents: 8000, at: AT }] },
    });
    // The item at the amount, the listing's own shipping, CapeSwap's 10% of the amount
    const { lineItems } = body.params;
    expect(lineOf(lineItems, 'line-item/item')).toMatchObject({
      unitPrice: new Money(8000, 'USD'),
      quantity: 1,
    });
    expect(lineOf(lineItems, 'line-item/shipping-fee').unitPrice).toEqual(new Money(500, 'USD'));
    expect(lineOf(lineItems, 'line-item/provider-commission')).toMatchObject({
      unitPrice: new Money(8000, 'USD'),
      percentage: -10,
    });
    expect(lineItems).toHaveLength(3);
    // No hold mark: nothing was accepted
    expect(client.post).not.toHaveBeenCalled();
  });

  it('refuses an amount that is too low, or not below the price', async () => {
    setUp();
    expect(await problemOf(make({ amountInCents: 5999 }))).toBe('too-low');
    expect(await problemOf(make({ amountInCents: 10000 }))).toBe('not-below-price');
    expect(await problemOf(make({ amountInCents: 12000 }))).toBe('not-below-price');
    expect(await problemOf(make({ amountInCents: 80.5 }))).toBe('amount');
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
    // The server setting moves the lowest offer
    expect(await problemOf(make({ amountInCents: 6500, env: { OFFERS_MIN_PERCENT: '70' } }))).toBe(
      'too-low'
    );
    expect(await problemOf(make({ amountInCents: 7000, env: { OFFERS_MIN_PERCENT: '70' } }))).toBe(
      null
    );
  });

  it('refuses the seller, an unconfirmed email and a visitor', async () => {
    setUp();
    expect(await problemOf(make({ user: userOf(SELLER) }))).toBe('own');
    expect(await problemOf(make({ user: userOf(BUYER, { emailVerified: false }) }))).toBe('email');
    expect(await problemOf(make({ user: null }))).toBe('login');
    expect(await problemOf(make({ user: userOf(BUYER, { banned: true }) }))).toBe('not-allowed');
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
  });

  it('refuses a paused buyer while the buyer rules are on', async () => {
    const DAY = 24 * 60 * 60 * 1000;
    const marked = [1, 2, 3].map(i =>
      ownOrder({
        listing: `other-${i}`,
        last: 'cancel',
        metadata: { capeswapBuyerFault: { markedAt: new Date(NOW - i * DAY).toISOString() } },
      })
    );
    setUp({ orders: marked });
    expect(await problemOf(make({ env: { NEW12_BUYER_PAUSE_ENABLED: 'true' } }))).toBe('paused');
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
    // While the buyer rules are off, the marks are not read
    expect(await problemOf(make())).toBe(null);
  });

  it('refuses a listing that is closed, not for offers, with offers off, on hold or sold out', async () => {
    setUp({ listing: listingOf({ state: 'closed' }) });
    expect(await problemOf(make())).toBe('closed');
    setUp({ listing: listingOf({ publicData: { capeswapOffersOff: true } }) });
    expect(await problemOf(make())).toBe('offers-off');
    setUp({ listing: listingOf({ publicData: { listingType: 'capeswap-collection' } }) });
    expect(await problemOf(make())).toBe('not-for-offers');
    setUp({ listing: listingOf({ publicData: { unitType: 'day' } }) });
    expect(await problemOf(make())).toBe('not-for-offers');
    setUp({ stock: 0 });
    expect(await problemOf(make())).toBe('sold-out');
    const until = new Date(NOW + 60 * 60 * 1000).toISOString();
    setUp({ stock: 0, listing: listingOf({ metadata: { capeswapOfferHold: { until } } }) });
    expect(await problemOf(make())).toBe('on-hold');
  });

  it('holds a buyer to one open offer and 3 offers on a listing, and 10 open offers', async () => {
    setUp({ orders: [ownOrder({ last: 'make-offer-1', names: ['make-offer-1'] })] });
    expect(await problemOf(make())).toBe('already-open');

    const declined = ownOrder({
      last: 'decline-offer-1',
      names: ['make-offer-1', 'decline-offer-1'],
    });
    setUp({ orders: [declined, declined] });
    expect(await problemOf(make())).toBe(null);
    setUp({ orders: [declined, declined, declined] });
    expect(await problemOf(make())).toBe('limit-listing');

    const elsewhere = Array.from({ length: 10 }, (_, i) =>
      ownOrder({ listing: `other-${i}`, last: 'make-offer-1', names: ['make-offer-1'] })
    );
    setUp({ orders: elsewhere });
    expect(await problemOf(make())).toBe('limit-open');
    setUp({ orders: elsewhere.slice(1) });
    expect(await problemOf(make())).toBe(null);
  });

  it('holds a buyer to 20 new offers in 24 hours, from their own orders', async () => {
    const HOUR = 60 * 60 * 1000;
    const startedAt = hoursAgo => ({
      ...ownOrder({
        listing: `other-${hoursAgo}`,
        last: 'decline-offer-1',
        names: ['make-offer-1', 'decline-offer-1'],
      }),
      attributes: {
        createdAt: new Date(NOW - hoursAgo * HOUR).toISOString(),
        lastTransition: step('decline-offer-1'),
        transitions: [
          { transition: step('make-offer-1') },
          { transition: step('decline-offer-1') },
        ],
        metadata: {},
      },
    });
    const today = Array.from({ length: 20 }, (_, i) => startedAt(i + 0.5));
    setUp({ orders: today });
    expect(await problemOf(make())).toBe('limit-new-day');
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
    // The sheet says so before the buyer types an amount
    const checked = await offers.checkListing({
      sdk,
      user: userOf(),
      listingId: LISTING,
      now: NOW,
    });
    expect(checked).toMatchObject({ canOffer: false, problem: 'limit-new-day' });
    // One of them started more than 24 hours ago: a new offer goes through
    setUp({ orders: [...today.slice(1), startedAt(25)] });
    expect(await problemOf(make())).toBe(null);
  });

  it('accepts at once at or above the seller’s hidden accept amount, and holds the item', async () => {
    setUp({ privateData: { capeswapOfferAuto: { acceptInCents: 8000, declineInCents: 7000 } } });
    const made = await make();
    expect(made).toEqual({
      transactionId: TX,
      state: 'offer-accepted',
      auto: 'accept',
      autopay: null,
    });
    const body = trustedSdk.transactions.initiate.mock.calls[0][0];
    expect(body.transition).toBe(step('make-offer-1-auto-accept'));
    expect(body.params.stockReservationQuantity).toBe(1);
    expect(body.params.metadata.capeswapOffer).toEqual({
      amounts: [{ by: 'customer', inCents: 8000, at: AT }],
      acceptedInCents: 8000,
      acceptedAt: AT,
    });
    // The listing's hold mark: the time only, never the amount or the buyer
    expect(client.post).toHaveBeenCalledWith('listings/update', {
      id: LISTING,
      metadata: { capeswapOfferHold: { until: '2026-12-17T10:00:00.000Z' } },
    });
  });

  it('declines at once below the seller’s hidden decline amount', async () => {
    setUp({ privateData: { capeswapOfferAuto: { acceptInCents: 9000, declineInCents: 7000 } } });
    const made = await make({ amountInCents: 6500 });
    expect(made).toEqual({
      transactionId: TX,
      state: 'offer-declined',
      auto: 'decline',
      autopay: null,
    });
    const body = trustedSdk.transactions.initiate.mock.calls[0][0];
    expect(body.transition).toBe(step('make-offer-1-auto-decline'));
    expect(body.params.stockReservationQuantity).toBeUndefined();
    expect(client.post).not.toHaveBeenCalled();
  });

  it('still sends the offer when the hidden amounts can’t be read', async () => {
    setUp();
    client.get.mockRejectedValue(Object.assign(new Error('down'), { status: 500 }));
    expect((await make()).auto).toBe(null);
    setUp();
    expect((await make({ client: null })).auto).toBe(null);
  });

  it('gives a plain answer when the unit went to someone else meanwhile', async () => {
    setUp({ privateData: { capeswapOfferAuto: { acceptInCents: 8000 } } });
    trustedSdk.transactions.initiate.mockRejectedValue({
      status: 409,
      data: { errors: [{ code: 'transaction-listing-insufficient-stock' }] },
    });
    expect(await problemOf(make())).toBe('sold-out');
  });
});

describe('offers: the next offer after a counter', () => {
  const countered = (extra = {}) =>
    offerTx({
      last: 'counter-offer-1',
      metadata: noteOf(['customer', 7000], ['provider', 9000]),
      ...extra,
    });
  const next = (extra = {}) => make({ listingId: undefined, transactionId: TX, ...extra });

  it('runs the next round’s step on the same order', async () => {
    setUp({
      tx: countered(),
      orders: [ownOrder({ last: 'counter-offer-1', names: ['make-offer-1', 'counter-offer-1'] })],
    });
    const made = await next({ amountInCents: 8000 });
    expect(made).toEqual({
      transactionId: TX,
      state: 'offer-2-pending',
      auto: null,
      autopay: null,
    });
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
    const body = trustedSdk.transactions.transition.mock.calls[0][0];
    expect(body.id.uuid).toBe(TX);
    expect(body.transition).toBe(step('make-offer-2'));
    expect(body.params.metadata.capeswapOffer.amounts.map(a => a.inCents)).toEqual([
      7000,
      9000,
      8000,
    ]);
    expect(lineOf(body.params.lineItems, 'line-item/item').unitPrice).toEqual(
      new Money(8000, 'USD')
    );
  });

  it('asks for more than the last offer and less than the counter', async () => {
    setUp({ tx: countered() });
    expect(await problemOf(next({ amountInCents: 7000 }))).toBe('not-above-own');
    expect(await problemOf(next({ amountInCents: 9000 }))).toBe('not-below-counter');
    expect(trustedSdk.transactions.transition).not.toHaveBeenCalled();
  });

  it('refuses someone else’s order, a wrong turn and a fourth round', async () => {
    setUp({ tx: countered() });
    expect(await problemOf(next({ user: userOf('someone-else') }))).toBe('not-allowed');
    setUp({ tx: offerTx({ last: 'make-offer-1', metadata: noteOf(['customer', 7000]) }) });
    expect(await problemOf(next())).toBe('moved-on');
    setUp({
      tx: offerTx({
        last: 'counter-offer-3',
        metadata: noteOf(['customer', 7000], ['provider', 9000]),
      }),
    });
    expect(await problemOf(next())).toBe('moved-on');
  });

  it('counts the third offer on a listing as the last', async () => {
    const thread = ownOrder({
      last: 'counter-offer-1',
      names: ['make-offer-1', 'counter-offer-1'],
    });
    const declined = ownOrder({
      last: 'decline-offer-1',
      names: ['make-offer-1', 'decline-offer-1'],
    });
    setUp({ tx: countered(), orders: [thread, declined] });
    expect(await problemOf(next())).toBe(null);
    setUp({ tx: countered(), orders: [thread, declined, declined] });
    expect(await problemOf(next())).toBe('limit-listing');
  });
});

describe('offers: one side answers', () => {
  const pending = () => offerTx({ last: 'make-offer-1', metadata: noteOf(['customer', 8000]) });

  it('lets the seller accept: the item is held and the accepted price is saved', async () => {
    setUp({ tx: pending() });
    const done = await answer({ action: 'accept' });
    expect(done).toEqual({ transactionId: TX, state: 'offer-accepted', autopay: null });
    const body = trustedSdk.transactions.transition.mock.calls[0][0];
    expect(body.transition).toBe(step('accept-offer-1'));
    expect(body.params).toEqual({
      stockReservationQuantity: 1,
      metadata: {
        capeswapOffer: {
          amounts: [{ by: 'customer', inCents: 8000, at: AT }],
          acceptedInCents: 8000,
          acceptedAt: AT,
        },
      },
    });
    expect(client.post).toHaveBeenCalledWith('listings/update', {
      id: LISTING,
      metadata: { capeswapOfferHold: { until: '2026-12-17T10:00:00.000Z' } },
    });
  });

  it('does not let the seller accept an offer that is no longer below the price', async () => {
    setUp({ tx: pending(), listing: listingOf({ price: 8000 }) });
    expect(await problemOf(answer({ action: 'accept' }))).toBe('price-changed');
    expect(trustedSdk.transactions.transition).not.toHaveBeenCalled();
  });

  it('does not let the seller accept when the item is held for someone else or sold', async () => {
    const until = new Date(NOW + 60 * 60 * 1000).toISOString();
    setUp({
      tx: pending(),
      stock: 0,
      listing: listingOf({ metadata: { capeswapOfferHold: { until } } }),
    });
    expect(await problemOf(answer({ action: 'accept' }))).toBe('on-hold');
    setUp({ tx: pending(), stock: 0 });
    expect(await problemOf(answer({ action: 'accept' }))).toBe('sold-out');
  });

  it('lets the seller accept after turning Allow offers off (offers already made stay)', async () => {
    setUp({ tx: pending(), listing: listingOf({ publicData: { capeswapOffersOff: true } }) });
    expect(await problemOf(answer({ action: 'accept' }))).toBe(null);
  });

  it('lets the seller counter above the offer and below the price', async () => {
    setUp({ tx: pending() });
    const done = await answer({ action: 'counter', amountInCents: 9000 });
    expect(done.state).toBe('counter-1-pending');
    const body = trustedSdk.transactions.transition.mock.calls[0][0];
    expect(body.transition).toBe(step('counter-offer-1'));
    expect(body.params.stockReservationQuantity).toBeUndefined();
    expect(body.params.metadata.capeswapOffer.amounts).toEqual([
      { by: 'customer', inCents: 8000, at: AT },
      { by: 'provider', inCents: 9000, at: AT },
    ]);
    expect(lineOf(body.params.lineItems, 'line-item/item').unitPrice).toEqual(
      new Money(9000, 'USD')
    );
    expect(client.post).not.toHaveBeenCalled();

    setUp({ tx: pending() });
    expect(await problemOf(answer({ action: 'counter', amountInCents: 8000 }))).toBe(
      'not-above-offer'
    );
    expect(await problemOf(answer({ action: 'counter', amountInCents: 10000 }))).toBe(
      'not-below-price'
    );
    expect(trustedSdk.transactions.transition).not.toHaveBeenCalled();
  });

  it('runs a decline and a withdrawal with the person’s own session, with no amount', async () => {
    setUp({ tx: pending() });
    expect((await answer({ action: 'decline' })).state).toBe('offer-declined');
    expect(sdk.transactions.transition).toHaveBeenCalledWith({
      id: expect.objectContaining({ uuid: TX }),
      transition: step('decline-offer-1'),
      params: {},
    });
    setUp({ tx: pending() });
    expect((await answer({ action: 'withdraw', user: userOf(BUYER) })).state).toBe(
      'offer-withdrawn'
    );
    expect(sdk.transactions.transition.mock.calls[0][0].transition).toBe(step('withdraw-offer-1'));
    expect(trustedSdk.transactions.transition).not.toHaveBeenCalled();
  });

  it('lets the buyer accept or decline the seller’s counter', async () => {
    const countered = () =>
      offerTx({
        last: 'counter-offer-2',
        metadata: noteOf(
          ['customer', 7000],
          ['provider', 9500],
          ['customer', 8000],
          ['provider', 9000]
        ),
      });
    setUp({ tx: countered() });
    const done = await answer({ action: 'accept', user: userOf(BUYER) });
    expect(done.state).toBe('offer-accepted');
    const body = trustedSdk.transactions.transition.mock.calls[0][0];
    expect(body.transition).toBe(step('accept-counter-2'));
    expect(body.params.metadata.capeswapOffer.acceptedInCents).toBe(9000);
    expect(body.params.stockReservationQuantity).toBe(1);

    setUp({ tx: countered() });
    await answer({ action: 'decline', user: userOf(BUYER) });
    expect(sdk.transactions.transition.mock.calls[0][0].transition).toBe(step('decline-counter-2'));
  });

  it('refuses a paused buyer’s accept of the counter while the buyer rules are on', async () => {
    const DAY = 24 * 60 * 60 * 1000;
    const marked = [1, 2, 3].map(i =>
      ownOrder({
        listing: `other-${i}`,
        last: 'cancel',
        metadata: { capeswapBuyerFault: { markedAt: new Date(NOW - i * DAY).toISOString() } },
      })
    );
    const countered = () =>
      offerTx({
        last: 'counter-offer-1',
        metadata: noteOf(['customer', 7000], ['provider', 9000]),
      });
    const on = { NEW12_BUYER_PAUSE_ENABLED: 'true' };
    setUp({ tx: countered(), orders: marked });
    expect(await problemOf(answer({ action: 'accept', user: userOf(BUYER), env: on }))).toBe(
      'paused'
    );
    expect(trustedSdk.transactions.transition).not.toHaveBeenCalled();
    // Declining is still fine, and so is everything while the buyer rules are off
    expect(await problemOf(answer({ action: 'decline', user: userOf(BUYER), env: on }))).toBe(null);
    setUp({ tx: countered(), orders: marked });
    expect(await problemOf(answer({ action: 'accept', user: userOf(BUYER) }))).toBe(null);
    // The seller accepting a paused buyer's offer is not the buyer buying: not asked
    setUp({ tx: offerTx({ last: 'make-offer-1', metadata: noteOf(['customer', 8000]) }) });
    expect(await problemOf(answer({ action: 'accept', env: on }))).toBe(null);
    expect(sdk.transactions.query).not.toHaveBeenCalled();
  });

  it('refuses the wrong side, a stranger and an offer that moved on', async () => {
    setUp({ tx: pending() });
    expect(await problemOf(answer({ action: 'accept', user: userOf(BUYER) }))).toBe('moved-on');
    expect(await problemOf(answer({ action: 'withdraw' }))).toBe('moved-on');
    expect(await problemOf(answer({ action: 'accept', user: userOf('stranger') }))).toBe(
      'not-allowed'
    );
    setUp({ tx: offerTx({ last: 'expire-offer-1', metadata: noteOf(['customer', 8000]) }) });
    expect(await problemOf(answer({ action: 'accept' }))).toBe('moved-on');
    // Paying is never an answer here: it goes through the checkout
    setUp({ tx: offerTx({ last: 'accept-offer-1', metadata: noteOf(['customer', 8000]) }) });
    expect(await problemOf(answer({ action: 'pay', user: userOf(BUYER) }))).toBe('moved-on');
    expect(trustedSdk.transactions.transition).not.toHaveBeenCalled();
    expect(sdk.transactions.transition).not.toHaveBeenCalled();
  });

  it('gives a plain answer when Sharetribe says the offer already moved on', async () => {
    setUp({ tx: pending() });
    trustedSdk.transactions.transition.mockRejectedValue({
      status: 409,
      data: { errors: [{ code: 'transaction-invalid-transition' }] },
    });
    expect(await problemOf(answer({ action: 'accept' }))).toBe('moved-on');
  });
});

describe('offers: what the offer sheet asks first', () => {
  const check = (extra = {}) =>
    offers.checkListing({ sdk, user: userOf(), listingId: LISTING, env: {}, now: NOW, ...extra });

  it('gives the numbers for the sheet', async () => {
    setUp({
      orders: [ownOrder({ last: 'decline-offer-1', names: ['make-offer-1', 'decline-offer-1'] })],
    });
    expect(await check()).toEqual({
      canOffer: true,
      problem: null,
      priceInCents: 10000,
      minPercent: 60,
      minInCents: 6000,
      shippingInCents: 500,
      picks: [
        { percent: 5, amountInCents: 9500 },
        { percent: 10, amountInCents: 9000 },
        { percent: 15, amountInCents: 8500 },
      ],
      left: 2,
      // Build 6B is off here (autopay.test.js has it on)
      autopay: null,
    });
  });

  it('says why not, without ever showing an amount someone offered', async () => {
    setUp();
    expect((await check({ user: null })).problem).toBe('login');
    expect((await check({ user: userOf(SELLER) })).problem).toBe('own');
    expect((await check({ user: userOf(BUYER, { emailVerified: false }) })).problem).toBe('email');
    setUp({ orders: [ownOrder({ last: 'make-offer-1', names: ['make-offer-1'] })] });
    const answerNow = await check();
    expect(answerNow).toMatchObject({ canOffer: false, problem: 'already-open', left: 2 });
    expect(JSON.stringify(answerNow)).not.toContain('amounts');
  });
});

describe('offers: paying an accepted offer', () => {
  const accepted = (line = 8000, note = 8000) =>
    offerTx({
      last: 'accept-offer-1',
      metadata: {
        capeswapOffer: {
          amounts: [{ by: 'customer', inCents: 8000, at: AT }],
          acceptedInCents: note,
          acceptedAt: AT,
        },
      },
      lineItems: [
        { code: 'line-item/item', unitPrice: new Money(line, 'USD'), reversal: false },
        { code: 'line-item/shipping-fee', unitPrice: new Money(500, 'USD'), reversal: false },
      ],
    });

  it('takes the accepted price from the order, as the server saved it', () => {
    expect(offers.paymentOptionsOf(accepted(), { now: NOW })).toEqual({ offerPriceInCents: 8000 });
  });

  it('refuses when the note and the order’s own item line disagree, or there is no note', () => {
    expect(() => offers.paymentOptionsOf(accepted(8000, 5000), { now: NOW })).toThrow(
      'capeswapOffers/moved-on'
    );
    expect(() => offers.paymentOptionsOf(accepted(5000, 8000), { now: NOW })).toThrow(
      'capeswapOffers/moved-on'
    );
    expect(() =>
      offers.paymentOptionsOf(offerTx({ last: 'accept-offer-1' }), { now: NOW })
    ).toThrow('capeswapOffers/moved-on');
  });

  it('starts no payment once the hold’s time is up', () => {
    const HOUR = 60 * 60 * 1000;
    expect(offers.paymentOptionsOf(accepted(), { now: NOW + 23 * HOUR })).toEqual({
      offerPriceInCents: 8000,
    });
    expect(() => offers.paymentOptionsOf(accepted(), { now: NOW + 24 * HOUR })).toThrow(
      'capeswapOffers/moved-on'
    );
  });

  it('takes a seller’s own discounts out and keeps the rest', () => {
    const deals = {
      feePercent: 8,
      salePercents: { [LISTING]: 20 },
      shopCode: { code: 'SHOP10' },
      creatorCode: { code: 'CREATOR' },
      bundle: { items: [] },
    };
    expect(offers.withoutSellerDeals(deals)).toEqual({
      feePercent: 8,
      salePercents: {},
      shopCode: null,
      creatorCode: { code: 'CREATOR' },
      bundle: null,
    });
    expect(offers.withoutSellerDeals(null)).toBe(null);
  });
});

describe('offers: Send offer to Hearts', () => {
  const send = (extra = {}) =>
    offers.sendHeartsOffer({
      sdk,
      client,
      user: userOf(SELLER),
      listingId: LISTING,
      priceInCents: 9000,
      hearts: 4,
      now: NOW,
      ...extra,
    });

  it('saves the price where only the seller and the server read it', async () => {
    setUp();
    const sent = await send();
    expect(sent).toEqual({ until: '2026-12-18T10:00:00.000Z', hearts: 4 });
    expect(client.post).toHaveBeenCalledWith('listings/update', {
      id: LISTING,
      privateData: {
        capeswapHeartsOffer: { priceInCents: 9000, sentAt: AT, until: '2026-12-18T10:00:00.000Z' },
      },
      // The listing's metadata, which anyone can read, has the times only
      metadata: { capeswapHeartsOffer: { sentAt: AT, until: '2026-12-18T10:00:00.000Z' } },
    });
  });

  it('asks for at least 5% off, only from the seller, at most once in 7 days', async () => {
    setUp();
    expect(await problemOf(send({ priceInCents: 9600 }))).toBe('too-high');
    expect(await problemOf(send({ user: userOf(BUYER) }))).toBe('not-allowed');
    expect(await problemOf(send({ hearts: 0 }))).toBe('no-hearts');
    expect(await problemOf(send({ client: null }))).toBe('setup-needed');
    client.get.mockResolvedValue({
      data: {
        attributes: {
          metadata: { capeswapHeartsOffer: { sentAt: '2026-12-12T10:00:00.000Z' } },
        },
      },
    });
    expect(await problemOf(send())).toBe('too-soon');
    expect(client.post).not.toHaveBeenCalled();
  });

  const running = {
    capeswapHeartsOffer: { sentAt: AT, until: '2026-12-18T10:00:00.000Z' },
  };
  const hearted = userOf(BUYER, { profile: { privateData: { favorites: [LISTING] } } });
  const priceFor = (extra = {}) =>
    offers.heartsPriceFor({
      sdk,
      client,
      user: hearted,
      listing: listingOf({ metadata: running }),
      now: NOW + 1000,
      ...extra,
    });

  it('gives the price only to a buyer who hearted the listing, while it runs', async () => {
    setUp({
      privateData: { capeswapHeartsOffer: { ...running.capeswapHeartsOffer, priceInCents: 9000 } },
    });
    expect(await priceFor()).toEqual({ priceInCents: 9000, until: '2026-12-18T10:00:00.000Z' });
    // Not hearted, a visitor, or no private price on the listing: nothing, and the price is
    // not even read
    client.get.mockClear();
    expect(await priceFor({ user: userOf(BUYER) })).toBe(null);
    expect(await priceFor({ user: null })).toBe(null);
    expect(await priceFor({ listing: listingOf() })).toBe(null);
    expect(await priceFor({ now: NOW + 49 * 60 * 60 * 1000 })).toBe(null);
    expect(client.get).not.toHaveBeenCalled();
  });

  it('prices an order that asks for it, and refuses one it does not run for', async () => {
    setUp({
      privateData: { capeswapHeartsOffer: { ...running.capeswapHeartsOffer, priceInCents: 9000 } },
    });
    sdk.currentUser = { show: jest.fn().mockResolvedValue({ data: { data: hearted } }) };
    const on = { OFFERS: 'true' };
    const ask = (extra = {}) =>
      offers.heartsOrderOptions({
        sdk,
        client,
        listing: listingOf({ metadata: running }),
        orderData: { capeswapHeartsPrice: true },
        env: on,
        now: NOW + 1000,
        ...extra,
      });
    expect(await ask()).toEqual({ offerPriceInCents: 9000 });
    // An order that did not ask is a normal order
    expect(await ask({ orderData: {} })).toBe(null);
    expect(await ask({ orderData: { capeswapHeartsPrice: 'true' } })).toBe(null);
    // It ended, the switch is off, or the buyer did not heart it: the order is refused, so
    // nobody pays a price they did not see
    expect(await problemOf(ask({ now: NOW + 49 * 60 * 60 * 1000 }))).toBe('hearts-ended');
    expect(await problemOf(ask({ env: {} }))).toBe('hearts-ended');
    sdk.currentUser.show.mockResolvedValue({ data: { data: userOf(BUYER) } });
    expect(await problemOf(ask())).toBe('hearts-ended');
  });
});
