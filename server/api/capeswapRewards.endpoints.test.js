/**
 * CapeSwap Rewards (new 12, 12) in the two endpoints that make an order and its price lines:
 * initiate-privileged (Buy now) and transition-privileged (paying after a question to the
 * seller). The real endpoint code runs with a stand-in for Sharetribe.
 *
 * - Switch off: the lines are exactly as before, whatever the browser sends, and nothing more
 *   is asked or written.
 * - Switch on: the browser only asks "useRewards"; the server reads the balance from the
 *   member's own orders and makes the line. The seller's lines never change. After a real
 *   order, the buyer's Premium and Gold are noted on it through the Integration API.
 */
const { types } = require('sharetribe-flex-sdk');
const {
  calculateTotalForCustomer,
  calculateTotalForProvider,
} = require('../api-util/lineItemHelpers');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const core = require('../../src/util/capeswapRewardsCore');

const { Money } = types;

// Sharetribe itself is replaced by a stand-in. Nothing here goes over the network.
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

const LISTING_ID = 'listing-1';
const TX_ID = 'tx-1';
const NEW_TX_ID = 'new-order-1';
const SWITCH_VARS = {
  NEW12_REWARDS_ENABLED: 'true',
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'secret',
};

const listing = {
  id: { uuid: LISTING_ID },
  type: 'listing',
  attributes: {
    price: new Money(10500, 'USD'),
    publicData: { unitType: 'item', shippingPriceInSubunitsOneItem: 800 },
  },
};
const premiumBuyer = {
  id: { uuid: 'buyer-1' },
  type: 'currentUser',
  attributes: { profile: { displayName: 'Buyer', metadata: { premium: true } } },
};
const commissionAsset = {
  data: {
    data: [
      {
        type: 'jsonAsset',
        attributes: { data: { providerCommission: { percentage: 10 }, customerCommission: {} } },
      },
    ],
  },
};
// A completed order that earned $3.00, written by the job
const earnedOrder = {
  id: { uuid: 'old-1' },
  attributes: {
    lastTransition: 'transition/auto-complete',
    transitions: [{ transition: 'transition/auto-complete' }],
    lineItems: [],
    metadata: { [core.METADATA_KEY]: { premium: true, gold: false, earnedCents: 300 } },
  },
};

let sdk;
let trustedSdk;
let integration;

const setUp = ({ orders = [earnedOrder] } = {}) => {
  sdk = {
    listings: { show: jest.fn().mockResolvedValue({ data: { data: listing } }) },
    ownListings: { show: jest.fn().mockResolvedValue({ data: { data: listing } }) },
    currentUser: { show: jest.fn().mockResolvedValue({ data: { data: premiumBuyer } }) },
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
      query: jest.fn().mockResolvedValue({ data: { data: orders, meta: { totalPages: 1 } } }),
    },
  };
  const answer = () =>
    Promise.resolve({
      status: 200,
      statusText: 'OK',
      data: { data: { id: { uuid: NEW_TX_ID }, type: 'transaction' } },
    });
  trustedSdk = {
    transactions: {
      initiate: jest.fn(answer),
      initiateSpeculative: jest.fn(answer),
      transition: jest.fn(answer),
      transitionSpeculative: jest.fn(answer),
    },
  };
  integration = { get: jest.fn(), post: jest.fn(() => Promise.resolve({})) };
  setIntegrationClientForTests(integration);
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
// The fire-and-forget work after the answer (the payment note, the lock) gets to run
const settle = () => new Promise(resolve => setTimeout(resolve, 10));

const checkoutBody = (
  isSpeculative,
  orderData = {},
  transition = 'transition/request-payment'
) => ({
  isSpeculative,
  orderData: { deliveryMethod: 'shipping', ...orderData },
  bodyParams: {
    processAlias: 'default-purchase/release-1',
    transition,
    ...(transition === 'transition/request-payment-after-inquiry' ? { id: { uuid: TX_ID } } : {}),
    params: { listingId: LISTING_ID, stockReservationQuantity: 1 },
  },
  queryParams: { expand: true },
});

const linesSent = fn => {
  expect(fn).toHaveBeenCalledTimes(1);
  return fn.mock.calls[0][0].params.lineItems;
};
const rewardsLine = lines => lines.find(l => l.code === core.LINE_ITEM_REWARDS);

const savedEnv = {};
const setSwitch = on => {
  Object.keys(SWITCH_VARS).forEach(name => {
    if (on) {
      process.env[name] = SWITCH_VARS[name];
    } else {
      delete process.env[name];
    }
  });
};

