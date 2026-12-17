import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import {
  ERROR_CODE_PAYMENT_FAILED,
  ERROR_CODE_TRANSACTION_LISTING_INSUFFICIENT_STOCK,
} from '../../util/types';

import { getErrorMessages } from './ErrorMessages';

const { screen } = testingLibrary;

// Klarna at checkout (CHECKOUT_KLARNA): what checkout says when an order could not be started
// with Klarna. In tests a message shows as its own name.

const KLARNA_MESSAGE = 'HeroDrop.checkoutKlarna.orderError';
const listingLink = <a href="/l/item/1">the listing page</a>;

const show = (initiateOrderError, options) => {
  const messages = getErrorMessages(
    false,
    initiateOrderError,
    false,
    null,
    null,
    listingLink,
    null,
    options
  );
  return render(<div>{messages.initiateOrderErrorMessage}</div>);
};

const refusedByServer = reason => ({
  type: 'error',
  status: 400,
  statusText: `capeswapKlarna/${reason}`,
  apiErrors: [],
});
const stripeSaidNo = {
  type: 'error',
  status: 402,
  apiErrors: [
    {
      status: 402,
      code: ERROR_CODE_PAYMENT_FAILED,
      meta: { stripeMessage: 'The payment method type provided is invalid.' },
    },
  ],
};
const soldError = {
  type: 'error',
  status: 409,
  apiErrors: [{ code: ERROR_CODE_TRANSACTION_LISTING_INSUFFICIENT_STOCK }],
};
const someError = { type: 'error', status: 500, apiErrors: [] };

describe('checkout messages for a Klarna order', () => {
  it.each(['off', 'setup', 'low', 'high', 'country', 'currency', 'pickup', 'offer', 'not-allowed'])(
    'says Klarna could not be used, in plain words, when the server refused it (%s)',
    reason => {
      show(refusedByServer(reason), { klarna: true });
      expect(screen.getByText(KLARNA_MESSAGE)).toBeInTheDocument();
    }
  );

  it('says the same whether or not the page still knows Klarna was picked', () => {
    show(refusedByServer('off'));
    expect(screen.getByText(KLARNA_MESSAGE)).toBeInTheDocument();
  });

  it('does not show Stripe’s own words when Stripe could not prepare a Klarna payment', () => {
    const { container } = show(stripeSaidNo, { klarna: true });
    expect(screen.getByText(KLARNA_MESSAGE)).toBeInTheDocument();
    expect(container.textContent).not.toContain('payment method type');
  });

  it('says it for any other failure to start a Klarna order', () => {
    show(someError, { klarna: true });
    expect(screen.getByText(KLARNA_MESSAGE)).toBeInTheDocument();
  });

  it('still says "this item just sold" first', () => {
    show(soldError, { klarna: true });
    expect(screen.queryByText(KLARNA_MESSAGE)).not.toBeInTheDocument();
    expect(screen.getByText('HeroDrop.checkout.soldOut')).toBeInTheDocument();
  });

  it('changes nothing for a card order', () => {
    const first = show(stripeSaidNo);
    expect(screen.queryByText(KLARNA_MESSAGE)).not.toBeInTheDocument();
    expect(screen.getByText('CheckoutPage.initiateOrderStripeError')).toBeInTheDocument();
    first.unmount();

    show(someError, { klarna: false });
    expect(screen.queryByText(KLARNA_MESSAGE)).not.toBeInTheDocument();
  });
});
