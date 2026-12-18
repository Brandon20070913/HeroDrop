/**
 * CapeSwap offers (Build 6, OFFERS): the web addresses the pages call, and the two payment
 * endpoints (/api/initiate-privileged and /api/transition-privileged), with a stand-in for
 * Sharetribe. Every order, listing and person here is made up for the test only.
 */
const { types } = require('sharetribe-flex-sdk');

jest.mock('../api-util/sdk', () => ({
  getSdk: jest.fn(),
  getTrustedSdk: jest.fn(),
  createCookieTokenStore: jest.fn(() => ({})),
  fetchCommission: jest.fn(),
  handleError: jest.fn(),
  serialize: jest.fn(data => data),
}));

// The hourly hearts counter, with a stand-in the tests can set
jest.mock('../api-util/capeswapListingStats', () => {
  const actual = jest.requireActual('../api-util/capeswapListingStats');
  const stats = { heartsFor: jest.fn(), heartsAsOf: jest.fn(), readHearts: jest.fn() };
  return { ...actual, listingStats: () => stats };
});

const sdkUtil = require('../api-util/sdk');
const heartsCounter = require('../api-util/capeswapListingStats').listingStats();
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const offersApi = require('./capeswapOffers');
const initiatePrivileged = require('./initiate-privileged');
const transitionPrivileged = require('./transition-privileged');

const { Money, UUID } = types;
const LISTING = '00000000-0000-4000-8000-0000000000a1';
const TX = '00000000-0000-4000-8000-0000000000d1';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const SELLER = '00000000-0000-4000-8000-0000000000c1';
const AT = '2026-12-16T10:00:00.000Z';
const step = name => `transition/${name}`;

const listing = (metadata = {}) => ({
  id: new UUID(LISTING),
  type: 'listing',
  attributes: {
    state: 'published',
    price: new Money(10000, 'USD'),
    metadata,
    publicData: {
      unitType: 'item',
      listingType: 'sell-items',
      shippingEnabled: true,
      shippingPriceInSubunitsOneItem: 500,
    },
  },
  relationships: {
    author: { data: { id: new UUID(SELLER), type: 'user' } },
    currentStock: { data: { id: new UUID('stock-1'), type: 'stock' } },
  },
});
const included = [
  { id: new UUID(SELLER), type: 'user', attributes: { profile: {} } },
  { id: new UUID('stock-1'), type: 'stock', attributes: { quantity: 1 } },
];
const user = (id, extra = {}) => ({
  id: new UUID(id),
  type: 'currentUser',
  attributes: { emailVerified: true, profile: {}, ...extra },
});
// An accepted offer's hold started an hour ago, so its 24 hours are not up
const HELD_AT = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const acceptedOffer = (acceptedInCents = 8000, acceptedAt = HELD_AT) => ({
  id: new UUID(TX),
  type: 'transaction',
  attributes: {
    lastTransition: step('accept-offer-1'),
    transitions: [{ transition: step('make-offer-1') }, { transition: step('accept-offer-1') }],
    metadata: {
      capeswapOffer: {
        amounts: [{ by: 'customer', inCents: 8000, at: AT }],
        acceptedInCents,
        acceptedAt,
      },
    },
    lineItems: [{ code: 'line-item/item', unitPrice: new Money(8000, 'USD'), reversal: false }],
  },
  relationships: {
    listing: { data: { id: new UUID(LISTING), type: 'listing' } },
    customer: { data: { id: new UUID(BUYER), type: 'user' } },
    provider: { data: { id: new UUID(SELLER), type: 'user' } },
  },
});

let sdk;
let trustedSdk;
let client;

