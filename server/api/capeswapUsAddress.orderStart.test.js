/**
 * CapeSwap US address: the order endpoints refuse a US shipping address with no state or no
 * 5-digit ZIP code before anything is sent to Sharetribe. These tests run the real endpoints
 * (/api/initiate-privileged for the item page's and the cart's checkout, and
 * /api/transition-privileged for paying after an inquiry or for an accepted offer) with a
 * stand-in for Sharetribe.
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

const { Money } = types;
const LISTING_ID = 'listing-1';
const TX_ID = 'tx-1';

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

const HOME = {
  line1: '215 Clayton St',
  city: 'San Francisco',
  state: 'CA',
  postalCode: '94117',
  country: 'US',
};
const shippingTo = address => ({
  deliveryMethod: 'shipping',
  shippingDetails: { name: 'Bea Buyer', phoneNumber: null, address },
});

let sdk;
let trustedSdk;

const setUp = () => {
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
  sdkUtil.createCookieTokenStore.mockReturnValue({});
  sdkUtil.serialize.mockImplementation(data => data);
  sdkUtil.getSdk.mockReturnValue(sdk);
  sdkUtil.getTrustedSdk.mockResolvedValue(trustedSdk);
  sdkUtil.fetchCommission.mockResolvedValue(commissionAsset);
};

const run = (endpoint, body) =>
  new Promise(resolve => {
    const res = {};
    res.status = jest.fn(() => res);
    res.set = jest.fn(() => res);
    res.json = jest.fn(() => res);
    res.send = jest.fn(() => res);
    res.end = jest.fn(() => resolve({ error: null }));
    sdkUtil.handleError.mockImplementation((r, error) => resolve({ error }));
    endpoint({ body, cookies: {}, headers: {} }, res);
  });

const checkoutBody = (isSpeculative, protectedData) => ({
  isSpeculative,
  orderData: { deliveryMethod: 'shipping' },
  bodyParams: {
    processAlias: 'default-purchase/release-1',
    transition: 'transition/request-payment',
    params: { listingId: LISTING_ID, stockReservationQuantity: 1, protectedData },
  },
  queryParams: { expand: true },
});

const afterInquiryBody = (isSpeculative, protectedData) => ({
  isSpeculative,
  orderData: { deliveryMethod: 'shipping' },
  bodyParams: {
    id: TX_ID,
    transition: 'transition/request-payment-after-inquiry',
    params: { listingId: LISTING_ID, stockReservationQuantity: 1, protectedData },
  },
  queryParams: { expand: true },
});

const launchModeBefore = process.env.LAUNCH_MODE;
beforeEach(() => {
  jest.clearAllMocks();
  // Buying open, so the launch switch lets the order through to this check
  process.env.LAUNCH_MODE = 'open';
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  if (launchModeBefore === undefined) {
    delete process.env.LAUNCH_MODE;
  } else {
    process.env.LAUNCH_MODE = launchModeBefore;
  }
  console.log.mockRestore(); // eslint-disable-line no-console
});

const expectAddressRefusal = (error, problems) => {
  expect(error.status).toBe(400);
  expect(error.statusText).toBe('capeswap-us-address');
  expect(error.data).toEqual({ capeswapAddressError: problems });
};

describe('US address at checkout (/api/initiate-privileged)', () => {
  it('starts the order for a full US address, as before', async () => {
    setUp();
    const { error } = await run(initiatePrivileged, checkoutBody(false, shippingTo(HOME)));
    expect(error).toBe(null);
    expect(trustedSdk.transactions.initiate).toHaveBeenCalledTimes(1);
  });

  it('refuses a ZIP code that is not 5 digits, before asking Sharetribe anything', async () => {
    setUp();
    const { error } = await run(
      initiatePrivileged,
      checkoutBody(false, shippingTo({ ...HOME, postalCode: '9411' }))
    );
    expectAddressRefusal(error, ['zip']);
    expect(sdk.listings.show).not.toHaveBeenCalled();
    expect(sdkUtil.getTrustedSdk).not.toHaveBeenCalled();
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
  });

  it('refuses a US address with no state', async () => {
    setUp();
    const { error } = await run(
      initiatePrivileged,
      checkoutBody(false, shippingTo({ ...HOME, state: '' }))
    );
    expectAddressRefusal(error, ['state']);
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
  });

  it('still answers a price preview while the address is half typed', async () => {
    setUp();
    const { error } = await run(
      initiatePrivileged,
      checkoutBody(true, shippingTo({ ...HOME, state: '', postalCode: '94' }))
    );
    expect(error).toBe(null);
    expect(trustedSdk.transactions.initiateSpeculative).toHaveBeenCalledTimes(1);
  });

  it('lets an order that is picked up through without an address', async () => {
    setUp();
    const body = checkoutBody(false, { deliveryMethod: 'pickup' });
    const { error } = await run(initiatePrivileged, body);
    expect(error && error.statusText).not.toBe('capeswap-us-address');
  });
});

describe('US address when paying after an inquiry (/api/transition-privileged)', () => {
  it('pays for a full US address, as before', async () => {
    setUp();
    const { error } = await run(transitionPrivileged, afterInquiryBody(false, shippingTo(HOME)));
    expect(error).toBe(null);
    expect(trustedSdk.transactions.transition).toHaveBeenCalledTimes(1);
  });

  it('refuses a US address with no state and a short ZIP code', async () => {
    setUp();
    const { error } = await run(
      transitionPrivileged,
      afterInquiryBody(false, shippingTo({ ...HOME, state: undefined, postalCode: '941' }))
    );
    expectAddressRefusal(error, ['state', 'zip']);
    expect(sdk.transactions.show).not.toHaveBeenCalled();
    expect(trustedSdk.transactions.transition).not.toHaveBeenCalled();
  });
});
