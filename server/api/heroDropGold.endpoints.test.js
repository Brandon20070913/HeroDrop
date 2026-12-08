/**
 * CapeSwap Gold: the three server endpoints that work out an order's price lines.
 *
 * These tests run the real endpoint code with a stand-in for Sharetribe. They check what the
 * endpoints hand to Sharetribe (the lines a buyer is charged from), for a regular buyer, for a
 * Gold member, and for a browser that claims to be Gold. A Gold member gets 3% off the item
 * price on a line of their own; nobody pays a buyer fee.
 */
const { types } = require('sharetribe-flex-sdk');
const { calculateLineTotal } = require('../api-util/lineItemHelpers');

const { Money } = types;

// The tests bring their own Gold settings, so they never depend on the real switch.
jest.mock('../../src/config/configHeroDropGold', () => ({
  goldOn: true,
  goldDiscountPercent: 3,
  memberMetadataKey: 'gold',
}));

// Sharetribe itself is replaced by a stand-in. Nothing here goes over the network.
jest.mock('../api-util/sdk', () => ({
  getSdk: jest.fn(),
  getTrustedSdk: jest.fn(),
  createCookieTokenStore: jest.fn(() => ({})),
  fetchCommission: jest.fn(),
  handleError: jest.fn(),
  serialize: jest.fn(data => data),
}));

const goldSettings = require('../../src/config/configHeroDropGold');
const sdkUtil = require('../api-util/sdk');
const transactionLineItemsEndpoint = require('./transaction-line-items');
const initiatePrivileged = require('./initiate-privileged');
const transitionPrivileged = require('./transition-privileged');

const LISTING_ID = 'listing-1';
const TX_ID = 'tx-1';

const listingFor = priceInCents => ({
  id: { uuid: LISTING_ID },
  type: 'listing',
  attributes: {
    price: new Money(priceInCents, 'USD'),
    publicData: { unitType: 'item', shippingPriceInSubunitsOneItem: 5000 },
  },
});

const userWith = profile => ({
  id: { uuid: 'user-1' },
  type: 'currentUser',
  attributes: { email: 'buyer@example.com', profile: { displayName: 'Buyer', ...profile } },
});
const goldUser = userWith({ metadata: { gold: true } });
const regularUser = userWith({ metadata: {} });
// A user who wrote "gold" into everything a user can edit about themselves
const lyingUser = userWith({
  metadata: {},
  publicData: { gold: true, isGold: true, metadata: { gold: true } },
  protectedData: { gold: true },
  privateData: { gold: true },
});

// The commission in Console: seller 10%. The old buyer fee (5%, $2 minimum) is left in on
// purpose: the server must leave it out, because the buyer fee in configMoney.js is 0.
const commissionAsset = {
  data: {
    data: [
      {
        type: 'jsonAsset',
        attributes: {
          data: {
            providerCommission: { percentage: 10 },
            customerCommission: { percentage: 5, minimum_amount: 200 },
          },
        },
      },
    ],
  },
};

let sdk;
let trustedSdk;

/**
 * Set up the stand-in for Sharetribe.
 *
 * @param {Object} options
 * @param {Object|null} options.user the signed-in user, or null for a visitor who is signed out
 * @param {number} options.priceInCents the listing's price
 * @param {number?} options.failWith make "who is signed in?" fail with this status
 */
const setUp = ({ user, priceInCents = 500000, failWith }) => {
  const listing = listingFor(priceInCents);
  const whoAmI = failWith
    ? jest.fn().mockRejectedValue({ status: failWith })
    : user
    ? jest.fn().mockResolvedValue({ data: { data: user } })
    : jest.fn().mockRejectedValue({ status: 403 });

  sdk = {
    listings: { show: jest.fn().mockResolvedValue({ data: { data: listing } }) },
    ownListings: { show: jest.fn().mockResolvedValue({ data: { data: listing } }) },
    currentUser: { show: whoAmI },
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
      query: jest.fn().mockResolvedValue({ data: { data: [], meta: { totalPages: 1 } } }),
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

  // (The project's test setup clears every stand-in before each test, so all are set here.)
  sdkUtil.createCookieTokenStore.mockReturnValue({});
  sdkUtil.serialize.mockImplementation(data => data);
  sdkUtil.getSdk.mockReturnValue(sdk);
  sdkUtil.getTrustedSdk.mockResolvedValue(trustedSdk);
  sdkUtil.fetchCommission.mockResolvedValue(commissionAsset);
};

/**
 * Run one endpoint and wait until it has answered.
 *
 * @returns {Promise<{ sent: any, error: any }>} what the endpoint sent, or the error it stopped with
 */
const run = (endpoint, body, extraReq = {}) =>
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
    endpoint({ body, cookies: {}, headers: {}, ...extraReq }, res);
  });

