import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { fakeStripe } from '../../../util/testStripe';
import { addressToFormValues } from '../../../util/capeswapAddressBookCore';

import StripePaymentForm from './StripePaymentForm';

const { screen, act, waitFor, userEvent, within } = testingLibrary;

// CapeSwap: a US ZIP code at checkout needs 5 digits (or ZIP+4), the same rule as Account
// settings > Addresses. In tests a message shows as its own name.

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
// Saved at checkout while any ZIP code was taken
const SHORT_ZIP = { ...HOME, id: 'cccc3', line1: '1 Old Rd', postal: '9411' };
// ... and while the state was still optional too
const SHORT_ZIP_STATELESS = { ...SHORT_ZIP, id: 'dddd4', state: '' };

// A full shipping address with a ZIP code that is one digit short
const shippingShortZip = {
  name: 'Bea Buyer',
  recipientName: 'Bea Buyer',
  recipientAddressLine1: '215 Clayton St',
  recipientPostal: '9411',
  recipientCity: 'San Francisco',
  recipientState: 'CA',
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

const shippingZip = container => container.querySelector('input[name="recipientPostal"]');
const billingZip = container => container.querySelector('input[name="postal"]');
const oldPayButton = () =>
  screen.getByRole('button', { name: 'StripePaymentForm.submitPaymentInfo' });
const payButtons = () => screen.getAllByRole('button', { name: 'HeroDrop.checkoutFast.pay' });
const fieldOf = el => el.closest('div');

describe('StripePaymentForm: ZIP code at checkout', () => {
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

  describe('with the faster checkout off', () => {
    it("can't be paid with a short ZIP code, counts it, and Show me goes to it", async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      const { container } = renderForm(
        { onSubmit, initialValues: { ...shippingShortZip, ...billing } },
        { messages: { 'MissingFieldsNote.text': '{count} still need your attention.' } }
      );
      allComplete(stripe);

      // The ZIP code is the one thing wrong
      expect(oldPayButton()).toBeDisabled();
      expect(screen.getByText('1 still need your attention.')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'MissingFieldsNote.showMe' }));
      await waitFor(() => expect(shippingZip(container)).toHaveFocus());
      expect(
        within(fieldOf(shippingZip(container))).getByText('HeroDrop.addresses.zipRequired')
      ).toBeInTheDocument();

      await user.type(shippingZip(container), '7');
      expect(screen.queryByText('1 still need your attention.')).not.toBeInTheDocument();
      expect(oldPayButton()).toBeEnabled();
      await user.click(oldPayButton());
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].formValues.recipientPostal).toBe('94117');
    });

    it.each(['94117', '94117-1234'])('takes "%s"', async zip => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      renderForm({
        onSubmit,
        initialValues: { ...shippingShortZip, ...billing, recipientPostal: zip },
      });
      allComplete(stripe);
      await user.click(oldPayButton());
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].formValues.recipientPostal).toBe(zip);
    });

    it.each(['941171', 'ABCDE', '94117 1234'])('refuses "%s"', zip => {
      renderForm(
        { initialValues: { ...shippingShortZip, ...billing, recipientPostal: zip } },
        { messages: { 'MissingFieldsNote.text': '{count} still need your attention.' } }
      );
      allComplete(stripe);
      expect(oldPayButton()).toBeDisabled();
      expect(screen.getByText('1 still need your attention.')).toBeInTheDocument();
    });
  });

  describe('with the faster checkout on', () => {
    it('a Pay press with a short ZIP code says so under it, goes there and sends nothing', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      const { container } = renderForm({
        fast: fastOf(),
        onSubmit,
        initialValues: { ...shippingShortZip, sameAddressCheckbox: ['sameAddress'] },
      });
      allComplete(stripe);

      await user.click(payButtons()[0]);
      expect(onSubmit).not.toHaveBeenCalled();
      expect(
        within(fieldOf(shippingZip(container))).getByText('HeroDrop.addresses.zipRequired')
      ).toBeInTheDocument();
      await waitFor(() => expect(shippingZip(container)).toHaveFocus());

      await user.type(shippingZip(container), '7');
      await user.click(payButtons()[0]);
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].formValues).toMatchObject({
        recipientPostal: '94117',
        // ... and it is the billing address of the new card too
        postal: '94117',
      });
    });

    it('shows the fields of a saved address with a short ZIP code, to fix it', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      const { container } = renderForm({
        fast: fastOf({ addressBook: [SHORT_ZIP, HOME], initialAddressId: SHORT_ZIP.id }),
        onSubmit,
        initialValues: {
          name: 'Bea Buyer',
          ...addressToFormValues(SHORT_ZIP),
          sameAddressCheckbox: ['sameAddress'],
        },
      });
      expect(screen.getByText('HeroDrop.checkout.address.fixZip')).toBeInTheDocument();
      expect(shippingZip(container)).toBeVisible();
      expect(shippingZip(container)).toHaveValue('9411');
      expect(container.querySelector('input[name="recipientAddressLine1"]')).toHaveValue(
        '1 Old Rd'
      );

      allComplete(stripe);
      await user.click(payButtons()[0]);
      expect(onSubmit).not.toHaveBeenCalled();
      await waitFor(() => expect(shippingZip(container)).toHaveFocus());

      await user.clear(shippingZip(container));
      await user.type(shippingZip(container), '94117');
      await user.click(payButtons()[0]);
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].formValues).toMatchObject({
        recipientAddressLine1: '1 Old Rd',
        recipientPostal: '94117',
      });
    });

    it('asks for both when a saved address has no state and a short ZIP code', () => {
      renderForm({
        fast: fastOf({
          addressBook: [SHORT_ZIP_STATELESS],
          initialAddressId: SHORT_ZIP_STATELESS.id,
        }),
        initialValues: {
          name: 'Bea Buyer',
          ...addressToFormValues(SHORT_ZIP_STATELESS),
          sameAddressCheckbox: ['sameAddress'],
        },
      });
      expect(screen.getByText('HeroDrop.checkout.address.fixStateAndZip')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkout.address.pickState')).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkout.address.fixZip')).not.toBeInTheDocument();
    });

    it('a saved address with a 5-digit ZIP code shows no fix note', () => {
      renderForm({
        fast: fastOf({ addressBook: [HOME, WORK], initialAddressId: HOME.id }),
        initialValues: {
          name: 'Bea Buyer',
          ...addressToFormValues(HOME),
          sameAddressCheckbox: ['sameAddress'],
        },
      });
      expect(screen.getByText('San Francisco, CA 94117')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkout.address.fixZip')).not.toBeInTheDocument();
    });

    it('the separate billing address needs a 5-digit ZIP code while it is in the US', async () => {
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
      await user.type(container.querySelector('input[name="addressLine1"]'), '1 Bill St');
      await user.type(billingZip(container), '6060');
      await user.type(container.querySelector('input[name="city"]'), 'Chicago');
      await user.selectOptions(container.querySelector('select[name="state"]'), 'IL');
      await user.selectOptions(container.querySelector('select[name="country"]'), 'US');
      allComplete(stripe);

      await user.click(payButtons()[0]);
      expect(onSubmit).not.toHaveBeenCalled();
      expect(
        within(fieldOf(billingZip(container))).getByText('HeroDrop.addresses.zipRequired')
      ).toBeVisible();

      await user.type(billingZip(container), '1');
      await user.click(payButtons()[0]);
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].formValues).toMatchObject({
        postal: '60601',
        country: 'US',
        // The shipping address keeps its own
        recipientPostal: '94117',
      });
    });
  });
});
