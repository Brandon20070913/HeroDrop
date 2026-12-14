import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { fakeStripe } from '../../../util/testStripe';

import StripePaymentForm from './StripePaymentForm';

const { screen } = testingLibrary;

const initialValues = {
  name: 'Test Buyer',
  addressLine1: '1 Test Street',
  postal: '00000',
  city: 'Testville',
  country: 'US',
};

// The message Stripe sends at Pay when the seller's Stripe account can't take payments
const chargeDisabledError = {
  type: 'invalid_request_error',
  message:
    'Your account cannot currently make charges. To find out why charge creation is currently disabled, look for requirements which restrict the card_payments feature.',
};

// User friction #31 follow-up: errors at Pay are in plain words
describe('StripePaymentForm payment errors', () => {
  beforeEach(() => {
    window.Stripe = jest.fn(() => fakeStripe());
  });

  afterEach(() => {
    delete window.Stripe;
  });

  const renderForm = props =>
    render(
      <StripePaymentForm
        formId="TestCheckoutForm"
        onSubmit={jest.fn()}
        onStripeInitialized={jest.fn()}
        stripePublishableKey="pk_test_"
        inProgress={false}
        loadingData={false}
        hasHandledCardPayment={false}
        defaultPaymentMethod={null}
        askShippingDetails={false}
        showPickUpLocation={false}
        showLocation={false}
        showInitialMessageInput={false}
        totalPrice="$10.00"
        locale="en"
        marketplaceName="HeroDrop"
        processName="default-purchase"
        providerDisplayName="Seller"
        checkoutPaymentMethod="card"
        initialValues={initialValues}
        {...props}
      />
    );

  it("shows a plain line instead of Stripe's developer note when the seller can't take payments", () => {
    renderForm({ confirmCardPaymentError: chargeDisabledError });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('HeroDrop.checkout.sellerCantTakePayments');
    expect(alert).not.toHaveTextContent('card_payments');
    expect(alert).not.toHaveTextContent('HeroDrop.checkout.tryAgainNext');
  });

  it("keeps Stripe's reason and the next steps for a declined card", () => {
    renderForm({
      confirmCardPaymentError: { type: 'card_error', message: 'Your card was declined.' },
    });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Your card was declined.');
    expect(alert).toHaveTextContent('HeroDrop.checkout.cardDeclinedNext');
  });
});
