import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { fakeStripe } from '../../../util/testStripe';

import PaymentMethodsForm from './PaymentMethodsForm';

const { screen, act, waitFor, userEvent } = testingLibrary;

// Everything the form itself asks is filled in, so only the card decides about the button
const initialValues = {
  name: 'Test Buyer',
  addressLine1: '1 Test Street',
  postal: '00000',
  city: 'Testville',
  // A US billing address needs its state (the same dropdown as at checkout)
  state: 'TX',
  country: 'US',
};

const allComplete = stripe =>
  act(() => stripe.created.forEach(field => field.report('change', { complete: true })));

const saveButton = () =>
  screen.getByRole('button', { name: 'PaymentMethodsForm.submitPaymentInfo' });

describe('PaymentMethodsForm with the HeroDrop card fields', () => {
  let stripe;

  beforeEach(() => {
    stripe = fakeStripe();
    window.Stripe = jest.fn(() => stripe);
  });

  afterEach(() => {
    delete window.Stripe;
  });

  const renderForm = props =>
    render(
      <PaymentMethodsForm
        formId="TestPaymentMethodsForm"
        onSubmit={jest.fn()}
        initialValues={initialValues}
        {...props}
      />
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

  it('shows "Credit card", the name first, the secure line, and the notes the page had before', () => {
    const { container } = renderForm();

    expect(
      screen.getByRole('heading', { name: 'HeroDrop.payment.creditCard', level: 2 })
    ).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.payment.secureNote')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.payment.cardAuthorization')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'PaymentMethodsForm.billingDetails' })
    ).toBeInTheDocument();

    const name = screen.getByRole('textbox', {
      name: 'PaymentMethodsForm.billingDetailsNameLabel',
    });
    const number = container.querySelector('[data-card-field="number"]');
    expect(name.compareDocumentPosition(number) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // CapeSwap: the billing address is the same form as at checkout
  it('picks the state of a US billing address from the dropdown, and needs it', () => {
    const { container } = renderForm({ initialValues: { ...initialValues, state: undefined } });
    act(() => stripe.created.forEach(field => field.report('change', { complete: true })));
    expect(saveButton()).toBeDisabled();
    const state = screen.getByRole('combobox', { name: 'HeroDrop.addresses.stateLabel' });
    expect(state).toBe(container.querySelector('select[name="state"]'));
    act(() => {
      testingLibrary.fireEvent.change(state, { target: { value: 'TX' } });
    });
    expect(saveButton()).toBeEnabled();
  });

  it('keeps the save button off until all three card fields are complete', () => {
    renderForm();
    const [number, expiry, cvc] = stripe.created;
    expect(saveButton()).toBeDisabled();

    act(() => number.report('change', { complete: true }));
    act(() => expiry.report('change', { complete: true }));
    expect(saveButton()).toBeDisabled();

    act(() => cvc.report('change', { complete: true }));
    expect(saveButton()).toBeEnabled();

    // One of them is emptied again
    act(() => number.report('change', { complete: false }));
    expect(saveButton()).toBeDisabled();
  });

  it("shows Stripe's message under the box it belongs to, and takes it away when fixed", () => {
    const { container } = renderForm();
    const [, expiry] = stripe.created;
    const error = {
      type: 'validation_error',
      code: 'incomplete_expiry',
      message: 'Your expiration date is incomplete.',
    };

    act(() => expiry.report('change', { complete: false, error }));

    const message = screen.getByText('Your expiration date is incomplete.');
    const expiryBox = container.querySelector('[data-card-field="expiry"]').parentElement;
    expect(expiryBox.parentElement).toContainElement(message);

    act(() => expiry.report('change', { complete: true }));
    expect(screen.queryByText('Your expiration date is incomplete.')).not.toBeInTheDocument();
  });

  it('hands the card number field on as the card when saving, with no card details', async () => {
    const onSubmit = jest.fn();
    renderForm({ onSubmit });
    allComplete(stripe);

    await userEvent.click(saveButton());

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const params = onSubmit.mock.calls[0][0];
    expect(params.stripe).toBe(stripe);
    expect(params.card).toBe(stripe.created[0]);
    expect(params.card.type).toBe('cardNumber');
    expect(params.formId).toBe('TestPaymentMethodsForm');
    expect(params.formValues).toEqual(initialValues);
  });

  it('does not save while a card field still needs attention', async () => {
    const onSubmit = jest.fn();
    renderForm({ onSubmit });
    act(() => stripe.created[0].report('change', { complete: true }));

    await userEvent.click(saveButton());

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
});
