import React from 'react';
import '@testing-library/jest-dom';

import configureStore from '../../store';
import { types as sdkTypes } from '../../util/sdkLoader';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';

import CartLink from './CartLink';

const { screen } = testingLibrary;
const { UUID } = sdkTypes;

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

const cartMessages = Object.fromEntries(
  Object.entries(messages).filter(([key]) => key.startsWith('HeroDrop.cart.'))
);

const stateWith = cart => {
  const base = configureStore({}).getState();
  if (cart == null) {
    return base;
  }
  return {
    ...base,
    auth: { ...base.auth, isAuthenticated: true },
    user: {
      ...base.user,
      currentUser: {
        id: new UUID('buyer-1'),
        type: 'currentUser',
        attributes: { banned: false, deleted: false, profile: { privateData: { cart } } },
      },
    },
  };
};

describe('CartLink', () => {
  it('is a link to the cart page, with no number when the cart is empty', () => {
    render(<CartLink />, { initialState: stateWith([]), messages: cartMessages });
    const link = screen.getByRole('link', { name: 'Cart' });
    expect(link).toHaveAttribute('href', '/cart');
    expect(screen.queryByTestId('cart-count')).not.toBeInTheDocument();
  });

  it('shows how many items are in the cart, and says it in its label', () => {
    render(<CartLink />, { initialState: stateWith([A, B]), messages: cartMessages });
    expect(screen.getByRole('link', { name: 'Cart, 2 items' })).toHaveAttribute('href', '/cart');
    expect(screen.getByTestId('cart-count')).toHaveTextContent('2');
  });

  it('says "1 item" for one item', () => {
    render(<CartLink />, { initialState: stateWith([A]), messages: cartMessages });
    expect(screen.getByRole('link', { name: 'Cart, 1 item' })).toBeInTheDocument();
  });

  it('shows the plain button to a signed-out visitor', () => {
    render(<CartLink />, { initialState: stateWith(null), messages: cartMessages });
    expect(screen.getByRole('link', { name: 'Cart' })).toHaveAttribute('href', '/cart');
    expect(screen.queryByTestId('cart-count')).not.toBeInTheDocument();
  });
});
