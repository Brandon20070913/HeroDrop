import { types as sdkTypes } from '../../util/sdkLoader';
import { initiatePrivileged, transitionPrivileged } from '../../util/api';
import { promoErrorReason } from '../../util/heroDropPromo';
import { createFakeDispatch } from '../../util/testHelpers';

import checkoutPageReducer, { initiateOrder, speculateTransaction } from './CheckoutPage.duck';

// The site's own server prices every order. These tests stand in for it.
jest.mock('../../util/api', () => ({
  ...jest.requireActual('../../util/api'),
  initiatePrivileged: jest.fn(),
  transitionPrivileged: jest.fn(),
}));

const { UUID, Money } = sdkTypes;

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
// What the server answers when it refuses a code
const refusal = reason =>
  Object.assign(new Error(), {
    name: 'LocalAPIError',
    message: 'Local API request failed',
    status: 400,
    statusText: `heroDropPromo/${reason}`,
    data: { heroDropPromoError: reason },
  });

const run = thunk => {
  const dispatch = createFakeDispatch(() => ({}), {});
  return { dispatch, done: dispatch(thunk) };
};
const sentTo = apiCall => apiCall.mock.calls[0][0];

describe('CheckoutPage.duck with the grand opening code', () => {
  describe('asking for a price (speculateTransaction)', () => {
    it('hands the code to the site server, apart from what goes to the Marketplace API', async () => {
      initiatePrivileged.mockResolvedValue(serverAnswer());
      const params = orderParams({ promoCode: 'GRANDOPENING' });

      await run(speculateTransaction(params, processAlias, null, REQUEST_PAYMENT, true)).done;

      const { isSpeculative, orderData, bodyParams } = sentTo(initiatePrivileged);
      expect(isSpeculative).toBe(true);
      expect(orderData).toEqual({ deliveryMethod: 'shipping', promoCode: 'GRANDOPENING' });
      // The Marketplace API would refuse a parameter it does not know
      expect(bodyParams.params).not.toHaveProperty('promoCode');
      expect(bodyParams.params.stockReservationQuantity).toEqual(1);
    });

    it('sends exactly what it always sent when there is no code', async () => {
      initiatePrivileged.mockResolvedValue(serverAnswer());

      await run(speculateTransaction(orderParams(), processAlias, null, REQUEST_PAYMENT, true))
        .done;

      const { orderData, bodyParams } = sentTo(initiatePrivileged);
      expect(orderData).toEqual({ deliveryMethod: 'shipping' });
      expect(bodyParams).toEqual({
        processAlias,
        transition: REQUEST_PAYMENT,
        params: {
          listingId: new UUID('listing1'),
          stockReservationQuantity: 1,
          protectedData: { unitType: 'item' },
          cardToken: 'CheckoutPage_speculative_card_token',
        },
      });
    });

    it('keeps the reason when the server refuses the code, so the page can show it', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      initiatePrivileged.mockRejectedValue(refusal('used'));
      const params = orderParams({ promoCode: 'GRANDOPENING' });

      const action = await run(
        speculateTransaction(params, processAlias, null, REQUEST_PAYMENT, true)
      ).done;

      expect(action.type).toEqual('CheckoutPage/speculateTransaction/rejected');
      expect(promoErrorReason(action.payload)).toEqual('used');
      const state = checkoutPageReducer(undefined, action);
      expect(promoErrorReason(state.speculateTransactionError)).toEqual('used');
    });
  });

  describe('placing the order (initiateOrder)', () => {
    const expectedPayinTotal = { amount: 13500, currency: 'USD' };

    it('hands over the code together with the total the buyer saw', async () => {
      initiatePrivileged.mockResolvedValue(serverAnswer());
      const params = orderParams({ promoCode: 'GRANDOPENING', expectedPayinTotal });

      await run(initiateOrder(params, processAlias, null, REQUEST_PAYMENT, true)).done;

      const { isSpeculative, orderData, bodyParams } = sentTo(initiatePrivileged);
      expect(isSpeculative).toBe(false);
      expect(orderData).toEqual({
        deliveryMethod: 'shipping',
        expectedPayinTotal,
        promoCode: 'GRANDOPENING',
      });
      expect(bodyParams.params).not.toHaveProperty('promoCode');
      expect(bodyParams.params).not.toHaveProperty('expectedPayinTotal');
    });

    it('sends exactly what it always sent when there is no code', async () => {
      initiatePrivileged.mockResolvedValue(serverAnswer());
      const fullPrice = { amount: 15000, currency: 'USD' };
      const params = orderParams({ expectedPayinTotal: fullPrice });

      await run(initiateOrder(params, processAlias, null, REQUEST_PAYMENT, true)).done;

      const { orderData, bodyParams } = sentTo(initiatePrivileged);
      expect(orderData).toEqual({ deliveryMethod: 'shipping', expectedPayinTotal: fullPrice });
      expect(bodyParams).toEqual({
        processAlias,
        transition: REQUEST_PAYMENT,
        params: {
          listingId: new UUID('listing1'),
          stockReservationQuantity: 1,
          protectedData: { unitType: 'item' },
        },
      });
    });

    it('hands the code over the same way on an order that began as a conversation', async () => {
      transitionPrivileged.mockResolvedValue(serverAnswer());
      const params = orderParams({ promoCode: 'GRANDOPENING', expectedPayinTotal });
      const txId = new UUID('tx1');

      await run(initiateOrder(params, processAlias, txId, REQUEST_PAYMENT_AFTER_INQUIRY, true))
        .done;

      const { orderData, bodyParams } = sentTo(transitionPrivileged);
      expect(orderData.promoCode).toEqual('GRANDOPENING');
      expect(bodyParams.id).toEqual(txId);
      expect(bodyParams.params).not.toHaveProperty('promoCode');
      expect(initiatePrivileged).not.toHaveBeenCalled();
    });

    it('stops with the reason when the server refuses the code: no order is made', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      initiatePrivileged.mockRejectedValue(refusal('used'));
      const params = orderParams({ promoCode: 'GRANDOPENING', expectedPayinTotal });

      const { dispatch, done } = run(
        initiateOrder(params, processAlias, null, REQUEST_PAYMENT, true)
      );
      const error = await done.catch(e => e);

      expect(promoErrorReason(error)).toEqual('used');
      const rejected = dispatch.mock.calls
        .map(([action]) => action)
        .find(action => action.type === 'CheckoutPage/initiateOrder/rejected');
      const state = checkoutPageReducer(undefined, rejected);
      expect(promoErrorReason(state.initiateOrderError)).toEqual('used');
    });
  });
});
