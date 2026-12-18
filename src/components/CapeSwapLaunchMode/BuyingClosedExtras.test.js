/**
 * CapeSwap launch switch (LAUNCH_MODE), the go-live session's additions: the guest details step,
 * checkout's words when buying closes while the page is open, and the top bar's close note per
 * mode.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { IntlProvider } from '../../util/reactIntl';
import { renderWithProviders, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';
import { getErrorMessages } from '../../containers/CheckoutPage/ErrorMessages';
import CheckoutDetailsPage from '../../containers/CheckoutDetailsPage/CheckoutDetailsPage';
import { PROMO_BAR_STORAGE_KEY, closePromoBar, isPromoBarClosed } from '../../util/heroDropPromo';

const { render, screen } = testingLibrary;

const closed = {
  capeswapLaunchMode: { launch: { mode: 'sellers_only', buyingOpens: '2027-01-20' } },
};

describe('guest "Your details" step while buying is closed', () => {
  beforeAll(() => {
    // The simple top bar asks the screen's width
    window.matchMedia =
      window.matchMedia ||
      (() => ({
        matches: false,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
  });

  it('shows the closed panel and asks for no details', () => {
    renderWithProviders(<CheckoutDetailsPage />, { messages, initialState: closed });
    expect(screen.getByRole('heading', { name: 'Buying opens January 20' })).toBeInTheDocument();
    expect(screen.getByText('Checkout is closed until then. Nothing was charged.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to the home page' })).toHaveAttribute(
      'href',
      '/'
    );
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
  });
});

describe('checkout words when buying closed while the page was open', () => {
  const show = initiateOrderError => {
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

  it("says buying isn't open and nothing was charged", () => {
    // The server's refusal, as the checkout stores it (storableError keeps the name)
    show({ type: 'error', name: 'BuyingClosed', status: 403, statusText: 'Forbidden' });
    expect(screen.getByRole('alert')).toHaveTextContent(
      "Buying isn't open yet, so this order didn't go through. Nothing was charged."
    );
  });
});

describe('top bar close note per mode', () => {
  const offer = { on: true, code: 'GRANDOPENING', endDate: '2027-07-31' };
  beforeEach(() => window.localStorage.removeItem(PROMO_BAR_STORAGE_KEY));

  it('a bar closed while buying is closed comes back once buying opens', () => {
    closePromoBar(offer, true);
    expect(isPromoBarClosed(offer, true)).toBe(true);
    expect(isPromoBarClosed(offer, false)).toBe(false);
  });

  it('a bar closed while buying is open stays closed as before', () => {
    closePromoBar(offer);
    expect(isPromoBarClosed(offer)).toBe(true);
    expect(isPromoBarClosed(offer, false)).toBe(true);
    expect(isPromoBarClosed(offer, true)).toBe(false);
  });
});
