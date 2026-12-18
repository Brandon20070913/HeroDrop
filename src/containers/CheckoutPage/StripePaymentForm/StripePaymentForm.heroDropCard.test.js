import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { fakeStripe } from '../../../util/testStripe';

import StripePaymentForm from './StripePaymentForm';

const { screen, act, waitFor, userEvent } = testingLibrary;

// Everything the form itself asks is filled in, so only the card decides about the button
const initialValues = {
  name: 'Test Buyer',
  addressLine1: '1 Test Street',
  postal: '00000',
  city: 'Testville',
  // A US billing address needs its state
  state: 'TX',
  country: 'US',
};

// A card saved on the buyer's account earlier. Only what the page is allowed to know of it.
const savedCard = {
  id: { uuid: 'saved-card' },
  type: 'stripePaymentMethod',
  attributes: {
    type: 'stripe-payment-method/card',
    stripePaymentMethodId: 'pm_test',
    card: { brand: 'visa', last4Digits: '4242', expirationMonth: 12, expirationYear: 2099 },
  },
};

const allComplete = stripe =>
  act(() => stripe.created.forEach(field => field.report('change', { complete: true })));

const payButton = () => screen.getByRole('button', { name: 'StripePaymentForm.submitPaymentInfo' });

const cardPlaces = container => [...container.querySelectorAll('[data-card-field]')];

