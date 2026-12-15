/**
 * Seller reliability, Build 3: on an order over $300 without its photo, "I've shipped this order"
 * brings the seller to the photo instead of marking it shipped or opening the tracking window.
 */
import { getProcess } from '../../transactions/transaction';
import { createTransaction } from '../../util/testData';
import { getStateData } from './TransactionPage.stateData';

const process = getProcess('default-purchase');
const intl = { formatMessage: ({ id }) => id };

const stateDataOf = (extra = {}, deliveryMethod = 'shipping') => {
  const onTransition = jest.fn(() => Promise.resolve());
  const transaction = createTransaction({
    id: 'tx-1',
    lastTransition: 'transition/confirm-payment',
    processVersion: 3,
  });
  transaction.attributes.protectedData = { deliveryMethod };
  const data = getStateData(
    {
      transaction,
      transactionRole: 'provider',
      intl,
      onTransition,
      transitionInProgress: null,
      transitionError: null,
      ...extra,
    },
    process
  );
  return { data, onTransition };
};

describe('Seller reliability, Build 3: the shipped button waits for the photo', () => {
  it('brings the seller to the photo while it is missing', () => {
    const onShipPhotoMissing = jest.fn();
    const onOpenShipModal = jest.fn();
    const { data, onTransition } = stateDataOf({ onShipPhotoMissing, onOpenShipModal });
    data.primaryButtonProps.onAction();
    expect(onShipPhotoMissing).toHaveBeenCalled();
    expect(onOpenShipModal).not.toHaveBeenCalled();
    expect(onTransition).not.toHaveBeenCalled();
  });

  it('works as before once the photo is saved', () => {
    const onOpenShipModal = jest.fn();
    const { data } = stateDataOf({ onShipPhotoMissing: null, onOpenShipModal });
    data.primaryButtonProps.onAction();
    expect(onOpenShipModal).toHaveBeenCalled();

    const plain = stateDataOf({ onShipPhotoMissing: null });
    plain.data.primaryButtonProps.onAction();
    expect(plain.onTransition).toHaveBeenCalledWith(
      expect.anything(),
      'transition/mark-delivered',
      {}
    );
  });
});