const setUp = ({ me = user(BUYER), tx = acceptedOffer(), theListing = listing() } = {}) => {
  sdk = {
    listings: {
      show: jest.fn().mockResolvedValue({ data: { data: theListing, included } }),
    },
    currentUser: {
      show: me
        ? jest.fn().mockResolvedValue({ data: { data: me } })
        : jest.fn().mockRejectedValue({ status: 401 }),
    },
    transactions: {
      show: jest
        .fn()
        .mockResolvedValue({ data: { data: tx, included: [theListing, ...included] } }),
      query: jest.fn().mockResolvedValue({ data: { data: [], meta: { totalPages: 1 } } }),
      transition: jest.fn().mockResolvedValue({ data: { data: { id: new UUID(TX) } } }),
    },
  };
  const answer = body => Promise.resolve({ status: 200, statusText: 'OK', data: { body } });
  trustedSdk = {
    transactions: {
      initiate: jest.fn().mockResolvedValue({ data: { data: { id: new UUID(TX) } } }),
      initiateSpeculative: jest.fn(answer),
      transition: jest.fn(answer),
      transitionSpeculative: jest.fn(answer),
    },
  };
  client = {
    get: jest.fn().mockResolvedValue({ data: { attributes: { privateData: {}, metadata: {} } } }),
    post: jest.fn().mockResolvedValue({}),
  };
  setIntegrationClientForTests(client);
  sdkUtil.createCookieTokenStore.mockReturnValue({});
  sdkUtil.serialize.mockImplementation(data => data);
  sdkUtil.getSdk.mockReturnValue(sdk);
  sdkUtil.getTrustedSdk.mockResolvedValue(trustedSdk);
  sdkUtil.fetchCommission.mockResolvedValue({
    data: {
      data: [
        { type: 'jsonAsset', attributes: { data: { providerCommission: { percentage: 10 } } } },
      ],
    },
  });
  offersApi.resetForTests();
};

// One of this file's own addresses: it answers with JSON
const call = (handler, { query = {}, body = {} } = {}) =>
  new Promise(resolve => {
    const res = {};
    let status = null;
    let json = null;
    res.status = jest.fn(code => {
      status = code;
      return res;
    });
    res.set = jest.fn(() => res);
    res.json = jest.fn(data => {
      json = data;
      return res;
    });
    res.end = jest.fn(() => resolve({ status, body: json }));
    handler({ query, body, cookies: {}, headers: {}, ip: '127.0.0.1' }, res);
  });

// One of the two payment endpoints: it answers through the template's own helpers
const pay = (endpoint, body) =>
  new Promise(resolve => {
    const res = {};
    let sent;
    res.status = jest.fn(() => res);
    res.set = jest.fn(() => res);
    res.json = jest.fn(() => res);
    res.send = jest.fn(data => {
      sent = data;
      return res;
    });
    res.end = jest.fn(() => resolve({ sent, error: null }));
    sdkUtil.handleError.mockImplementation((r, error) => resolve({ sent: null, error }));
    endpoint({ body, cookies: {}, headers: {} }, res);
  });

const lineOf = (lineItems, code) => lineItems.find(line => line.code === code);

beforeEach(() => {
  process.env.OFFERS = 'true';
  // No count known, as while the counter is switched off
  Object.values(heartsCounter).forEach(fn => fn.mockReset());
  setUp();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  delete process.env.OFFERS;
  setIntegrationClientForTests(undefined);
  jest.restoreAllMocks();
});

