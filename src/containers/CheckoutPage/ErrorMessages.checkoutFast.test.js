import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { ERROR_CODE_TRANSACTION_LISTING_INSUFFICIENT_STOCK } from '../../util/types';

import { getErrorMessages } from './ErrorMessages';

const { screen } = testingLibrary;

const listingLink = <a href="/l/item/1">the listing page</a>;
const soldError = {
  type: 'error',
  status: 409,
  apiErrors: [{ code: ERROR_CODE_TRANSACTION_LISTING_INSUFFICIENT_STOCK }],
};

const show = ({
  initiateOrderError = null,
  isPaymentExpired = false,
  speculateError = null,
  fast,
}) => {
  const messages = getErrorMessages(
    false,
    initiateOrderError,
    isPaymentExpired,
    null,
    speculateError,
    listingLink,
    null,
    fast === undefined ? undefined : { fast }
  );
  return render(
    <div>
      {messages.initiateOrderErrorMessage}
      {messages.speculateErrorMessage}
      {messages.paymentExpiredMessage}
    </div>
  );
};

// CapeSwap faster checkout (Build 1, CHECKOUT_FAST): clear messages. In tests a message shows as
// its own name.
describe('checkout messages with faster checkout', () => {
  it('says "This item just sold" in a few words, above "you haven\'t been charged"', () => {
    show({ initiateOrderError: soldError, fast: true });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('HeroDrop.checkoutFast.problem.sold.title');
    expect(alert).toHaveTextContent('HeroDrop.checkout.soldOut');
  });

  it('says the same when the item sold before the buyer pressed Pay', () => {
    show({ speculateError: soldError, fast: true });
    expect(screen.getByRole('alert')).toHaveTextContent('HeroDrop.checkoutFast.problem.sold.title');
  });

  it('says the checkout timed out, with the way back to the item', () => {
    show({ isPaymentExpired: true, fast: true });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('HeroDrop.checkoutFast.problem.expired.title');
    expect(alert).toHaveTextContent('HeroDrop.checkoutFast.problem.expired.text');
    expect(screen.queryByText('CheckoutPage.paymentExpiredMessage')).not.toBeInTheDocument();
  });

  it('says the buyer was signed out', () => {
    show({ initiateOrderError: { type: 'error', status: 401, apiErrors: [] }, fast: true });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('HeroDrop.checkoutFast.problem.signedOut.title');
    expect(alert).toHaveTextContent('HeroDrop.checkoutFast.problem.signedOut.text');
  });

  it('leaves every message as it was while the switch is off', () => {
    const { unmount } = show({ initiateOrderError: soldError });
    expect(screen.getByRole('alert')).toHaveTextContent('HeroDrop.checkout.soldOut');
    expect(screen.queryByText('HeroDrop.checkoutFast.problem.sold.title')).not.toBeInTheDocument();
    unmount();

    const second = show({ isPaymentExpired: true, fast: false });
    expect(screen.getByText('CheckoutPage.paymentExpiredMessage')).toBeInTheDocument();
    expect(
      screen.queryByText('HeroDrop.checkoutFast.problem.expired.title')
    ).not.toBeInTheDocument();
    second.unmount();

    show({ initiateOrderError: { type: 'error', status: 401, apiErrors: [] }, fast: false });
    expect(
      screen.queryByText('HeroDrop.checkoutFast.problem.signedOut.title')
    ).not.toBeInTheDocument();
  });
});

// CapeSwap US address: the server refused a US shipping address with no state or no 5-digit ZIP
// code (a page that was open before the checkout asked for both)
describe('checkout message when the server refuses the address', () => {
  const addressError = {
    type: 'error',
    status: 400,
    statusText: 'capeswap-us-address',
    data: { capeswapAddressError: ['zip'] },
  };

  it.each([undefined, true, false])('says to check the address (faster checkout %s)', fast => {
    show({ initiateOrderError: addressError, fast });
    expect(screen.getByText('HeroDrop.checkout.address.serverRefused')).toBeInTheDocument();
  });
});
