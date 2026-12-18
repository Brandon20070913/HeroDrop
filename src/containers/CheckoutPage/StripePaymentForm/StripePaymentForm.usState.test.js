import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { fakeStripe } from '../../../util/testStripe';
import { US_STATES } from '../../../util/capeswapUsStates';
import { addressToFormValues } from '../../../util/capeswapAddressBookCore';
import { getShippingDetailsMaybe } from '../CheckoutPageTransactionHelpers';

import StripePaymentForm from './StripePaymentForm';

const { screen, act, waitFor, userEvent, within } = testingLibrary;

// CapeSwap: State at checkout is required, and is picked from the same dropdown and list of
// states as Account settings > Addresses. In tests a message shows as its own name.

const HOME = {
  id: 'aaaa1',
  name: 'Bea Buyer',
  phone: '',
  line1: '215 Clayton St',
  line2: '',
  postal: '94117',
  city: 'San Francisco',
  state: 'CA',
  country: 'US',
  isDefault: true,
};
// Saved before the dropdown: the state written out in full
const WORK = {
  ...HOME,
  id: 'bbbb2',
  line1: '350 5th Ave',
  postal: '10118',
  city: 'New York',
  state: 'New York',
  isDefault: false,
};
// Saved at checkout while the state was still optional
const NO_STATE = { ...HOME, id: 'cccc3', line1: '1 Old Rd', state: '' };

// Everything but the state
const shippingWithoutState = {
  name: 'Bea Buyer',
  recipientName: 'Bea Buyer',
  recipientAddressLine1: '215 Clayton St',
  recipientPostal: '94117',
  recipientCity: 'San Francisco',
  recipientCountry: 'US',
};
// The billing address of the template's form (faster checkout off)
const billing = {
  addressLine1: '215 Clayton St',
  postal: '94117',
  city: 'San Francisco',
  state: 'CA',
  country: 'US',
};

const fastOf = more => ({
  addressBook: [],
  initialAddressId: null,
  reviewMode: false,
  lockedAddress: null,
  addressSignal: 0,
  cardSignal: 0,
  accountName: 'Bea Buyer',
  onlyCountry: 'US',
  onChangeAddressBook: jest.fn(() => Promise.resolve({ ok: true })),
  onCheckAddress: jest.fn(() => Promise.resolve({ checked: false })),
  ...more,
});

const allComplete = stripe =>
  act(() => stripe.created.forEach(field => field.report('change', { complete: true })));

const shippingState = container => container.querySelector('select[name="recipientState"]');
const billingState = container => container.querySelector('[name="state"]');
const oldPayButton = () =>
  screen.getByRole('button', { name: 'StripePaymentForm.submitPaymentInfo' });
const payButtons = () => screen.getAllByRole('button', { name: 'HeroDrop.checkoutFast.pay' });
const fieldOf = el => el.closest('div');