describe('offers: the addresses the pages call', () => {
  it('answers 404 everywhere while OFFERS is off, and asks Sharetribe nothing', async () => {
    for (const value of [undefined, '', 'false', 'yes', 'on', '1']) {
      if (value === undefined) {
        delete process.env.OFFERS;
      } else {
        process.env.OFFERS = value;
      }
      const answers = await Promise.all([
        call(offersApi.check, { query: { listingId: LISTING } }),
        call(offersApi.make, { body: { listingId: LISTING, amountInCents: 8000 } }),
        call(offersApi.answer, { body: { transactionId: TX, action: 'accept' } }),
        call(offersApi.hearts, { query: { listingId: LISTING } }),
        call(offersApi.sendHearts, { body: { listingId: LISTING, priceInCents: 9000 } }),
      ]);
      answers.forEach(a =>
        expect(a).toEqual({ status: 404, body: { ok: false, error: 'not-found' } })
      );
    }
    expect(sdkUtil.getSdk).not.toHaveBeenCalled();
  });

  it('refuses a request that is not shaped right', async () => {
    const bad = [
      call(offersApi.check, { query: { listingId: 'nope' } }),
      call(offersApi.make, { body: { listingId: LISTING, amountInCents: '8000' } }),
      call(offersApi.make, { body: { listingId: LISTING, amountInCents: 80.5 } }),
      call(offersApi.make, {
        body: { listingId: LISTING, transactionId: TX, amountInCents: 8000 },
      }),
      call(offersApi.make, { body: { amountInCents: 8000 } }),
      call(offersApi.make, {
        body: { listingId: LISTING, amountInCents: 8000, autopay: true, seenTotalInCents: '85' },
      }),
      call(offersApi.answer, { body: { transactionId: TX, action: 'pay' } }),
      call(offersApi.answer, { body: { transactionId: TX, action: 'counter' } }),
      call(offersApi.answer, { body: { transactionId: 'nope', action: 'accept' } }),
      call(offersApi.sendHearts, { body: { listingId: LISTING, priceInCents: 0 } }),
    ];
    (await Promise.all(bad)).forEach(a => expect(a.status).toBe(400));
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
  });

  it('asks a visitor to sign in before making or answering an offer', async () => {
    setUp({ me: null });
    expect(
      (await call(offersApi.make, { body: { listingId: LISTING, amountInCents: 8000 } })).status
    ).toBe(401);
    expect(
      (await call(offersApi.answer, { body: { transactionId: TX, action: 'accept' } })).status
    ).toBe(401);
    expect(
      (await call(offersApi.sendHearts, { body: { listingId: LISTING, priceInCents: 9000 } }))
        .status
    ).toBe(401);
    // The sheet's first question is answered, with the reason
    const check = await call(offersApi.check, { query: { listingId: LISTING } });
    expect(check.body).toMatchObject({ ok: true, canOffer: false, problem: 'login' });
  });

  it('makes an offer and says where it stands', async () => {
    const made = await call(offersApi.make, { body: { listingId: LISTING, amountInCents: 8000 } });
    expect(made).toEqual({
      status: 200,
      body: { ok: true, transactionId: TX, state: 'offer-1-pending', auto: null, autopay: null },
    });
    expect(trustedSdk.transactions.initiate.mock.calls[0][0].transition).toBe(step('make-offer-1'));
  });

  it('gives the reason in plain codes when an offer is refused', async () => {
    const low = await call(offersApi.make, { body: { listingId: LISTING, amountInCents: 100 } });
    expect(low).toEqual({
      status: 400,
      body: { ok: false, error: 'too-low', minInCents: 6000 },
    });
    setUp({ me: user(SELLER) });
    const own = await call(offersApi.make, { body: { listingId: LISTING, amountInCents: 8000 } });
    expect(own).toEqual({ status: 403, body: { ok: false, error: 'own' } });
  });

  it('answers an offer for the seller', async () => {
    setUp({
      me: user(SELLER),
      tx: {
        ...acceptedOffer(),
        attributes: { ...acceptedOffer().attributes, lastTransition: step('make-offer-1') },
      },
    });
    const done = await call(offersApi.answer, { body: { transactionId: TX, action: 'decline' } });
    expect(done).toEqual({
      status: 200,
      body: { ok: true, transactionId: TX, state: 'offer-declined', autopay: null },
    });
  });

  it('tells a buyer about a private price only when they hearted the listing', async () => {
    const running = { capeswapHeartsOffer: { sentAt: AT, until: '2999-01-01T00:00:00.000Z' } };
    client.get.mockResolvedValue({
      data: {
        attributes: {
          privateData: {
            capeswapHeartsOffer: { ...running.capeswapHeartsOffer, priceInCents: 9000 },
          },
          metadata: running,
        },
      },
    });
    setUpKeepingClient({
      me: user(BUYER, { profile: { privateData: { favorites: [LISTING] } } }),
      theListing: listing(running),
    });
    const hearted = await call(offersApi.hearts, { query: { listingId: LISTING } });
    expect(hearted.body).toEqual({
      ok: true,
      role: 'buyer',
      price: { priceInCents: 9000, until: '2999-01-01T00:00:00.000Z' },
    });
    setUpKeepingClient({ me: user(BUYER), theListing: listing(running) });
    const notHearted = await call(offersApi.hearts, { query: { listingId: LISTING } });
    expect(notHearted.body).toEqual({ ok: true, role: 'buyer', price: null });
    setUpKeepingClient({ me: null, theListing: listing(running) });
    const visitor = await call(offersApi.hearts, { query: { listingId: LISTING } });
    expect(visitor.body).toEqual({ ok: true, role: 'buyer', price: null });
  });

  it('tells the seller whether they can send one, and never to anyone else', async () => {
    setUp({ me: user(SELLER) });
    const seller = await call(offersApi.hearts, { query: { listingId: LISTING } });
    expect(seller.body).toMatchObject({
      ok: true,
      role: 'seller',
      canSend: true,
      nextAt: null,
      maxInCents: 9500,
      active: null,
    });
  });

  it('counts a new heart right away for the seller, with one fresh read at most', async () => {
    setUp({ me: user(SELLER) });
    // The hourly count says none, and it is an hour old: one fresh read
    let count = 0;
    heartsCounter.heartsFor.mockImplementation(() => ({ [LISTING]: count }));
    heartsCounter.heartsAsOf.mockReturnValue('2026-12-16T09:00:00.000Z');
    heartsCounter.readHearts.mockImplementation(async () => {
      count = 2;
    });
    const fresh = await call(offersApi.hearts, { query: { listingId: LISTING } });
    expect(fresh.body).toMatchObject({ role: 'seller', hearts: 2 });
    expect(heartsCounter.readHearts).toHaveBeenCalledTimes(1);

    // A count that is known needs no read
    const known = await call(offersApi.hearts, { query: { listingId: LISTING } });
    expect(known.body).toMatchObject({ hearts: 2 });
    expect(heartsCounter.readHearts).toHaveBeenCalledTimes(1);

    // Not read yet (a server that just started): one read
    count = null;
    heartsCounter.heartsFor.mockImplementation(() =>
      count === null ? null : { [LISTING]: count }
    );
    heartsCounter.heartsAsOf.mockReturnValue(null);
    heartsCounter.readHearts.mockImplementation(async () => {
      count = 1;
    });
    const started = await call(offersApi.hearts, { query: { listingId: LISTING } });
    expect(started.body).toMatchObject({ hearts: 1 });
    expect(heartsCounter.readHearts).toHaveBeenCalledTimes(2);

    // None, read a moment ago: no second read within the minute
    count = 0;
    heartsCounter.heartsAsOf.mockReturnValue(new Date().toISOString());
    const none = await call(offersApi.hearts, { query: { listingId: LISTING } });
    expect(none.body).toMatchObject({ hearts: 0 });
    expect(heartsCounter.readHearts).toHaveBeenCalledTimes(2);
  });
});