describe('StripePaymentForm with the HeroDrop card fields', () => {
  let stripe;

  beforeEach(() => {
    stripe = fakeStripe();
    window.Stripe = jest.fn(() => stripe);
  });

  afterEach(() => {
    delete window.Stripe;
  });

  const renderForm = (props, options) =>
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
      />,
      options
    );

  it('asks Stripe for its three separate fields and puts each in its own marked place', () => {
    const { container } = renderForm();

    expect(stripe.created.map(field => field.type)).toEqual([
      'cardNumber',
      'cardExpiry',
      'cardCvc',
    ]);
    ['number', 'expiry', 'cvc'].forEach((key, i) => {
      const place = container.querySelector(`[data-card-field="${key}"]`);
      expect(place).toBeInTheDocument();
      expect(stripe.created[i].mount).toHaveBeenCalledWith(place);
    });
  });

  it('shows "Payment", then "Credit card" with the name first, and keeps the notes it had', () => {
    const { container } = renderForm();

    const payment = screen.getByRole('heading', { name: 'StripePaymentForm.paymentHeading' });
    const creditCard = screen.getByRole('heading', { name: 'HeroDrop.payment.creditCard' });
    const name = screen.getByRole('textbox', { name: 'StripePaymentForm.billingDetailsNameLabel' });
    const number = container.querySelector('[data-card-field="number"]');
    const billing = screen.getByRole('heading', { name: 'StripePaymentForm.billingDetails' });

    const inOrder = [payment, creditCard, name, number, billing];
    inOrder.slice(1).forEach((element, i) => {
      expect(
        inOrder[i].compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    });

    // The name is asked once
    expect(
      screen.getAllByRole('textbox', { name: 'StripePaymentForm.billingDetailsNameLabel' })
    ).toHaveLength(1);

    expect(screen.getByText('HeroDrop.payment.secureNote')).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'StripePaymentForm.saveAfterOnetimePayment' })
    ).toBeInTheDocument();
    expect(screen.getByText('StripePaymentForm.saveforLaterUseLegalInfo')).toBeInTheDocument();
    expect(screen.getByText('StripePaymentForm.submitConfirmPaymentFinePrint')).toBeInTheDocument();
  });

  it('keeps the pay button off until all three card fields are complete', () => {
    renderForm();
    const [number, expiry, cvc] = stripe.created;
    expect(payButton()).toBeDisabled();

    act(() => number.report('change', { complete: true }));
    act(() => cvc.report('change', { complete: true }));
    expect(payButton()).toBeDisabled();

    act(() => expiry.report('change', { complete: true }));
    expect(payButton()).toBeEnabled();

    // One of them is emptied again
    act(() => cvc.report('change', { complete: false }));
    expect(payButton()).toBeDisabled();
  });

  it("shows the site's own wording of Stripe's message under the box it belongs to", () => {
    const messages = {
      'StripePaymentForm.stripe.validation_error.incomplete_number':
        'Your card number is incomplete.',
    };
    const { container } = renderForm({}, { messages });
    const [number] = stripe.created;
    const error = {
      type: 'validation_error',
      code: 'incomplete_number',
      message: "Stripe's own wording",
    };

    act(() => number.report('change', { complete: false, error }));

    const message = screen.getByText('Your card number is incomplete.');
    const numberBox = container.querySelector('[data-card-field="number"]').parentElement;
    const expiryBox = container.querySelector('[data-card-field="expiry"]').parentElement;
    expect(numberBox.parentElement).toContainElement(message);
    expect(expiryBox.parentElement).not.toContainElement(message);

    act(() => number.report('change', { complete: true }));
    expect(screen.queryByText('Your card number is incomplete.')).not.toBeInTheDocument();
  });

  it('hides the card messages while the payment is being sent', () => {
    const error = { type: 'validation_error', code: 'incomplete_cvc', message: 'Incomplete code.' };
    const { rerender } = renderForm();
    act(() => stripe.created[2].report('change', { complete: false, error }));
    expect(screen.getByText(/incomplete_cvc|Incomplete code\./)).toBeInTheDocument();

    rerender(
      <StripePaymentForm
        formId="TestCheckoutForm"
        onSubmit={jest.fn()}
        onStripeInitialized={jest.fn()}
        stripePublishableKey="pk_test_"
        inProgress={true}
        loadingData={false}
        hasHandledCardPayment={false}
        defaultPaymentMethod={null}
        totalPrice="$10.00"
        locale="en"
        marketplaceName="HeroDrop"
        processName="default-purchase"
        providerDisplayName="Seller"
        checkoutPaymentMethod="card"
        initialValues={initialValues}
      />
    );

    expect(screen.queryByText(/incomplete_cvc|Incomplete code\./)).not.toBeInTheDocument();
  });

  it('hands the card number field on as the card when paying, with no card details', async () => {
    const onSubmit = jest.fn();
    renderForm({ onSubmit });
    allComplete(stripe);

    await userEvent.click(payButton());

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const params = onSubmit.mock.calls[0][0];
    expect(params.card).toBe(stripe.created[0]);
    expect(params.card.type).toBe('cardNumber');
    expect(params.cardPaymentMode).toBe('onetimeCardPayment');
    expect(params.checkoutPaymentMethod).toBe('card');
    expect(params.formId).toBe('TestCheckoutForm');
    expect(params.formValues).toEqual(initialValues);
  });

  it('does not pay while a card field still needs attention', async () => {
    const onSubmit = jest.fn();
    renderForm({ onSubmit });
    act(() => stripe.created[0].report('change', { complete: true }));

    await userEvent.click(payButton());

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('takes the fields off the page when the form goes away', () => {
    const { unmount } = renderForm();

    unmount();

    stripe.created.forEach(field => {
      expect(field.unmount).toHaveBeenCalledTimes(1);
      expect(field.listenerCount('change')).toBe(0);
    });
  });

  describe('with a card saved on the account', () => {
    const newCardButton = container => container.querySelector('button.menuTextReplaceCard');
    const savedCardButton = container => container.querySelector('button.menuText');

    it('asks for no card fields, and the saved card can pay', async () => {
      const onSubmit = jest.fn();
      const { container } = renderForm({ onSubmit, defaultPaymentMethod: savedCard });

      expect(stripe.created).toHaveLength(0);
      expect(cardPlaces(container)).toHaveLength(0);
      expect(payButton()).toBeEnabled();

      await userEvent.click(payButton());

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      const params = onSubmit.mock.calls[0][0];
      expect(params.card).toBeNull();
      expect(params.cardPaymentMode).toBe('defaultCard');
    });

    it('brings fresh fields each time "another card" is chosen, and removes them again', async () => {
      const { container } = renderForm({ defaultPaymentMethod: savedCard });

      // Another card: three new fields, and the button waits for them
      await userEvent.click(newCardButton(container));
      expect(stripe.created.map(field => field.type)).toEqual([
        'cardNumber',
        'cardExpiry',
        'cardCvc',
      ]);
      expect(cardPlaces(container)).toHaveLength(3);
      stripe.created.forEach(field => expect(field.mount).toHaveBeenCalledTimes(1));
      expect(payButton()).toBeDisabled();

      // Back to the saved card: the fields are taken away
      await userEvent.click(savedCardButton(container));
      stripe.created.forEach(field => expect(field.unmount).toHaveBeenCalledTimes(1));
      expect(cardPlaces(container)).toHaveLength(0);
      expect(payButton()).toBeEnabled();

      // Another card again: three more new fields, in the new places
      await userEvent.click(newCardButton(container));
      expect(stripe.created).toHaveLength(6);
      expect(cardPlaces(container)).toHaveLength(3);
      stripe.created.slice(3).forEach((field, i) => {
        expect(field.mount).toHaveBeenCalledWith(cardPlaces(container)[i]);
      });
      expect(payButton()).toBeDisabled();
    });

    it('pays with the new card number field after "another card" is filled in', async () => {
      const onSubmit = jest.fn();
      // Choosing another card copies the shipping address into the billing details, as the
      // form has always done. So this buyer has a shipping address.
      const withShippingAddress = {
        ...initialValues,
        recipientName: 'Test Buyer',
        recipientAddressLine1: '1 Test Street',
        recipientPostal: '00000',
        recipientCity: 'Testville',
        recipientState: 'TX',
        recipientCountry: 'US',
      };
      const { container } = renderForm({
        onSubmit,
        defaultPaymentMethod: savedCard,
        initialValues: withShippingAddress,
      });

      await userEvent.click(newCardButton(container));
      allComplete(stripe);
      await userEvent.click(payButton());

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      const params = onSubmit.mock.calls[0][0];
      expect(params.card).toBe(stripe.created[0]);
      expect(params.cardPaymentMode).toBe('replaceCard');
    });
  });
});
