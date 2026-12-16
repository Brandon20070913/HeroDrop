/**
 * CapeSwap new 12, feature 10: what checkout says when the server refused the order because the
 * buyer is paused (the Terms, 13.4).
 */
import React from 'react';
import '@testing-library/jest-dom';

import { IntlProvider } from '../../util/reactIntl';
import { testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';

import { getErrorMessages } from './ErrorMessages';

const { render, screen } = testingLibrary;

// The error as the checkout stores it (storableError): the server's statusText is kept
const stored = statusText => ({
  type: 'error',
  name: 'Error',
  message: 'Local API request failed',
  status: 403,
  statusText,
  apiErrors: [],
});

const show = ({ initiate = null, speculate = null }) => {
  const result = getErrorMessages(
    false,
    initiate,
    false,
    null,
    speculate,
    <a href="/l/item/1">the listing page</a>
  );
  render(
    <IntlProvider locale="en" messages={messages} timeZone="UTC">
      <div>
        {result.initiateOrderErrorMessage}
        {result.speculateErrorMessage}
        {result.speculateTransactionErrorMessage}
      </div>
    </IntlProvider>
  );
  return result;
};

describe('checkout: a paused buyer', () => {
  it('says until when, with the support email, as soon as checkout opens', () => {
    const result = show({ speculate: stored('capeswapBuyerPause/days/2027-01-14T12:00:00.000Z') });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Buying is turned off on your account until January 14, 2027. If you think this is a mistake, email support@capeswap.com.'
    );
    // The generic "couldn't fetch the breakdown" line is left out
    expect(result.speculateTransactionErrorMessage).toBe(null);
    expect(screen.queryByText('Failed to fetch breakdown information.')).not.toBeInTheDocument();
  });

  it('says "until you contact CapeSwap" at 5 failed deals, also when paying', () => {
    show({ initiate: stored('capeswapBuyerPause/until-contact') });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Buying is turned off on your account until you contact CapeSwap at support@capeswap.com.'
    );
  });

  it('leaves every other error as it was', () => {
    const result = show({ speculate: stored('capeswapSafety/blocked') });
    expect(screen.getByRole('alert')).toHaveTextContent(
      "This seller isn't available to you, so this order can't be placed."
    );
    expect(result.speculateTransactionErrorMessage).not.toBe(null);
    expect(screen.queryByText(/Buying is turned off/)).not.toBeInTheDocument();
  });
});