// The same stand-ins again, keeping the Integration API answers set just before
const setUpKeepingClient = options => {
  const kept = client.get;
  setUp(options);
  client.get = kept;
};

describe('offers: the payment endpoints', () => {
  const payBody = (isSpeculative, extra = {}) => ({
    isSpeculative,
    orderData: { deliveryMethod: 'shipping', stockReservationQuantity: 3 },
    bodyParams: {
      id: new UUID(TX),
      transition: step('request-payment-for-offer'),
      params: { listingId: LISTING, stockReservationQuantity: 3, protectedData: {} },
    },
    queryParams: { expand: true },
    ...extra,
  });

  it('charges the accepted price for one item, whatever the browser sent', async () => {
    const { error } = await pay(transitionPrivileged, payBody(false));
    expect(error).toBe(null);
    expect(trustedSdk.transactions.transition).toHaveBeenCalledTimes(1);
    const body = trustedSdk.transactions.transition.mock.calls[0][0];
    expect(body.transition).toBe(step('request-payment-for-offer'));
    const { lineItems } = body.params;
    expect(lineOf(lineItems, 'line-item/item')).toMatchObject({
      unitPrice: new Money(8000, 'USD'),
      quantity: 1,
    });
    expect(lineOf(lineItems, 'line-item/shipping-fee').unitPrice).toEqual(new Money(500, 'USD'));
    // CapeSwap keeps 10% of the accepted price
    expect(lineOf(lineItems, 'line-item/provider-commission')).toMatchObject({
      unitPrice: new Money(8000, 'USD'),
      percentage: -10,
    });
    // The unit was held when the offer was accepted: the payment step holds no stock, and it
    // does not touch the offer's note
    expect(body.params.stockReservationQuantity).toBeUndefined();
    expect(body.params.listingId).toBeUndefined();
    expect(body.params.metadata).toBeUndefined();
  });

  it('shows the same price on the checkout page before paying', async () => {
    await pay(transitionPrivileged, payBody(true));
    const body = trustedSdk.transactions.transitionSpeculative.mock.calls[0][0];
    expect(lineOf(body.params.lineItems, 'line-item/item').unitPrice).toEqual(
      new Money(8000, 'USD')
    );
  });

  it('keeps working for an accepted offer after OFFERS is switched off', async () => {
    delete process.env.OFFERS;
    const { error } = await pay(transitionPrivileged, payBody(false));
    expect(error).toBe(null);
    expect(trustedSdk.transactions.transition).toHaveBeenCalledTimes(1);
  });

  it('refuses to pay when the saved price and the order’s own item line disagree', async () => {
    setUp({ tx: acceptedOffer(100) });
    const { error } = await pay(transitionPrivileged, payBody(false));
    expect(error.statusText).toBe('capeswapOffers/moved-on');
    expect(trustedSdk.transactions.transition).not.toHaveBeenCalled();
  });

  it('starts no payment once the hold’s 24 hours are up', async () => {
    setUp({ tx: acceptedOffer(8000, new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString()) });
    const { error } = await pay(transitionPrivileged, payBody(false));
    expect(error.statusText).toBe('capeswapOffers/moved-on');
    expect(trustedSdk.transactions.transition).not.toHaveBeenCalled();
  });

  it('never runs an offer’s own steps from the payment endpoints', async () => {
    const stepsToRefuse = ['make-offer-1', 'make-offer-2-auto-accept', 'accept-offer-1'].concat(
      'counter-offer-2',
      'accept-counter-3',
      'decline-offer-1',
      'confirm-offer-payment'
    );
    for (const name of stepsToRefuse) {
      const body = payBody(false);
      body.bodyParams.transition = step(name);
      const viaTransition = await pay(transitionPrivileged, body);
      expect(viaTransition.error.statusText).toBe('capeswapOffers/not-allowed');
    }
    for (const name of ['make-offer-1', 'make-offer-1-auto-accept', 'request-payment-for-offer']) {
      const viaInitiate = await pay(initiatePrivileged, {
        isSpeculative: false,
        orderData: { deliveryMethod: 'shipping' },
        bodyParams: {
          processAlias: 'default-purchase/offers-1',
          transition: step(name),
          params: { listingId: LISTING, stockReservationQuantity: 1 },
        },
        queryParams: {},
      });
      expect(viaInitiate.error.statusText).toBe('capeswapOffers/not-allowed');
    }
    expect(trustedSdk.transactions.transition).not.toHaveBeenCalled();
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
  });
});