const feeOf = (lineItems, code) => {
  const line = (lineItems || []).find(item => item.code === code);
  return line ? calculateLineTotal(line).amount : null;
};
const buyerFee = lineItems => feeOf(lineItems, 'line-item/customer-commission');
const sellerFee = lineItems => feeOf(lineItems, 'line-item/provider-commission');
const goldSavings = lineItems => feeOf(lineItems, 'line-item/gold-member-savings');

// What the item page asks for: an estimate of the price lines
const estimate = async (extraBody = {}, extraReq = {}) => {
  const result = await run(
    transactionLineItemsEndpoint,
    {
      isOwnListing: false,
      listingId: LISTING_ID,
      orderData: { stockReservationQuantity: 1, deliveryMethod: 'shipping' },
      ...extraBody,
    },
    extraReq
  );
  return { ...result, lineItems: result.sent ? result.sent.data : null };
};

// What the checkout asks for: first a preview (isSpeculative), then the real payment request
const checkoutBody = (isSpeculative, extra = {}) => ({
  isSpeculative,
  orderData: { deliveryMethod: 'shipping', ...(extra.orderData || {}) },
  bodyParams: {
    processAlias: 'default-purchase/release-1',
    transition: 'transition/request-payment',
    ...(extra.bodyParams || {}),
    params: {
      listingId: LISTING_ID,
      stockReservationQuantity: 1,
      ...((extra.bodyParams || {}).params || {}),
    },
  },
  queryParams: { expand: true },
  ...(extra.top || {}),
});

// The lines the endpoint handed to Sharetribe: the buyer is charged from these
const linesSentToSharetribe = fn => {
  expect(fn).toHaveBeenCalledTimes(1);
  return fn.mock.calls[0][0].params.lineItems;
};

const startOrder = async (extra, extraReq) => {
  const result = await run(initiatePrivileged, checkoutBody(false, extra), extraReq);
  expect(result.error).toBe(null);
  return linesSentToSharetribe(trustedSdk.transactions.initiate);
};
const previewOrder = async (extra, extraReq) => {
  const result = await run(initiatePrivileged, checkoutBody(true, extra), extraReq);
  expect(result.error).toBe(null);
  return linesSentToSharetribe(trustedSdk.transactions.initiateSpeculative);
};
const payAfterInquiry = async (extra = {}, extraReq) => {
  const body = checkoutBody(false, {
    ...extra,
    bodyParams: {
      ...(extra.bodyParams || {}),
      id: { uuid: TX_ID },
      transition: 'transition/request-payment-after-inquiry',
    },
  });
  const result = await run(transitionPrivileged, body, extraReq);
  expect(result.error).toBe(null);
  return linesSentToSharetribe(trustedSdk.transactions.transition);
};

// Everything a browser could send to claim the Gold savings
const lies = {
  top: {
    gold: true,
    isGold: true,
    isGoldBuyer: true,
    goldMember: true,
    customerCommission: { percentage: 2 },
    currentUser: goldUser,
    metadata: { gold: true },
  },
  orderData: {
    gold: true,
    isGold: true,
    isGoldBuyer: true,
    goldMember: true,
    membership: 'gold',
    buyerFeePercent: 2,
    goldBuyerFeePercent: 2,
    customerCommission: { percentage: 2, minimum_amount: 0 },
    metadata: { gold: true },
    currentUser: goldUser,
  },
  bodyParams: {
    gold: true,
    params: {
      gold: true,
      isGoldBuyer: true,
      customerCommission: { percentage: 2 },
      protectedData: { gold: true },
      metadata: { gold: true },
      // A browser that sends its own cheap price lines
      lineItems: [
        {
          code: 'line-item/item',
          unitPrice: new Money(500000, 'USD'),
          quantity: 1,
          includeFor: ['customer', 'provider'],
        },
        {
          code: 'line-item/customer-commission',
          unitPrice: new Money(500000, 'USD'),
          percentage: 2,
          includeFor: ['customer'],
        },
      ],
    },
  },
};
const lyingRequest = {
  cookies: { gold: 'true', isGold: 'true' },
  headers: { 'x-herodrop-gold': 'true', 'x-gold': '1' },
  query: { gold: 'true' },
};

