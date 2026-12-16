/**
 * CapeSwap new 12, feature 10: a paused buyer can't start a purchase. These tests run the real
 * order-start endpoints (/api/initiate-privileged, used by the item page's and the cart's
 * checkout, and /api/transition-privileged, used to pay after an inquiry) with a stand-in for
 * Sharetribe.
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

const sdkUtil = require('../api-util/sdk');
const initiatePrivileged = require('./initiate-privileged');
const transitionPrivileged = require('./transition-privileged');
const { assertBuyerNotPaused } = require('../api-util/capeswapNew12/buyerPause');

const { Money } = types;
const LISTING_ID = 'listing-1';
const TX_ID = 'tx-1';
const DAY = 24 * 60 * 60 * 1000;
const SWITCH = 'NEW12_BUYER_PAUSE_ENABLED';

const listing = {
  id: { uuid: LISTING_ID },
  type: 'listing',
  attributes: {
    price: new Money(500000, 'USD'),
    publicData: { unitType: 'item', shippingPriceInSubunitsOneItem: 5000 },
  },
};
const commissionAsset = {
  data: {
    data: [
      {
        type: 'jsonAsset',
        attributes: { data: { providerCommission: { percentage: 10 } } },
      },
    ],
  },
};

// The buyer's own orders, as Sharetribe's Marketplace API gives them: { uuid } ids
const markedOrders = (n, newestAt = Date.now() - DAY) =>
  Array.from({ length: n }, (_, i) => ({
    id: { uuid: `order-${i}` },
    type: 'transaction',
    attributes: {
      metadata: { capeswapBuyerFault: { markedAt: new Date(newestAt - i * DAY).toISOString() } },
    },
  }));

let sdk;
let trustedSdk;

const setUp = ({ orders = [], queryFails = null } = {}) => {
  sdk = {
    listings: { show: jest.fn().mockResolvedValue({ data: { data: listing } }) },
    currentUser: {
      show: jest.fn().mockResolvedValue({ data: { data: { id: { uuid: 'buyer-1' } } } }),
    },
    transactions: {
      show: jest.fn().mockResolvedValue({
        data: {
          data: {
            id: { uuid: TX_ID },
            type: 'transaction',
            attributes: { transitions: [], metadata: undefined },
            relationships: { listing: { data: { id: { uuid: LISTING_ID }, type: 'listing' } } },
          },
          included: [listing],
        },
      }),
      query: queryFails
        ? jest.fn().mockRejectedValue(queryFails)
        : jest.fn().mockResolvedValue({ data: { data: orders, meta: { totalPages: 1 } } }),
    },
  };
  const answer = body => Promise.resolve({ status: 200, statusText: 'OK', data: { body } });
  trustedSdk = {
    transactions: {
      initiate: jest.fn(answer),
      initiateSpeculative: jest.fn(answer),
      transition: jest.fn(answer),
      transitionSpeculative: jest.fn(answer),
    },
  };
  sdkUtil.createCookieTokenStore.mockReturnValue({});
  sdkUtil.serialize.mockImplementation(data => data);
  sdkUtil.getSdk.mockReturnValue(sdk);
  sdkUtil.getTrustedSdk.mockResolvedValue(trustedSdk);
  sdkUtil.fetchCommission.mockResolvedValue(commissionAsset);
};

const run = (endpoint, body) =>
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

const checkoutBody = (isSpeculative, transition = 'transition/request-payment') => ({
  isSpeculative,
  orderData: { deliveryMethod: 'shipping' },
  bodyParams: {
    processAlias: 'default-purchase/release-1',
    transition,
    params: { listingId: LISTING_ID, stockReservationQuantity: 1 },
  },
  queryParams: { expand: true },
});

const afterInquiryBody = (
  isSpeculative,
  transition = 'transition/request-payment-after-inquiry'
) => ({
  isSpeculative,
  orderData: { deliveryMethod: 'shipping' },
  bodyParams: {
    id: TX_ID,
    transition,
    params: { listingId: LISTING_ID, stockReservationQuantity: 1 },
  },
  queryParams: { expand: true },
});

const pauseQueries = () =>
  sdk.transactions.query.mock.calls.filter(([params]) => params && params.only === 'order');

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  delete process.env[SWITCH];
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('buyer pause at checkout (/api/initiate-privileged)', () => {
  it('switch off: asks nothing and starts the order exactly as before', async () => {
    setUp({ orders: markedOrders(5) });
    const speculated = await run(initiatePrivileged, checkoutBody(true));
    const paid = await run(initiatePrivileged, checkoutBody(false));
    expect(speculated.error).toBe(null);
    expect(paid.error).toBe(null);
    expect(pauseQueries()).toHaveLength(0);
    expect(trustedSdk.transactions.initiateSpeculative).toHaveBeenCalledTimes(1);
    expect(trustedSdk.transactions.initiate).toHaveBeenCalledTimes(1);
  });

  it('switch on, not paused (2 marks): the order starts as before', async () => {
    process.env[SWITCH] = 'true';
    setUp({ orders: markedOrders(2) });
    const paid = await run(initiatePrivileged, checkoutBody(false));
    expect(paid.error).toBe(null);
    expect(pauseQueries()).toHaveLength(1);
    expect(trustedSdk.transactions.initiate).toHaveBeenCalledTimes(1);
  });

  it('3 marks: refused with the end date, both the preview and the payment', async () => {
    process.env[SWITCH] = 'true';
    const newestAt = Date.now() - DAY;
    setUp({ orders: markedOrders(3, newestAt) });
    const until = new Date(newestAt + 30 * DAY).toISOString();
    const speculated = await run(initiatePrivileged, checkoutBody(true));
    const paid = await run(initiatePrivileged, checkoutBody(false));
    [speculated, paid].forEach(({ error }) => {
      expect(error.status).toBe(403);
      expect(error.statusText).toBe(`capeswapBuyerPause/days/${until}`);
      expect(error.data).toEqual({ capeswapBuyerPause: { state: 'days', until } });
    });
    expect(trustedSdk.transactions.initiateSpeculative).not.toHaveBeenCalled();
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
  });

  it('5 marks: refused until they contact CapeSwap', async () => {
    process.env[SWITCH] = 'true';
    setUp({ orders: markedOrders(5, Date.now() - 200 * DAY) });
    const { error } = await run(initiatePrivileged, checkoutBody(false));
    expect(error.statusText).toBe('capeswapBuyerPause/until-contact');
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
  });

  it('3 marks whose 30 days are over: the order starts', async () => {
    process.env[SWITCH] = 'true';
    setUp({ orders: markedOrders(3, Date.now() - 31 * DAY) });
    const { error } = await run(initiatePrivileged, checkoutBody(false));
    expect(error).toBe(null);
    expect(trustedSdk.transactions.initiate).toHaveBeenCalledTimes(1);
  });

  it('if the check itself fails, the order goes on (checkout never goes down)', async () => {
    process.env[SWITCH] = 'true';
    setUp({ queryFails: { status: 500 } });
    const { error } = await run(initiatePrivileged, checkoutBody(false));
    expect(error).toBe(null);
    expect(trustedSdk.transactions.initiate).toHaveBeenCalledTimes(1);
  });
});

describe('buyer pause when paying after an inquiry (/api/transition-privileged)', () => {
  it('switch off: asks nothing and pays as before', async () => {
    setUp({ orders: markedOrders(5) });
    const { error } = await run(transitionPrivileged, afterInquiryBody(false));
    expect(error).toBe(null);
    expect(pauseQueries()).toHaveLength(0);
    expect(trustedSdk.transactions.transition).toHaveBeenCalledTimes(1);
  });

  it('paused: refused with the reason, preview and payment', async () => {
    process.env[SWITCH] = 'true';
    setUp({ orders: markedOrders(5) });
    const speculated = await run(transitionPrivileged, afterInquiryBody(true));
    const paid = await run(transitionPrivileged, afterInquiryBody(false));
    expect(speculated.error.statusText).toBe('capeswapBuyerPause/until-contact');
    expect(paid.error.statusText).toBe('capeswapBuyerPause/until-contact');
    expect(trustedSdk.transactions.transitionSpeculative).not.toHaveBeenCalled();
    expect(trustedSdk.transactions.transition).not.toHaveBeenCalled();
  });

  it('not paused: pays as before', async () => {
    process.env[SWITCH] = 'true';
    setUp({ orders: [] });
    const { error } = await run(transitionPrivileged, afterInquiryBody(false));
    expect(error).toBe(null);
    expect(trustedSdk.transactions.transition).toHaveBeenCalledTimes(1);
  });

  it('a step that is not a purchase is not checked', async () => {
    process.env[SWITCH] = 'true';
    setUp({ orders: markedOrders(5) });
    const { error } = await run(
      transitionPrivileged,
      afterInquiryBody(false, 'transition/customer-make-counter-offer')
    );
    expect(pauseQueries()).toHaveLength(0);
    expect(error === null || !`${error.statusText || ''}`.startsWith('capeswapBuyerPause/')).toBe(
      true
    );
  });
});

describe('the check on its own', () => {
  it('gives up after its time limit and lets the order go on', async () => {
    const never = { transactions: { query: jest.fn(() => new Promise(() => {})) } };
    await expect(
      assertBuyerNotPaused({
        sdk: never,
        transition: 'transition/request-payment',
        isOn: true,
        timeoutMs: 5,
      })
    ).resolves.toBeUndefined();
  });

  it('reads every page of a buyer with many orders', async () => {
    const page = n => ({
      data: {
        data: n === 1 ? markedOrders(2) : markedOrders(1, Date.now() - 2 * 60 * 60 * 1000),
        meta: { totalPages: 2 },
      },
    });
    const many = { transactions: { query: jest.fn(async ({ page: p }) => page(p)) } };
    await expect(
      assertBuyerNotPaused({ sdk: many, transition: 'transition/request-payment', isOn: true })
    ).rejects.toMatchObject({ status: 403 });
    expect(many.transactions.query).toHaveBeenCalledTimes(2);
  });
});