describe('offers: a new order at the private price for Hearts', () => {
  const running = { capeswapHeartsOffer: { sentAt: AT, until: '2999-01-01T00:00:00.000Z' } };
  const orderBody = (orderData = {}, protectedData = {}) => ({
    isSpeculative: false,
    orderData: { deliveryMethod: 'shipping', ...orderData },
    bodyParams: {
      processAlias: 'default-purchase/release-1',
      transition: step('request-payment'),
      params: { listingId: LISTING, stockReservationQuantity: 1, protectedData },
    },
    queryParams: {},
  });
  const withPrice = me => {
    setUp({ me, theListing: listing(running) });
    client.get.mockResolvedValue({
      data: {
        attributes: {
          privateData: {
            capeswapHeartsOffer: { ...running.capeswapHeartsOffer, priceInCents: 9000 },
          },
          metadata: running,
        },
      },
    });
  };
  const hearted = user(BUYER, { profile: { privateData: { favorites: [LISTING] } } });

  it('prices the order at the private price for a buyer who hearted the listing', async () => {
    withPrice(hearted);
    const { error } = await pay(initiatePrivileged, orderBody({ capeswapHeartsPrice: true }));
    expect(error).toBe(null);
    const body = trustedSdk.transactions.initiate.mock.calls[0][0];
    expect(lineOf(body.params.lineItems, 'line-item/item')).toMatchObject({
      unitPrice: new Money(9000, 'USD'),
      quantity: 1,
    });
    // The order's note, so the first payment ends the private price
    expect(body.params.protectedData.capeswapHeartsPrice).toBe(true);
  });

  it('refuses the order when the buyer did not heart the listing', async () => {
    withPrice(user(BUYER));
    const { error } = await pay(initiatePrivileged, orderBody({ capeswapHeartsPrice: true }));
    expect(error.statusText).toBe('capeswapOffers/hearts-ended');
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
  });

  it('charges the normal price when the order does not ask, and drops a note a browser sent', async () => {
    withPrice(hearted);
    await pay(initiatePrivileged, orderBody({}, { capeswapHeartsPrice: true }));
    const body = trustedSdk.transactions.initiate.mock.calls[0][0];
    expect(lineOf(body.params.lineItems, 'line-item/item').unitPrice).toEqual(
      new Money(10000, 'USD')
    );
    expect(body.params.protectedData.capeswapHeartsPrice).toBeUndefined();
  });
});
