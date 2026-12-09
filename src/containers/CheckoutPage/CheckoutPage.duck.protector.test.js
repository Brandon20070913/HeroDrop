import { types as sdkTypes } from '../../util/sdkLoader';
import { initiatePrivileged } from '../../util/api';
import { createFakeDispatch } from '../../util/testHelpers';

import { speculateTransaction } from './CheckoutPage.duck';

// The site's own server prices every order. These tests stand in for it.
jest.mock('../../util/api', () => ({
  ...jest.requireActual('../../util/api'),
  initiatePrivileged: jest.fn(),
}));

const { UUID } = sdkTypes;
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

describe('CheckoutPage.duck, Add a Protector (13)', () => {
  beforeEach(() => {
    initiatePrivileged.mockReset();
    initiatePrivileged.mockResolvedValue(serverAnswer());
  });

  it('asks the site server for the protector, never the Marketplace API', async () => {
    await run(
      speculateTransaction(
        orderParams({ protector: true }),
        processAlias,
        null,
        'transition/request-payment',
        true
      )
    );
    const { orderData, bodyParams } = initiatePrivileged.mock.calls[0][0];
    expect(orderData).toEqual({ deliveryMethod: 'shipping', protector: true });
    expect(bodyParams.params).not.toHaveProperty('protector');
  });

  it('sends nothing about a protector when none was asked for', async () => {
    await run(
      speculateTransaction(
        orderParams({ protector: false }),
        processAlias,
        null,
        'transition/request-payment',
        true
      )
    );
    const { orderData, bodyParams } = initiatePrivileged.mock.calls[0][0];
    expect(orderData).toEqual({ deliveryMethod: 'shipping' });
    expect(bodyParams.params).not.toHaveProperty('protector');
  });
});
