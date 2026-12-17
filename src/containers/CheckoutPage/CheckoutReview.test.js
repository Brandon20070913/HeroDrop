import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import CheckoutReview, { isSavedCardExpired } from './CheckoutReview';

const { screen, userEvent } = testingLibrary;

const address = {
  id: 'aaaa1',
  name: 'Bea Buyer',
  phone: '',
  line1: '215 Clayton St',
  line2: 'Apt 2',
  postal: '94117',
  city: 'San Francisco',
  state: 'CA',
  country: 'US',
  isDefault: true,
};
const card = { brand: 'visa', last4Digits: '4242', expirationMonth: 3, expirationYear: 2031 };

// CapeSwap faster checkout (Build 1, CHECKOUT_FAST): the short review screen
describe('CheckoutReview', () => {
  it('shows where the order ships and which card pays, each with "Change"', async () => {
    const user = userEvent.setup();
    const onChangeAddress = jest.fn();
    const onChangeCard = jest.fn();
    render(
      <CheckoutReview
        address={address}
        card={card}
        onChangeAddress={onChangeAddress}
        onChangeCard={onChangeCard}
      />
    );
    expect(
      screen.getByRole('heading', { name: 'HeroDrop.checkoutFast.review.title' })
    ).toBeInTheDocument();
    expect(screen.getByText('Bea Buyer')).toBeInTheDocument();
    expect(screen.getByText('215 Clayton St, Apt 2')).toBeInTheDocument();
    expect(screen.getByText('San Francisco, CA 94117')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.checkoutFast.review.cardLine')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.checkoutFast.review.cardExpires')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'HeroDrop.checkoutFast.review.changeAddress' })
    );
    expect(onChangeAddress).toHaveBeenCalledTimes(1);
    await user.click(
      screen.getByRole('button', { name: 'HeroDrop.checkoutFast.review.changeCard' })
    );
    expect(onChangeCard).toHaveBeenCalledTimes(1);
  });

  it('turns "Change" off while the payment is being sent', () => {
    render(
      <CheckoutReview
        address={address}
        card={card}
        onChangeAddress={jest.fn()}
        onChangeCard={jest.fn()}
        disabled
      />
    );
    screen.getAllByRole('button').forEach(button => expect(button).toBeDisabled());
  });

  it('knows a saved card that is past its month', () => {
    const now = new Date(2026, 11, 16); // December 16, 2026
    expect(isSavedCardExpired({ expirationMonth: 12, expirationYear: 2026 }, now)).toBe(false);
    expect(isSavedCardExpired({ expirationMonth: 11, expirationYear: 2026 }, now)).toBe(true);
    expect(isSavedCardExpired({ expirationMonth: 1, expirationYear: 2027 }, now)).toBe(false);
    expect(isSavedCardExpired({ expirationMonth: 12, expirationYear: 2025 }, now)).toBe(true);
    // A card whose dates can't be read does not get the short screen
    expect(isSavedCardExpired({}, now)).toBe(true);
    expect(isSavedCardExpired(null, now)).toBe(true);
  });
});
