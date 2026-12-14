/**
 * Launch basics, Build 5: the order page's buttons for the new "carrier delivered" step, and
 * the seller's "I've shipped this order" button opening the tracking window while Build 5 is on.
 */
import { getProcess } from '../../transactions/transaction';
import { createTransaction } from '../../util/testData';
import { getStateData } from './TransactionPage.stateData';

const process = getProcess('default-purchase');
const intl = { formatMessage: ({ id }) => id };

const stateDataOf = (lastTransition, transactionRole, extra = {}) => {
  const onTransition = jest.fn(() => Promise.resolve());
  const transaction = createTransaction({
    id: 'tx-1',
    lastTransition,
    processVersion: 3,
  });
  transaction.attributes.protectedData = { deliveryMethod: 'shipping' };
  const data = getStateData(
    {
      transaction,
      transactionRole,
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

describe('order steps, Build 5', () => {
  it('the website knows the new step', () => {
    const tx = createTransaction({
      id: 'tx-2',
      lastTransition: 'transition/operator-mark-carrier-delivered',
    });
    expect(process.getState(tx)).toBe('carrier-delivered');
  });

  it('after the carrier delivered it, the buyer can mark it received or report a problem', () => {
    const { data, onTransition } = stateDataOf(
      'transition/operator-mark-carrier-delivered',
      'customer'
    );
    expect(data.processState).toBe('carrier-delivered');
    expect(data.showDispute).toBe(true);
    expect(data.disputeTransition).toBe('transition/dispute-after-carrier-delivered');
    expect(data.primaryButtonProps.buttonText).toBe(
      'TransactionPage.default-purchase.customer.transition-mark-received-after-carrier-delivered.actionButton'
    );
    data.primaryButtonProps.onAction();
    expect(onTransition).toHaveBeenCalledWith(
      expect.anything(),
      'transition/mark-received-after-carrier-delivered',
      {}
    );
  });

  it('the seller has no button after the carrier delivered it', () => {
    const { data } = stateDataOf('transition/operator-mark-carrier-delivered', 'provider');
    expect(data.showActionButtons).toBeFalsy();
  });

  it('"I\'ve shipped this order" opens the tracking window while Build 5 is on', () => {
    const onOpenShipModal = jest.fn();
    const { data, onTransition } = stateDataOf('transition/confirm-payment', 'provider', {
      onOpenShipModal,
    });
    data.primaryButtonProps.onAction();
    expect(onOpenShipModal).toHaveBeenCalled();
    expect(onTransition).not.toHaveBeenCalled();
  });

  it('...and marks it shipped straight away while Build 5 is off', () => {
    const { data, onTransition } = stateDataOf('transition/confirm-payment', 'provider');
    data.primaryButtonProps.onAction();
    expect(onTransition).toHaveBeenCalledWith(expect.anything(), 'transition/mark-delivered', {});
  });
});
