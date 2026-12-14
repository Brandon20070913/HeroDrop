import React from 'react';
import '@testing-library/jest-dom';

import { IntlProvider } from '../../util/reactIntl';
import { testingLibrary } from '../../util/testHelpers';
import { ERROR_CODE_TRANSACTION_LISTING_INSUFFICIENT_STOCK } from '../../util/types';
import messages from '../../translations/en.json';

import { getErrorMessages } from './ErrorMessages';

const { render, screen } = testingLibrary;

const showInitiateError = initiateOrderError => {
  const { initiateOrderErrorMessage } = getErrorMessages(
    false,
    initiateOrderError,
    false,
    null,
    null,
    <a href="/l/item/1">the listing page</a>
  );
  render(
    <IntlProvider locale="en" messages={messages}>
      {initiateOrderErrorMessage}
    </IntlProvider>
  );
};

// User friction #31: payment errors say what happened, that nothing was charged, and what to do
describe('checkout error messages', () => {
  it('explains a total that changed during checkout (the server guard, 409)', () => {
    showInitiateError({
      type: 'error',
      status: 409,
      statusText: 'Payin total has changed',
      apiErrors: [],
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      "The total changed while you were checking out, for example because a discount ended. You haven't been charged. Refresh the page to see the new total."
    );
  });

  it('says plainly when the item just sold', () => {
    showInitiateError({
      type: 'error',
      status: 409,
      apiErrors: [{ code: ERROR_CODE_TRANSACTION_LISTING_INSUFFICIENT_STOCK }],
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Sorry, this item just sold, so this order can't go through. You haven't been charged."
    );
  });

  it('says nothing was charged and what to do for any other failure', () => {
    showInitiateError({ type: 'error', status: 500, apiErrors: [] });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      "We couldn't start your payment, and you haven't been charged."
    );
    expect(screen.getByRole('link', { name: 'the listing page' })).toBeInTheDocument();
  });
});
