import React from 'react';
import '@testing-library/jest-dom';
import { useLocation } from 'react-router-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import {
  createCurrentUser,
  createListing,
  createTransaction,
  createUser,
} from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import { storeData, storedData } from './CheckoutPageSessionHelpers';
import CheckoutPage from './CheckoutPage';

const { Money } = sdkTypes;
const { screen, act, waitFor } = testingLibrary;

// Klarna at checkout (CHECKOUT_KLARNA): the buyer comes back from Klarna's page with the
// browser's Back button, or opens checkout again, while the order waits for its Klarna payment.
// Checkout does not go on with that order. Its own "back from Klarna" page does.

const CHECKOUT_KEY = 'CheckoutPage';
const listing = createListing(
  'listing1',
  { publicData: { transactionProcessAlias: 'default-purchase/release-1', unitType: 'item' } },
  { author: createUser('author') }
);
const orderAfter = lastTransition =>
  createTransaction({
    id: 'order-klarna-1',
    total: new Money(6500, 'USD'),
    lastTransition,
    transitions: [{ createdAt: new Date(), by: 'customer', transition: lastTransition }],
  });

const Where = () => {
  const location = useLocation();
  return <div data-testid="where">{location.pathname}</div>;
};
const where = () => screen.getByTestId('where').textContent;

const open = async () => {
  render(
    <>
      <CheckoutPage params={{ id: 'listing1', slug: 'listing1' }} />
      <Where />
    </>,
    { initialState: { user: { currentUser: createCurrentUser('buyer') } } }
  );
  await act(() => Promise.resolve());
};

describe('checkout, opened while an order waits for Klarna', () => {
  beforeEach(() => {
    window.matchMedia = jest.fn(() => ({
      matches: true,
      addEventListener: () => null,
      removeEventListener: () => null,
    }));
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    console.error.mockRestore(); // eslint-disable-line no-console
    window.sessionStorage.clear();
  });

  it('sends the buyer to the order’s "back from Klarna" page', async () => {
    storeData(
      { quantity: 1, deliveryMethod: 'shipping' },
      listing,
      orderAfter('transition/request-klarna-payment'),
      CHECKOUT_KEY
    );
    await open();
    await waitFor(() => expect(where()).toBe('/order/order-klarna-1/klarna-return'));
    // What the buyer had picked is kept, for "Pay with a card instead"
    expect(storedData(CHECKOUT_KEY).orderData).toEqual({ quantity: 1, deliveryMethod: 'shipping' });
  });

  it('stays on checkout for an order that was started with a card', async () => {
    storeData(
      { quantity: 1, deliveryMethod: 'shipping' },
      listing,
      orderAfter('transition/request-payment'),
      CHECKOUT_KEY
    );
    await open();
    expect(where()).toBe('/');
  });

  it('stays on checkout when no order was started', async () => {
    storeData({ quantity: 1, deliveryMethod: 'shipping' }, listing, null, CHECKOUT_KEY);
    await open();
    expect(where()).toBe('/');
  });
});