beforeAll(() => {
  Object.keys(SWITCH_VARS).forEach(name => {
    savedEnv[name] = process.env[name];
  });
});
afterAll(() => {
  Object.keys(SWITCH_VARS).forEach(name => {
    if (savedEnv[name] === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = savedEnv[name];
    }
  });
  setIntegrationClientForTests(null);
});
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('CapeSwap Rewards in the order endpoints, switch off', () => {
  beforeEach(() => setSwitch(false));

  it('the lines are exactly as before, even when the browser asks for rewards', async () => {
    setUp();
    await run(initiatePrivileged, checkoutBody(false));
    const before = linesSent(trustedSdk.transactions.initiate);
    jest.clearAllMocks();

    setUp();
    await run(initiatePrivileged, checkoutBody(false, { useRewards: true }));
    const asked = linesSent(trustedSdk.transactions.initiate);
    await settle();

    expect(asked).toEqual(before);
    expect(rewardsLine(asked)).toBeUndefined();
    // No orders read, nothing written
    expect(sdk.transactions.query).not.toHaveBeenCalled();
    expect(integration.post).not.toHaveBeenCalled();
  });

  it('nothing reaches the Marketplace API but what it had before', async () => {
    setUp();
    await run(initiatePrivileged, checkoutBody(false, { useRewards: true }));
    const sent = trustedSdk.transactions.initiate.mock.calls[0][0];
    expect(sent.params.useRewards).toBeUndefined();
    expect(JSON.stringify(sent)).not.toMatch(/useRewards|capeswapRewards/);
  });
});

describe('CapeSwap Rewards in the order endpoints, switch on', () => {
  beforeEach(() => setSwitch(true));

  it('a preview with "use my rewards": $3 off the buyer, the seller the same', async () => {
    setUp();
    await run(initiatePrivileged, checkoutBody(true));
    const plain = linesSent(trustedSdk.transactions.initiateSpeculative);
    jest.clearAllMocks();

    setUp();
    await run(initiatePrivileged, checkoutBody(true, { useRewards: true }));
    const withRewards = linesSent(trustedSdk.transactions.initiateSpeculative);
    await settle();

    expect(rewardsLine(withRewards).unitPrice).toEqual(new Money(300, 'USD'));
    expect(calculateTotalForProvider(withRewards)).toEqual(calculateTotalForProvider(plain));
    expect(calculateTotalForCustomer(withRewards).amount).toBe(
      calculateTotalForCustomer(plain).amount - 300
    );
    // A preview writes nothing
    expect(integration.post).not.toHaveBeenCalled();
  });

  it('without "use my rewards": no line, and the balance is not read', async () => {
    setUp();
    await run(initiatePrivileged, checkoutBody(true));
    expect(rewardsLine(linesSent(trustedSdk.transactions.initiateSpeculative))).toBeUndefined();
    expect(sdk.transactions.query).not.toHaveBeenCalled();
  });

  it('a real order notes Premium and Gold on it, through the Integration API', async () => {
    setUp();
    await run(initiatePrivileged, checkoutBody(false, { useRewards: true }));
    await settle();
    expect(rewardsLine(linesSent(trustedSdk.transactions.initiate))).toBeDefined();
    expect(integration.post).toHaveBeenCalledWith('transactions/update_metadata', {
      id: NEW_TX_ID,
      metadata: {
        capeswapRewards: expect.objectContaining({ premium: true, gold: false }),
      },
    });
  });

  it("a second order right after the first can't spend the same balance", async () => {
    setUp();
    await run(initiatePrivileged, checkoutBody(false, { useRewards: true }));
    await settle();
    const first = linesSent(trustedSdk.transactions.initiate);
    // Sharetribe now has the first order, with its rewards line
    const placed = {
      id: { uuid: NEW_TX_ID },
      attributes: {
        lastTransition: 'transition/request-payment',
        transitions: [{ transition: 'transition/request-payment' }],
        lineItems: [{ ...rewardsLine(first), lineTotal: new Money(-300, 'USD'), reversal: false }],
        metadata: {},
      },
    };
    jest.clearAllMocks();
    setUp({ orders: [earnedOrder, placed] });
    await run(initiatePrivileged, checkoutBody(false, { useRewards: true }));
    expect(rewardsLine(linesSent(trustedSdk.transactions.initiate))).toBeUndefined();
  });

  it('paying after a question to the seller uses the rewards too', async () => {
    setUp();
    await run(
      transitionPrivileged,
      checkoutBody(false, { useRewards: true }, 'transition/request-payment-after-inquiry')
    );
    await settle();
    const lines = linesSent(trustedSdk.transactions.transition);
    expect(rewardsLine(lines).unitPrice).toEqual(new Money(300, 'USD'));
    expect(integration.post).toHaveBeenCalledWith(
      'transactions/update_metadata',
      expect.objectContaining({ id: NEW_TX_ID })
    );
  });

  it('a total that changed since the page showed it stops the payment (409)', async () => {
    setUp();
    const body = checkoutBody(false, {
      useRewards: true,
      // The page showed the price without rewards
      expectedPayinTotal: { amount: 11300, currency: 'USD' },
    });
    const result = await run(initiatePrivileged, body);
    expect(result.error).toMatchObject({ status: 409 });
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
  });
});
