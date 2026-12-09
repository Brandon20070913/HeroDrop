import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { fakeStripe } from '../../../util/testStripe';
import messages from '../../../translations/en.json';

import StripePaymentForm from './StripePaymentForm';

const { screen } = testingLibrary;

// CapeSwap (fix #21): the arrival estimate under the shipping address, for US addresses only
describe('StripePaymentForm arrival estimate', () => {
  beforeEach(() => {
    window.Stripe = jest.fn(() => fakeStripe());
    jest.useFakeTimers().setSystemTime(new Date('2026-12-08T15:00:00Z'));
  });

  afterEach(() => {
    delete window.Stripe;
    jest.useRealTimers();
  });

  const renderForm = recipientCountry =>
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
        askShippingDetails
        showPickUpLocation={false}
        showLocation={false}
        showInitialMessageInput={false}
        totalPrice="$10.00"
        locale="en"
        marketplaceName="CapeSwap"
        processName="default-purchase"
        providerDisplayName="Seller"
        checkoutPaymentMethod="card"
        initialValues={{ name: 'Test Buyer', recipientName: 'Test Buyer', recipientCountry }}
        arrivalShipDays={3}
        arrivalShipAfter={null}
      />,
      { messages }
    );

  it('shows "Arrives about" for a US address', () => {
    renderForm('US');
    expect(screen.getByText('Arrives about Dec 15 to 18.')).toBeInTheDocument();
    expect(screen.getByText('Estimate')).toBeInTheDocument();
  });

  it('hides it for an address outside the US, and before a country is chosen', () => {
    const { unmount } = renderForm('CA');
    expect(screen.queryByText(/Arrives about/)).not.toBeInTheDocument();
    unmount();
    renderForm(undefined);
    expect(screen.queryByText(/Arrives about/)).not.toBeInTheDocument();
  });
});
