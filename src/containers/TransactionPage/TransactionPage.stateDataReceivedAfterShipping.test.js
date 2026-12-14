/**
 * User friction X2: the buyer's "I've received my order" waits until the seller marks the order
 * shipped (or handed over, for a pickup), because that step pays the seller and ends the
 * CapeSwap Guarantee.
 */
import { getProcess } from '../../transactions/transaction';
import { createTransaction } from '../../util/testData';
import { getStateData } from './TransactionPage.stateData';

const process = getProcess('default-purchase');
const intl = { formatMessage: ({ id }) => id };

const stateDataOf = (lastTransition, transactionRole, deliveryMethod = 'shipping') => {
  const onTransition = jest.fn(() => Promise.resolve());
  const transaction = createTransaction({ id: 'tx-1', lastTransition });
  transaction.attributes.protectedData = { deliveryMethod };
  const data = getStateData(
    {
      transaction,
      transactionRole,
      intl,
      onTransition,
      transitionInProgress: null,
      transitionError: null,
    },
    process
  );
  return { data, onTransition };
};

describe('"I\'ve received my order" waits for shipping (X2)', () => {
  it.each(['shipping', 'pickup', 'none'])(
    'is not offered to the buyer before the seller marks it shipped (%s)',
    deliveryMethod => {
      const { data } = stateDataOf('transition/confirm-payment', 'customer', deliveryMethod);
      expect(data.processState).toBe('purchased');
      expect(data.showActionButtons).toBeFalsy();
      expect(data.primaryButtonProps).toBeUndefined();
      // "You'll be notified when [seller] ships the item." stays
      expect(data.showExtraInfo).toBe(true);
    }
  );

  it.each(['transition/mark-delivered', 'transition/operator-mark-delivered'])(
    'is offered once the order is marked shipped (%s), with "report a problem"',
    lastTransition => {
      const { data, onTransition } = stateDataOf(lastTransition, 'customer');
      expect(data.processState).toBe('delivered');
      expect(data.showDispute).toBe(true);
      expect(data.showActionButtons).toBe(true);
      expect(data.primaryButtonProps.buttonText).toBe(
        'TransactionPage.default-purchase.customer.transition-mark-received.actionButton'
      );
      data.primaryButtonProps.onAction();
      expect(onTransition).toHaveBeenCalledWith(expect.anything(), 'transition/mark-received', {});
    }
  );

  it('leaves the seller\'s "mark shipped" button as it was', () => {
    const { data } = stateDataOf('transition/confirm-payment', 'provider');
    expect(data.showActionButtons).toBe(true);
    expect(data.primaryButtonProps.buttonText).toBe(
      'TransactionPage.default-purchase.provider.transition-mark-delivered.actionButtonShipped'
    );
  });
});
