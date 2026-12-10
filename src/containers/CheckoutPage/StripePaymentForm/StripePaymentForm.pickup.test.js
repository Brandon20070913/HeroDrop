import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { fakeStripe } from '../../../util/testStripe';
import messages from '../../../translations/en.json';

import StripePaymentForm from './StripePaymentForm';

const { screen } = testingLibrary;

// CapeSwap Local pickup (22 features, 9): what the payment form says on a pickup order
describe('StripePaymentForm on a pickup order', () => {
  beforeEach(() => {
    window.Stripe = jest.fn(() => fakeStripe());
  });

  afterEach(() => {
    delete window.Stripe;
  });

  const renderForm = initialState =>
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
        showPickUpLocation
        showLocation={false}
        listingLocation={{ address: '1 Template Street, Old Town' }}
        pickupArea="Austin, TX"
        showInitialMessageInput={false}
        totalPrice="$10.00"
        locale="en"
        marketplaceName="CapeSwap"
        processName="default-purchase"
        providerDisplayName="Seller"
        checkoutPaymentMethod="card"
        initialValues={{ name: 'Test Buyer' }}
      />,
      { messages, ...(initialState ? { initialState } : {}) }
    );

  it('names the area and the safety rule, and keeps the address for after payment', () => {
    renderForm();
    expect(screen.getByText(/Austin, TX/)).toBeInTheDocument();
    expect(screen.getByText(/Meet in a busy public place/)).toBeInTheDocument();
    expect(screen.queryByText(/1 Template Street/)).not.toBeInTheDocument();
  });

  it('shows the template’s own pickup box while the feature is off', () => {
    renderForm({ capeswapFeatures22: { switches: { localPickup: false } } });
    expect(screen.getByText(/1 Template Street/)).toBeInTheDocument();
    expect(screen.queryByText(/Meet in a busy public place/)).not.toBeInTheDocument();
  });
});
