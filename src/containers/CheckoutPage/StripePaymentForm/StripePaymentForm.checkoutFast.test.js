import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { fakeStripe } from '../../../util/testStripe';

import StripePaymentForm from './StripePaymentForm';

const { screen, act, waitFor, userEvent, within } = testingLibrary;

// CapeSwap faster checkout (Build 1, CHECKOUT_FAST): the payment form with the switch on.
// In tests a message shows as its own name, so 'HeroDrop.checkoutFast.pay' is "Pay $10.00".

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
const WORK = { ...HOME, id: 'bbbb2', line1: '1 Market St', postal: '94105', isDefault: false };

const homeValues = {
  recipientName: 'Bea Buyer',
  recipientAddressLine1: '215 Clayton St',
  recipientPostal: '94117',
  recipientCity: 'San Francisco',
  recipientState: 'CA',
  recipientCountry: 'US',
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

const payButtons = () => screen.getAllByRole('button', { name: 'HeroDrop.checkoutFast.pay' });

describe('StripePaymentForm with faster checkout', () => {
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
        marketplaceName="HeroDrop"
        processName="default-purchase"
        providerDisplayName="Seller"
        checkoutPaymentMethod="card"
        initialValues={{
          name: 'Bea Buyer',
          recipientName: 'Bea Buyer',
          sameAddressCheckbox: ['sameAddress'],
        }}
        {...props}
      />
    );

  describe('while the switch is off', () => {
    it('is the form it was: the old button, off until everything is filled in, no bottom bar', () => {
      const { container } = renderForm();
      const button = screen.getByRole('button', { name: 'StripePaymentForm.submitPaymentInfo' });
      expect(button).toBeDisabled();
      expect(screen.queryByText('HeroDrop.checkoutFast.total')).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkoutFast.pay')).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkoutFast.address.save')).not.toBeInTheDocument();
      expect(container.querySelector('input[name="recipientAddressLine1"]')).toBeInTheDocument();
    });
  });

  describe('the button and the bar', () => {
    it('says "Pay" with the total, in the form and in the bar at the bottom', () => {
      renderForm({ fast: fastOf() });
      // One in the form (wide screens) and one in the bar (phones)
      expect(payButtons()).toHaveLength(2);
      payButtons().forEach(button => expect(button).toBeEnabled());
      expect(screen.getByText('HeroDrop.checkoutFast.total')).toBeInTheDocument();
      expect(screen.getAllByText('$10.00').length).toBeGreaterThan(0);
      expect(
        screen.queryByRole('button', { name: 'StripePaymentForm.submitPaymentInfo' })
      ).not.toBeInTheDocument();
    });

    it('waits for the total', () => {
      renderForm({ fast: fastOf(), totalPrice: null });
      const buttons = screen.getAllByRole('button', { name: 'HeroDrop.checkoutFast.payNoTotal' });
      expect(buttons).toHaveLength(2);
      buttons.forEach(button => expect(button).toBeDisabled());
    });

    it('is off while a payment is being sent, so a second press does nothing', () => {
      const onSubmit = jest.fn();
      renderForm({ fast: fastOf(), inProgress: true, onSubmit, initialValues: homeValues });
      screen
        .getAllByRole('button')
        .filter(button => button.type === 'submit')
        .forEach(button => expect(button).toBeDisabled());
    });
  });

  describe('a press with things missing', () => {
    it('shows each message under its own field and sends nothing', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      renderForm({ fast: fastOf(), onSubmit });

      expect(screen.queryByText('HeroDrop.addresses.line1Required')).not.toBeInTheDocument();
      await user.click(payButtons()[0]);

      const line1 = screen.getByRole('textbox', { name: 'HeroDrop.addresses.line1Label' });
      const line1Field = line1.closest('div');
      expect(within(line1Field).getByText('HeroDrop.addresses.line1Required')).toBeVisible();
      expect(screen.getByText('HeroDrop.addresses.zipRequired')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.addresses.cityRequired')).toBeInTheDocument();
      // The card fields say which of them is still needed
      expect(screen.getByText('HeroDrop.checkoutFast.card.number')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.checkoutFast.card.expiry')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.checkoutFast.card.cvc')).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('asks only for the card when the address is complete', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      renderForm({
        fast: fastOf(),
        onSubmit,
        initialValues: { name: 'Bea Buyer', ...homeValues, sameAddressCheckbox: ['sameAddress'] },
      });

      await user.click(payButtons()[0]);
      expect(screen.getByText('HeroDrop.checkoutFast.card.number')).toBeInTheDocument();
      expect(stripe.created[0].focus).toHaveBeenCalled();
      expect(onSubmit).not.toHaveBeenCalled();

      // The message under a card field goes when that field is filled in
      act(() => stripe.created[0].report('change', { complete: true }));
      expect(screen.queryByText('HeroDrop.checkoutFast.card.number')).not.toBeInTheDocument();
      expect(screen.getByText('HeroDrop.checkoutFast.card.expiry')).toBeInTheDocument();
    });
  });

  describe('billing address', () => {
    it('is not asked a second time while "same as shipping" is ticked', async () => {
      const user = userEvent.setup();
      const { container } = renderForm({ fast: fastOf() });
      expect(container.querySelector('input[name="addressLine1"]')).not.toBeInTheDocument();

      await user.click(
        screen.getByRole('checkbox', { name: 'StripePaymentForm.sameBillingAndShippingAddress' })
      );
      expect(container.querySelector('input[name="addressLine1"]')).toBeInTheDocument();
    });

    it('sends the shipping address as the billing address of a new card', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      renderForm({
        fast: fastOf(),
        onSubmit,
        initialValues: { name: 'Bea Buyer', ...homeValues, sameAddressCheckbox: ['sameAddress'] },
      });
      allComplete(stripe);
      await user.click(payButtons()[0]);

      expect(onSubmit).toHaveBeenCalledTimes(1);
      const sent = onSubmit.mock.calls[0][0];
      expect(sent.cardPaymentMode).toBe('onetimeCardPayment');
      expect(sent.formValues).toMatchObject({
        name: 'Bea Buyer',
        recipientAddressLine1: '215 Clayton St',
        addressLine1: '215 Clayton St',
        postal: '94117',
        city: 'San Francisco',
        state: 'CA',
        country: 'US',
      });
    });
  });

  describe('the address book', () => {
    it('offers "Save this address", ticked, on a first purchase', () => {
      renderForm({
        fast: fastOf(),
        initialValues: {
          name: 'Bea Buyer',
          recipientName: 'Bea Buyer',
          sameAddressCheckbox: ['sameAddress'],
          capeswapSaveAddress: ['save'],
        },
      });
      expect(
        screen.getByRole('checkbox', { name: 'HeroDrop.checkoutFast.address.save' })
      ).toBeChecked();
      expect(screen.getByText('HeroDrop.checkoutFast.address.saveNote')).toBeInTheDocument();
    });

    it('shows the saved address in place of the fields, with "Use a different address"', () => {
      const { container } = renderForm({
        fast: fastOf({ addressBook: [HOME, WORK], initialAddressId: 'aaaa1' }),
        initialValues: { name: 'Bea Buyer', ...homeValues, sameAddressCheckbox: ['sameAddress'] },
      });
      expect(screen.getByText('215 Clayton St')).toBeVisible();
      expect(screen.getByText('San Francisco, CA 94117')).toBeVisible();
      expect(
        screen.getByRole('button', { name: 'HeroDrop.checkoutFast.address.useDifferent' })
      ).toBeInTheDocument();
      // The fields stay in the form, off the page, and carry the address to the order
      const line1 = container.querySelector('input[name="recipientAddressLine1"]');
      expect(line1).toHaveValue('215 Clayton St');
      expect(line1.closest('[hidden]')).toBeInTheDocument();
      expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    });

    it('lets the buyer pick another saved address, or type a new one', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      const { container } = renderForm({
        fast: fastOf({ addressBook: [HOME, WORK], initialAddressId: 'aaaa1' }),
        onSubmit,
        initialValues: { name: 'Bea Buyer', ...homeValues, sameAddressCheckbox: ['sameAddress'] },
      });
      await user.click(
        screen.getByRole('button', { name: 'HeroDrop.checkoutFast.address.useDifferent' })
      );

      const radios = screen.getAllByRole('radio');
      expect(radios).toHaveLength(3);
      expect(radios[0]).toBeChecked();
      expect(screen.getByText('HeroDrop.checkoutFast.address.default')).toBeInTheDocument();

      // The other saved address
      await user.click(radios[1]);
      const line1 = container.querySelector('input[name="recipientAddressLine1"]');
      expect(line1).toHaveValue('1 Market St');
      expect(container.querySelector('input[name="recipientPostal"]')).toHaveValue('94105');
      expect(line1.closest('[hidden]')).toBeInTheDocument();

      // A new address: empty fields with the buyer's own name, and "Save this address"
      await user.click(screen.getByRole('radio', { name: 'HeroDrop.checkoutFast.address.new' }));
      expect(line1.closest('[hidden]')).not.toBeInTheDocument();
      expect(line1).toHaveValue('');
      expect(container.querySelector('input[name="recipientName"]')).toHaveValue('Bea Buyer');
      expect(container.querySelector('select[name="recipientCountry"]')).toHaveValue('US');
      expect(
        screen.getByRole('checkbox', { name: 'HeroDrop.checkoutFast.address.save' })
      ).not.toBeChecked();

      // Back to a saved one, and the order gets that address
      await user.click(screen.getAllByRole('radio')[1]);
      allComplete(stripe);
      await user.click(payButtons()[0]);
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].formValues).toMatchObject({
        recipientAddressLine1: '1 Market St',
        recipientPostal: '94105',
      });
    });

    it('makes another address the default, and removes one after asking', async () => {
      const user = userEvent.setup();
      const onChangeAddressBook = jest.fn(change => Promise.resolve(change([HOME, WORK])));
      renderForm({
        fast: fastOf({
          addressBook: [HOME, WORK],
          initialAddressId: 'aaaa1',
          onChangeAddressBook,
        }),
        initialValues: { name: 'Bea Buyer', ...homeValues, sameAddressCheckbox: ['sameAddress'] },
      });
      await user.click(
        screen.getByRole('button', { name: 'HeroDrop.checkoutFast.address.useDifferent' })
      );

      // Only the address that is not the default can be made the default
      const makeDefault = screen.getAllByRole('button', {
        name: 'HeroDrop.checkoutFast.address.makeDefaultLabel',
      });
      expect(makeDefault).toHaveLength(1);
      await user.click(makeDefault[0]);
      expect(onChangeAddressBook).toHaveBeenCalledTimes(1);
      const afterDefault = await onChangeAddressBook.mock.results[0].value;
      expect(afterDefault.book.map(a => a.isDefault)).toEqual([false, true]);

      // Remove asks first
      await user.click(
        screen.getAllByRole('button', { name: 'HeroDrop.checkoutFast.address.removeLabel' })[1]
      );
      expect(screen.getByText('HeroDrop.checkoutFast.address.removeAsk')).toBeInTheDocument();
      expect(onChangeAddressBook).toHaveBeenCalledTimes(1);
      await user.click(
        screen.getByRole('button', { name: 'HeroDrop.checkoutFast.address.removeYes' })
      );
      expect(onChangeAddressBook).toHaveBeenCalledTimes(2);
      const afterRemove = await onChangeAddressBook.mock.results[1].value;
      expect(afterRemove.book.map(a => a.id)).toEqual(['aaaa1']);
      // The keyboard goes on from the chosen address, not from the top of the page
      await waitFor(() => expect(document.activeElement).toHaveAttribute('type', 'radio'));
    });

    it('says so when a change to the address book could not be saved', async () => {
      const user = userEvent.setup();
      renderForm({
        fast: fastOf({
          addressBook: [HOME, WORK],
          initialAddressId: 'aaaa1',
          onChangeAddressBook: jest.fn(() => Promise.resolve({ ok: false, reason: 'save' })),
        }),
        initialValues: { name: 'Bea Buyer', ...homeValues, sameAddressCheckbox: ['sameAddress'] },
      });
      await user.click(
        screen.getByRole('button', { name: 'HeroDrop.checkoutFast.address.useDifferent' })
      );
      await user.click(
        screen.getByRole('button', { name: 'HeroDrop.checkoutFast.address.makeDefaultLabel' })
      );
      await waitFor(() =>
        expect(screen.getByText('HeroDrop.checkoutFast.address.bookProblem')).toBeInTheDocument()
      );
    });

    it('cannot pick a saved address the item does not ship to', async () => {
      const user = userEvent.setup();
      const abroad = { ...WORK, country: 'CA', state: 'ON', city: 'Toronto', postal: 'M5V 2T6' };
      renderForm({
        fast: fastOf({ addressBook: [HOME, abroad], initialAddressId: 'aaaa1' }),
        shipsTo: 'us-only',
        initialValues: { name: 'Bea Buyer', ...homeValues, sameAddressCheckbox: ['sameAddress'] },
      });
      await user.click(
        screen.getByRole('button', { name: 'HeroDrop.checkoutFast.address.useDifferent' })
      );
      expect(screen.getAllByRole('radio')[1]).toBeDisabled();
      expect(screen.getByText('HeroDrop.checkoutFast.address.notShipped')).toBeInTheDocument();
    });

    it('only shows the address of an order that was already started', () => {
      const { container } = renderForm({
        // After the order was started the page no longer asks for the address
        askShippingDetails: false,
        fast: fastOf({ addressBook: [HOME, WORK], lockedAddress: HOME }),
        initialValues: { name: 'Bea Buyer', sameAddressCheckbox: ['sameAddress'] },
      });
      expect(screen.getByRole('heading', { name: 'ShippingDetails.title' })).toBeInTheDocument();
      expect(screen.getByText('215 Clayton St')).toBeVisible();
      expect(screen.getByText('HeroDrop.checkoutFast.address.locked')).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'HeroDrop.checkoutFast.address.useDifferent' })
      ).not.toBeInTheDocument();
      expect(screen.queryByRole('radio')).not.toBeInTheDocument();
      expect(
        container.querySelector('input[name="recipientAddressLine1"]')
      ).not.toBeInTheDocument();
    });

    it('still uses that address as the billing address when the buyer tries another card', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      const { container } = renderForm({
        askShippingDetails: false,
        fast: fastOf({ lockedAddress: HOME }),
        onSubmit,
        initialValues: { name: 'Bea Buyer', sameAddressCheckbox: ['sameAddress'] },
      });
      // "Same as shipping" is still offered and ticked, so the billing address is not asked
      expect(
        screen.getByRole('checkbox', { name: 'StripePaymentForm.sameBillingAndShippingAddress' })
      ).toBeChecked();
      expect(container.querySelector('input[name="addressLine1"]')).not.toBeInTheDocument();

      allComplete(stripe);
      await user.click(payButtons()[0]);
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].formValues).toMatchObject({
        addressLine1: '215 Clayton St',
        postal: '94117',
        city: 'San Francisco',
        state: 'CA',
        country: 'US',
      });
    });
  });

  describe('the address check', () => {
    const typeAddress = async user => {
      await user.type(
        screen.getByRole('textbox', { name: 'HeroDrop.addresses.line1Label' }),
        '215 claytn st'
      );
      await user.type(
        screen.getByRole('textbox', { name: 'HeroDrop.addresses.zipLabel' }),
        '94118'
      );
      await user.type(
        screen.getByRole('textbox', { name: 'HeroDrop.addresses.cityLabel' }),
        'San Francisco'
      );
      await user.selectOptions(
        screen.getByRole('combobox', { name: 'HeroDrop.addresses.stateLabel' }),
        'CA'
      );
      // Leave the address fields
      await user.click(
        screen.getByRole('textbox', { name: 'StripePaymentForm.billingDetailsNameLabel' })
      );
    };
    const suggestion = {
      line1: '215 CLAYTON ST',
      line2: '',
      city: 'SAN FRANCISCO',
      state: 'CA',
      postal: '94117-1913',
    };

    it('asks once the buyer leaves the fields, and fills in the corrected address when chosen', async () => {
      const user = userEvent.setup();
      const onCheckAddress = jest.fn(() =>
        Promise.resolve({ checked: true, valid: true, suggestion })
      );
      const { container } = renderForm({
        fast: fastOf({ onCheckAddress }),
        initialValues: {
          name: 'Bea Buyer',
          recipientName: 'Bea Buyer',
          recipientCountry: 'US',
          sameAddressCheckbox: ['sameAddress'],
        },
      });
      await typeAddress(user);

      expect(onCheckAddress).toHaveBeenCalledTimes(1);
      expect(onCheckAddress.mock.calls[0][0]).toMatchObject({
        line1: '215 claytn st',
        postal: '94118',
        country: 'US',
      });
      await waitFor(() =>
        expect(screen.getByText('HeroDrop.checkoutFast.address.suggestTitle')).toBeInTheDocument()
      );
      expect(screen.getByText('215 CLAYTON ST')).toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: 'HeroDrop.checkoutFast.address.suggestUse' })
      );
      expect(container.querySelector('input[name="recipientAddressLine1"]')).toHaveValue(
        '215 CLAYTON ST'
      );
      expect(container.querySelector('input[name="recipientPostal"]')).toHaveValue('94117-1913');
      expect(container.querySelector('select[name="recipientState"]')).toHaveValue('CA');
      expect(
        screen.queryByText('HeroDrop.checkoutFast.address.suggestTitle')
      ).not.toBeInTheDocument();
      // The carrier's own writing is not checked a second time
      expect(onCheckAddress).toHaveBeenCalledTimes(1);
    });

    it('holds the first Pay press while the question is open, then lets the buyer keep theirs', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      renderForm({
        fast: fastOf({
          onCheckAddress: jest.fn(() =>
            Promise.resolve({ checked: true, valid: true, suggestion })
          ),
        }),
        onSubmit,
        initialValues: {
          name: 'Bea Buyer',
          recipientName: 'Bea Buyer',
          recipientCountry: 'US',
          sameAddressCheckbox: ['sameAddress'],
        },
      });
      await typeAddress(user);
      await waitFor(() =>
        expect(screen.getByText('HeroDrop.checkoutFast.address.suggestTitle')).toBeInTheDocument()
      );
      allComplete(stripe);

      await user.click(payButtons()[0]);
      expect(onSubmit).not.toHaveBeenCalled();
      expect(screen.getByText('HeroDrop.checkoutFast.address.suggestPick')).toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: 'HeroDrop.checkoutFast.address.suggestKeep' })
      );
      await user.click(payButtons()[0]);
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].formValues.recipientAddressLine1).toBe('215 claytn st');
    });

    it('says when the address was not found, and never stops the order', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      renderForm({
        fast: fastOf({
          onCheckAddress: jest.fn(() =>
            Promise.resolve({ checked: true, valid: false, suggestion: null })
          ),
        }),
        onSubmit,
        initialValues: {
          name: 'Bea Buyer',
          recipientName: 'Bea Buyer',
          recipientCountry: 'US',
          sameAddressCheckbox: ['sameAddress'],
        },
      });
      await typeAddress(user);
      await waitFor(() =>
        expect(screen.getByText('HeroDrop.checkoutFast.address.unknown')).toBeInTheDocument()
      );
      allComplete(stripe);
      await user.click(payButtons()[0]);
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    it('is quiet when there was no check', async () => {
      const user = userEvent.setup();
      renderForm({
        fast: fastOf(),
        initialValues: {
          name: 'Bea Buyer',
          recipientName: 'Bea Buyer',
          recipientCountry: 'US',
          sameAddressCheckbox: ['sameAddress'],
        },
      });
      await typeAddress(user);
      expect(
        screen.queryByText('HeroDrop.checkoutFast.address.suggestTitle')
      ).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkoutFast.address.unknown')).not.toBeInTheDocument();
    });
  });

  describe('the review screen (a saved card and a saved address)', () => {
    const reviewProps = more => ({
      fast: fastOf({ addressBook: [HOME], initialAddressId: 'aaaa1', reviewMode: true, ...more }),
      defaultPaymentMethod: savedCard,
      initialValues: { name: 'Bea Buyer', ...homeValues, sameAddressCheckbox: ['sameAddress'] },
    });

    it('draws no address form and no card form, and pays with one press', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      const { container } = renderForm({ ...reviewProps(), onSubmit });

      expect(screen.queryByText('ShippingDetails.title')).not.toBeInTheDocument();
      expect(container.querySelector('[data-card-field="number"]')).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'HeroDrop.checkoutFast.address.useDifferent' })
      ).not.toBeInTheDocument();

      await user.click(payButtons()[0]);
      expect(onSubmit).toHaveBeenCalledTimes(1);
      const sent = onSubmit.mock.calls[0][0];
      expect(sent.cardPaymentMode).toBe('defaultCard');
      expect(sent.formValues).toMatchObject(homeValues);
    });

    it('opens the address list when "Change" is pressed for the address', () => {
      const { rerender } = renderForm(reviewProps());
      expect(screen.queryByRole('radio')).not.toBeInTheDocument();
      // The page turns the review screen off and sends the signal
      rerender(
        <StripePaymentForm
          formId="TestCheckoutForm"
          onSubmit={jest.fn()}
          onStripeInitialized={jest.fn()}
          stripePublishableKey="pk_test_"
          inProgress={false}
          loadingData={false}
          hasHandledCardPayment={false}
          askShippingDetails
          showPickUpLocation={false}
          showLocation={false}
          showInitialMessageInput={false}
          totalPrice="$10.00"
          locale="en"
          marketplaceName="HeroDrop"
          processName="default-purchase"
          providerDisplayName="Seller"
          checkoutPaymentMethod="card"
          {...reviewProps({ reviewMode: false, addressSignal: 1 })}
        />
      );
      expect(screen.getAllByRole('radio')).toHaveLength(2);
      expect(screen.getByText('ShippingDetails.title')).toBeInTheDocument();
    });
  });

  describe('a payment that failed', () => {
    it('says "Your card was declined" in a few words, above the reason and what to do', () => {
      renderForm({
        fast: fastOf(),
        confirmCardPaymentError: {
          type: 'card_error',
          code: 'card_declined',
          message: 'Your card was declined.',
        },
      });
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('HeroDrop.checkoutFast.problem.declined.title');
      expect(alert).toHaveTextContent('Your card was declined.');
      expect(alert).toHaveTextContent('HeroDrop.checkout.cardDeclinedNext');
    });

    it('names an expired card and a wrong security code', () => {
      const { unmount } = renderForm({
        fast: fastOf(),
        confirmCardPaymentError: {
          type: 'card_error',
          code: 'expired_card',
          message: 'Your card has expired.',
        },
      });
      expect(screen.getByRole('alert')).toHaveTextContent(
        'HeroDrop.checkoutFast.problem.expiredCard.title'
      );
      unmount();
      renderForm({
        fast: fastOf(),
        confirmCardPaymentError: {
          type: 'card_error',
          code: 'incorrect_cvc',
          message: "Your card's security code is incorrect.",
        },
      });
      expect(screen.getByRole('alert')).toHaveTextContent(
        'HeroDrop.checkoutFast.problem.securityCode.title'
      );
    });

    it('names a failed bank check', () => {
      renderForm({
        fast: fastOf(),
        confirmCardPaymentError: {
          type: 'invalid_request_error',
          code: 'payment_intent_authentication_failure',
          message: 'We are unable to authenticate your payment method.',
        },
      });
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('HeroDrop.checkoutFast.problem.bankCheck.title');
      expect(alert).toHaveTextContent('HeroDrop.checkout.bankCheckFailed');
    });
  });
});