beforeEach(() => {
  jest.clearAllMocks();
  goldSettings.goldOn = true;
  goldSettings.goldDiscountPercent = 3;
});

describe('CapeSwap Gold in the order endpoints, switch on', () => {
  describe('a regular buyer', () => {
    it('pays the item and shipping, no buyer fee, at the estimate, the preview and the payment', async () => {
      setUp({ user: regularUser });
      const { lineItems } = await estimate();
      expect(buyerFee(lineItems)).toBe(null);
      expect(goldSavings(lineItems)).toBe(null);
      expect(buyerFee(await previewOrder())).toBe(null);
      const charged = await startOrder();
      expect(charged.map(item => item.code)).toEqual([
        'line-item/item',
        'line-item/shipping-fee',
        'line-item/provider-commission',
      ]);
      expect(sellerFee(charged)).toBe(-50000);
    });

    it('a $20 item: no buyer fee, a $2 seller fee', async () => {
      setUp({ user: regularUser, priceInCents: 2000 });
      const charged = await startOrder();
      expect(buyerFee(charged)).toBe(null);
      expect(sellerFee(charged)).toBe(-200);
    });
  });

  describe('a Gold buyer', () => {
    it('saves 3% ($150 on a $5,000 item) at the estimate, the preview and the payment', async () => {
      setUp({ user: goldUser });
      expect(goldSavings((await estimate()).lineItems)).toBe(-15000);
      expect(goldSavings(await previewOrder())).toBe(-15000);
      const charged = await startOrder();
      expect(goldSavings(charged)).toBe(-15000);
      expect(buyerFee(charged)).toBe(null);
    });

    it('saves 3% when paying an order that began as a question to the seller', async () => {
      setUp({ user: goldUser });
      const charged = await payAfterInquiry();
      expect(goldSavings(charged)).toBe(-15000);
      expect(sellerFee(charged)).toBe(-50000);
    });

    it('saves $1.80 on a $60 item', async () => {
      setUp({ user: goldUser, priceInCents: 6000 });
      const charged = await startOrder();
      expect(goldSavings(charged)).toBe(-180);
    });

    it('leaves the seller fee at 10% and the savings off the seller side', async () => {
      setUp({ user: goldUser });
      const charged = await startOrder();
      expect(sellerFee(charged)).toBe(-50000);
      const sellerLine = charged.find(item => item.code === 'line-item/provider-commission');
      expect(sellerLine.percentage).toBe(-10);
      expect(sellerLine.includeFor).toEqual(['provider']);
      const savingsLine = charged.find(item => item.code === 'line-item/gold-member-savings');
      expect(savingsLine.includeFor).toEqual(['customer']);
    });

    it("is asked about at Sharetribe with the visitor's own session, once per request", async () => {
      setUp({ user: goldUser });
      await startOrder();
      expect(sdk.currentUser.show).toHaveBeenCalledTimes(1);
      // The question carries nothing from the request
      expect(sdk.currentUser.show).toHaveBeenCalledWith();
    });

    it('is not treated as the buyer on a step a seller takes', async () => {
      setUp({ user: goldUser });
      const body = checkoutBody(false, {
        bodyParams: { id: { uuid: TX_ID }, transition: 'transition/some-seller-step' },
      });
      const result = await run(transitionPrivileged, body);
      expect(result.error).toBe(null);
      expect(sdk.currentUser.show).not.toHaveBeenCalled();
      expect(goldSavings(linesSentToSharetribe(trustedSdk.transactions.transition))).toBe(null);
    });
  });

  describe('a browser that lies about being Gold', () => {
    it('gets no savings at the estimate', async () => {
      setUp({ user: lyingUser });
      const { lineItems } = await estimate(
        {
          ...lies.top,
          orderData: { stockReservationQuantity: 1, deliveryMethod: 'shipping', ...lies.orderData },
        },
        lyingRequest
      );
      expect(goldSavings(lineItems)).toBe(null);
      expect(buyerFee(lineItems)).toBe(null);
    });

    it('gets no savings at the checkout preview', async () => {
      setUp({ user: lyingUser });
      expect(goldSavings(await previewOrder(lies, lyingRequest))).toBe(null);
    });

    it('gets no savings at the payment, and its own price lines are thrown away', async () => {
      setUp({ user: lyingUser });
      const charged = await startOrder(lies, lyingRequest);
      expect(sellerFee(charged)).toBe(-50000);
      // The server's own lines: item, shipping, seller fee
      expect(charged.map(item => item.code)).toEqual([
        'line-item/item',
        'line-item/shipping-fee',
        'line-item/provider-commission',
      ]);
    });

    it('gets no savings when paying an order that began as a question', async () => {
      setUp({ user: lyingUser });
      expect(goldSavings(await payAfterInquiry(lies, lyingRequest))).toBe(null);
    });

    it('gets no savings as a plain regular user who only sends the claims', async () => {
      setUp({ user: regularUser });
      expect(goldSavings(await startOrder(lies, lyingRequest))).toBe(null);
    });
  });

  describe('a visitor who is not signed in', () => {
    it('sees the plain price in the estimate', async () => {
      setUp({ user: null });
      const { lineItems, error } = await estimate();
      expect(error).toBe(null);
      expect(goldSavings(lineItems)).toBe(null);
      expect(buyerFee(lineItems)).toBe(null);
    });

    it('sees the plain price even when the request claims Gold', async () => {
      setUp({ user: null });
      const { lineItems } = await estimate(
        {
          ...lies.top,
          orderData: { stockReservationQuantity: 1, deliveryMethod: 'shipping', ...lies.orderData },
        },
        lyingRequest
      );
      expect(goldSavings(lineItems)).toBe(null);
    });
  });

  describe('when Sharetribe cannot say who the buyer is', () => {
    it('stops the payment: no order is started', async () => {
      setUp({ user: goldUser, failWith: 500 });
      const result = await run(initiatePrivileged, checkoutBody(false));
      expect(result.error).toEqual({ status: 500 });
      expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
      expect(sdkUtil.getTrustedSdk).not.toHaveBeenCalled();
    });
  });

  describe('the price the buyer was shown', () => {
    // The checkout showed the Gold total: $5,000 + $50 shipping - $150 Gold savings
    const shownToGoldMember = { amount: 500000 + 5000 - 15000, currency: 'USD' };

    it('must still be the price at payment: a changed price stops the payment', async () => {
      // ...but at payment the account is not Gold (any more)
      setUp({ user: regularUser });
      const result = await run(
        initiatePrivileged,
        checkoutBody(false, { orderData: { expectedPayinTotal: shownToGoldMember } })
      );
      expect(result.error.status).toBe(409);
      expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
    });

    it('goes through for a Gold member who was shown the Gold total', async () => {
      setUp({ user: goldUser });
      const charged = await startOrder({ orderData: { expectedPayinTotal: shownToGoldMember } });
      expect(goldSavings(charged)).toBe(-15000);
    });
  });
});

describe('CapeSwap Gold in the order endpoints, switch off', () => {
  beforeEach(() => {
    goldSettings.goldOn = false;
  });

  it('gives no savings, also to a user marked as Gold', async () => {
    setUp({ user: goldUser });
    expect(goldSavings((await estimate()).lineItems)).toBe(null);
    expect(goldSavings(await previewOrder())).toBe(null);
    const charged = await startOrder();
    expect(goldSavings(charged)).toBe(null);
    expect(buyerFee(charged)).toBe(null);
    expect(sellerFee(charged)).toBe(-50000);
    expect(goldSavings(await payAfterInquiry())).toBe(null);
  });

  it('never asks Sharetribe who is signed in', async () => {
    setUp({ user: goldUser });
    await estimate();
    await previewOrder();
    await startOrder();
    await payAfterInquiry();
    expect(sdk.currentUser.show).not.toHaveBeenCalled();
  });

  it('does not break when "who is signed in?" would fail', async () => {
    setUp({ user: goldUser, failWith: 500 });
    const charged = await startOrder();
    expect(goldSavings(charged)).toBe(null);
  });
});
