import { types as sdkTypes } from '../../util/sdkLoader';
import { initiatePrivileged, transitionPrivileged } from '../../util/api';
import { createFakeDispatch } from '../../util/testHelpers';

import { initiateOrder, speculateTransaction } from './CheckoutPage.duck';

// The site's own server prices every order. These tests stand in for it.
jest.mock('../../util/api', () => ({
  ...jest.requireActual('../../util/api'),
  initiatePrivileged: jest.fn(),
  transitionPrivileged: jest.fn(),
}));

const { UUID } = sdkTypes;
const REQUEST_PAYMENT = 'transition/request-payment';
const REQUEST_PAYMENT_AFTER_INQUIRY = 'transition/request-payment-after-inquiry';
const processAlias = 'default-purchase/release-1';

const orderParams = extra => ({
  listingId: new UUID('listing1'),
  deliveryMethod: 'shipping',
  quantity: 1,
  protectedData: { unitType: 'item' },
  ...extra,
});
const serverAnswer = () => ({
  data: {
    data: { id: new UUID('tx1'), type: 'transaction', attributes: { lineItems: [] } },
    included: [],
  },
});
const run = thunk => createFakeDispatch(() => ({}), {})(thunk);

describe('CheckoutPage.duck, CapeSwap Rewards (new 12, 12)', () => {
  beforeEach(() => {
    initiatePrivileged.mockReset();
    transitionPrivileged.mockReset();
    initiatePrivileged.mockResolvedValue(serverAnswer());
    transitionPrivileged.mockResolvedValue(serverAnswer());
  });

  it('asks the site server to use the rewards, never the Marketplace API', async () => {
    await run(
      speculateTransaction(
        orderParams({ useRewards: true }),
        processAlias,
        null,
        REQUEST_PAYMENT,
        true
      )
    );
    const { orderData, bodyParams } = initiatePrivileged.mock.calls[0][0];
    expect(orderData).toEqual({ deliveryMethod: 'shipping', useRewards: true });
    expect(bodyParams.params).not.toHaveProperty('useRewards');
  });

  it('places the order with the same ask (the server works out the amount)', async () => {
    const expectedPayinTotal = { amount: 11000, currency: 'USD' };
    await run(
      initiateOrder(
        orderParams({ useRewards: true, expectedPayinTotal }),
        processAlias,
        null,
        REQUEST_PAYMENT,
        true
      )
    );
    const { orderData, bodyParams } = initiatePrivileged.mock.calls[0][0];
    expect(orderData).toEqual({ deliveryMethod: 'shipping', expectedPayinTotal, useRewards: true });
    expect(bodyParams.params).not.toHaveProperty('useRewards');
  });

  it('paying after a question to the seller asks the same way', async () => {
    await run(
      initiateOrder(
        orderParams({ useRewards: true }),
        processAlias,
        new UUID('tx0'),
        REQUEST_PAYMENT_AFTER_INQUIRY,
        true
      )
    );
    const { orderData, bodyParams } = transitionPrivileged.mock.calls[0][0];
    expect(orderData).toMatchObject({ useRewards: true });
    expect(bodyParams.params).not.toHaveProperty('useRewards');
  });

  it('off (not asked): the request is exactly as before', async () => {
    await run(speculateTransaction(orderParams({}), processAlias, null, REQUEST_PAYMENT, true));
    await run(
      speculateTransaction(
        orderParams({ useRewards: false }),
        processAlias,
        null,
        REQUEST_PAYMENT,
        true
      )
    );
    const [before, notAsked] = initiatePrivileged.mock.calls.map(c => c[0]);
    expect(notAsked).toEqual(before);
    expect(before.orderData).toEqual({ deliveryMethod: 'shipping' });
  });
});