describe('StripePaymentForm: State at checkout', () => {
  let stripe;
  const realScroll = window.HTMLElement.prototype.scrollIntoView;
  const realRects = window.HTMLElement.prototype.getClientRects;

  beforeAll(() => {
    // jsdom has no layout: every field counts as on the page
    window.HTMLElement.prototype.scrollIntoView = jest.fn();
    window.HTMLElement.prototype.getClientRects = () => [{ width: 100, height: 40 }];
  });

  afterAll(() => {
    window.HTMLElement.prototype.scrollIntoView = realScroll;
    window.HTMLElement.prototype.getClientRects = realRects;
  });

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
        initialValues={{ name: 'Bea Buyer', recipientName: 'Bea Buyer' }}
        {...props}
      />,
      options
    );

  it('is a required dropdown of the Addresses list, and keeps the autofill hint', () => {
    const { container } = renderForm();
    const state = shippingState(container);
    expect(state).toBe(
      screen.getAllByRole('combobox', { name: 'HeroDrop.addresses.stateLabel' })[0]
    );
    expect(state).toHaveAttribute('autocomplete', 'shipping address-level1');
    expect(state).toHaveAttribute('id', 'TestCheckoutForm.recipientState');
    const options = Array.from(state.options);
    expect(options[0]).toHaveTextContent('HeroDrop.addresses.statePlaceholder');
    expect(options.slice(1).map(o => [o.value, o.textContent])).toEqual(
      US_STATES.map(s => [s.code, s.name])
    );
    // No free text box for the state any more, and no "optional"
    expect(container.querySelector('input[name="recipientState"]')).not.toBeInTheDocument();
    expect(screen.queryByText(/ShippingDetails\.stateLabel/)).not.toBeInTheDocument();
  });

  describe('with the faster checkout off', () => {
    it("can't be paid without it, counts it in the attention line, and Show me goes to it", async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      const { container } = renderForm(
        { onSubmit, initialValues: { ...shippingWithoutState, ...billing } },
        { messages: { 'MissingFieldsNote.text': '{count} still need your attention.' } }
      );
      allComplete(stripe);

      // The state is the one thing missing
      expect(oldPayButton()).toBeDisabled();
      expect(screen.getByText('1 still need your attention.')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'MissingFieldsNote.showMe' }));
      await waitFor(() => expect(shippingState(container)).toHaveFocus());
      expect(
        within(fieldOf(shippingState(container))).getByText('HeroDrop.addresses.stateRequired')
      ).toBeInTheDocument();

      await user.selectOptions(shippingState(container), 'CA');
      expect(screen.queryByText('1 still need your attention.')).not.toBeInTheDocument();
      expect(oldPayButton()).toBeEnabled();
      await user.click(oldPayButton());
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].formValues.recipientState).toBe('CA');
    });

    it.each(['CA', 'ca', 'California', ' california '])(
      'picks California for "%s" from autofill',
      async value => {
        const user = userEvent.setup();
        const onSubmit = jest.fn();
        const { container } = renderForm({
          onSubmit,
          initialValues: { ...shippingWithoutState, ...billing, recipientState: value },
        });
        expect(shippingState(container)).toHaveValue('CA');
        expect(shippingState(container).selectedOptions[0]).toHaveTextContent('California');
        allComplete(stripe);
        await user.click(oldPayButton());
        expect(onSubmit.mock.calls[0][0].formValues.recipientState).toBe('CA');
      }
    );
  });

  describe('with the faster checkout on', () => {
    it('a Pay press without it says so under the State field, goes there and sends nothing', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      const { container } = renderForm(
        {
          fast: fastOf(),
          onSubmit,
          initialValues: { ...shippingWithoutState, sameAddressCheckbox: ['sameAddress'] },
        },
        { messages: { 'MissingFieldsNote.text': '{count} still need your attention.' } }
      );
      allComplete(stripe);
      expect(screen.getByText('1 still need your attention.')).toBeInTheDocument();

      await user.click(payButtons()[0]);
      expect(onSubmit).not.toHaveBeenCalled();
      expect(
        within(fieldOf(shippingState(container))).getByText('HeroDrop.addresses.stateRequired')
      ).toBeInTheDocument();
      await waitFor(() => expect(shippingState(container)).toHaveFocus());

      await user.selectOptions(shippingState(container), 'WA');
      await user.click(payButtons()[0]);
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].formValues).toMatchObject({
        recipientState: 'WA',
        // ... and it is the billing address of the new card too
        state: 'WA',
      });
    });

    it('is filled by a saved address, also an older one with the full name', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      const { container } = renderForm({
        fast: fastOf({ addressBook: [HOME, WORK], initialAddressId: HOME.id }),
        onSubmit,
        initialValues: {
          name: 'Bea Buyer',
          ...addressToFormValues(HOME),
          sameAddressCheckbox: ['sameAddress'],
        },
      });
      expect(shippingState(container)).toHaveValue('CA');
      expect(screen.getByText('San Francisco, CA 94117')).toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: 'HeroDrop.checkoutFast.address.useDifferent' })
      );
      await user.click(container.querySelector(`input[id="TestCheckoutForm.savedAddress.bbbb2"]`));
      expect(shippingState(container)).toHaveValue('NY');

      allComplete(stripe);
      await user.click(payButtons()[0]);
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].formValues).toMatchObject({
        recipientAddressLine1: '350 5th Ave',
        recipientState: 'NY',
      });
    });

    it('shows the fields of a saved address without a state, so the buyer picks one', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      const { container } = renderForm({
        fast: fastOf({ addressBook: [NO_STATE, HOME], initialAddressId: NO_STATE.id }),
        onSubmit,
        initialValues: {
          name: 'Bea Buyer',
          ...addressToFormValues(NO_STATE),
          sameAddressCheckbox: ['sameAddress'],
        },
      });
      expect(screen.getByText('HeroDrop.checkout.address.pickState')).toBeInTheDocument();
      expect(shippingState(container)).toBeVisible();
      expect(shippingState(container)).toHaveValue('');
      expect(container.querySelector('input[name="recipientAddressLine1"]')).toHaveValue(
        '1 Old Rd'
      );
      // It is in the book already: no "Save this address"
      expect(
        screen.queryByRole('checkbox', { name: 'HeroDrop.checkoutFast.address.save' })
      ).not.toBeInTheDocument();

      allComplete(stripe);
      await user.click(payButtons()[0]);
      expect(onSubmit).not.toHaveBeenCalled();
      await waitFor(() => expect(shippingState(container)).toHaveFocus());

      await user.selectOptions(shippingState(container), 'CA');
      await user.click(payButtons()[0]);
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].formValues).toMatchObject({
        recipientAddressLine1: '1 Old Rd',
        recipientState: 'CA',
      });
    });

    it('the separate billing address needs a state from the same list while it is in the US', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      const { container } = renderForm({
        fast: fastOf(),
        onSubmit,
        initialValues: {
          name: 'Bea Buyer',
          ...addressToFormValues(HOME),
          sameAddressCheckbox: ['sameAddress'],
        },
      });
      await user.click(
        screen.getByRole('checkbox', { name: 'StripePaymentForm.sameBillingAndShippingAddress' })
      );
      const billingForm = fieldOf(container.querySelector('input[name="addressLine1"]'))
        .parentElement.parentElement;
      // The words of the Addresses page, and the US state dropdown while no country is picked
      within(billingForm).getByRole('textbox', { name: 'HeroDrop.addresses.line1Label' });
      within(billingForm).getByRole('textbox', { name: 'HeroDrop.addresses.zipLabel' });
      const state = within(billingForm).getByRole('combobox', {
        name: 'HeroDrop.addresses.stateLabel',
      });
      expect(state).toBe(billingState(container));
      expect(state).toHaveAttribute('autocomplete', 'billing address-level1');
      expect(
        Array.from(state.options)
          .slice(1)
          .map(o => o.value)
      ).toEqual(US_STATES.map(s => s.code));

      await user.type(container.querySelector('input[name="addressLine1"]'), '1 Bill St');
      await user.type(container.querySelector('input[name="postal"]'), '60601');
      await user.type(container.querySelector('input[name="city"]'), 'Chicago');
      await user.selectOptions(container.querySelector('select[name="country"]'), 'US');
      allComplete(stripe);

      await user.click(payButtons()[0]);
      expect(onSubmit).not.toHaveBeenCalled();
      expect(within(fieldOf(state)).getByText('HeroDrop.addresses.stateRequired')).toBeVisible();

      await user.selectOptions(billingState(container), 'Illinois');
      await user.click(payButtons()[0]);
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].formValues).toMatchObject({
        addressLine1: '1 Bill St',
        state: 'IL',
        country: 'US',
        // The shipping address keeps its own
        recipientState: 'CA',
      });
    });

    it('the billing address in another country keeps a free text state that may stay empty', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      const { container } = renderForm({
        fast: fastOf(),
        onSubmit,
        initialValues: {
          name: 'Bea Buyer',
          ...addressToFormValues(HOME),
          sameAddressCheckbox: ['sameAddress'],
        },
      });
      await user.click(
        screen.getByRole('checkbox', { name: 'StripePaymentForm.sameBillingAndShippingAddress' })
      );
      await user.type(container.querySelector('input[name="addressLine1"]'), '1 King St W');
      await user.type(container.querySelector('input[name="postal"]'), 'M5H 1A1');
      await user.type(container.querySelector('input[name="city"]'), 'Toronto');
      // A card from Canada
      await user.selectOptions(container.querySelector('select[name="country"]'), 'CA');

      expect(billingState(container).tagName).toBe('INPUT');
      expect(
        screen.getByRole('textbox', { name: 'StripePaymentAddress.stateLabel' })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('textbox', { name: 'StripePaymentAddress.postalCodeLabel' })
      ).toBeInTheDocument();

      allComplete(stripe);
      await user.click(payButtons()[0]);
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].formValues).toMatchObject({
        city: 'Toronto',
        country: 'CA',
        recipientState: 'CA',
      });
      expect(onSubmit.mock.calls[0][0].formValues.state).toBeUndefined();
    });
  });
});

describe('the state saved into the order', () => {
  const values = {
    recipientName: 'Bea Buyer',
    recipientAddressLine1: '215 Clayton St',
    recipientPostal: '94117',
    recipientCity: 'San Francisco',
    recipientCountry: 'US',
  };

  it('is the two-letter code of a US state', () => {
    expect(
      getShippingDetailsMaybe({ ...values, recipientState: 'CA' }).shippingDetails.address.state
    ).toBe('CA');
    expect(
      getShippingDetailsMaybe({ ...values, recipientState: 'california' }).shippingDetails.address
        .state
    ).toBe('CA');
  });

  it('keeps the address the order is shipped to whole', () => {
    expect(getShippingDetailsMaybe({ ...values, recipientState: 'NY' })).toEqual({
      shippingDetails: {
        name: 'Bea Buyer',
        phoneNumber: undefined,
        address: {
          city: 'San Francisco',
          country: 'US',
          line1: '215 Clayton St',
          line2: undefined,
          postalCode: '94117',
          state: 'NY',
        },
      },
    });
  });
});
