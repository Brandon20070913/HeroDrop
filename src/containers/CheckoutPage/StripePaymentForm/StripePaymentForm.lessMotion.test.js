import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { fakeStripe } from '../../../util/testStripe';

import StripePaymentForm from './StripePaymentForm';

const { screen, waitFor, userEvent } = testingLibrary;

// The payment form's page moves (CapeSwap faster checkout, CHECKOUT_FAST): to a payment that
// failed, to the card part after "Change", and to the first field that is still missing. They
// are smooth, and happen at once for a buyer whose device is set to reduce motion.
// (The wallet button's own moves are in StripePaymentForm.checkoutWalletsExpress.test.js.)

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

const formOf = props => (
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
    initialValues={{
      name: 'Bea Buyer',
      recipientName: 'Bea Buyer',
      sameAddressCheckbox: ['sameAddress'],
    }}
    {...props}
  />
);

const declined = { type: 'card_error', code: 'card_declined', message: 'Your card was declined.' };

describe("the payment form's page moves", () => {
  const realMatchMedia = window.matchMedia;
  const realScroll = Element.prototype.scrollIntoView;
  let scroll;

  // The device's setting: "reduce motion" on or off
  const deviceAsksForLessMotion = lessMotion => {
    window.matchMedia = jest.fn(query => ({
      matches: lessMotion && /prefers-reduced-motion: reduce/.test(query),
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    }));
  };

  beforeEach(() => {
    window.Stripe = jest.fn(() => fakeStripe());
    scroll = jest.fn();
    Element.prototype.scrollIntoView = scroll;
  });

  afterEach(() => {
    delete window.Stripe;
    window.matchMedia = realMatchMedia;
    if (realScroll) {
      Element.prototype.scrollIntoView = realScroll;
    } else {
      delete Element.prototype.scrollIntoView;
    }
  });

  describe.each([
    ['smoothly', false, 'smooth'],
    ['at once when the device asks for less motion', true, 'auto'],
  ])('%s', (name, lessMotion, behavior) => {
    beforeEach(() => {
      deviceAsksForLessMotion(lessMotion);
    });

    it('goes to a payment that failed', () => {
      const fast = fastOf();
      const { rerender } = render(formOf({ fast }));
      expect(scroll).not.toHaveBeenCalled();

      rerender(formOf({ fast, confirmCardPaymentError: declined }));
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('Your card was declined.');
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll.mock.instances[0]).toBe(alert);
      expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior });
    });

    it('goes to the card part after "Change" next to the card on the review screen', () => {
      const review = fastOf({ addressBook: [HOME], initialAddressId: HOME.id, reviewMode: true });
      const props = {
        defaultPaymentMethod: savedCard,
        initialValues: { name: 'Bea Buyer', ...homeValues, sameAddressCheckbox: ['sameAddress'] },
      };
      const { container, rerender } = render(formOf({ ...props, fast: review }));
      expect(scroll).not.toHaveBeenCalled();

      rerender(formOf({ ...props, fast: { ...review, reviewMode: false, cardSignal: 1 } }));
      expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior });
      // (the part that was scrolled to is the one that now has the keyboard)
      const moved = scroll.mock.instances[scroll.mock.calls.length - 1];
      expect(container).toContainElement(moved);
      expect(moved).toHaveFocus();
    });

    it('goes to the first field that is still missing after a press on Pay', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      render(formOf({ fast: fastOf(), onSubmit }));
      await user.click(screen.getAllByRole('button', { name: 'HeroDrop.checkoutFast.pay' })[0]);

      const line1 = screen.getByRole('textbox', { name: 'ShippingDetails.addressLine1Label' });
      await waitFor(() => expect(line1).toHaveFocus());
      expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior });
      expect(scroll.mock.instances[scroll.mock.calls.length - 1]).toBe(line1);
      expect(onSubmit).not.toHaveBeenCalled();
    });
  });

  it('moves smoothly in a browser that cannot be asked about motion', () => {
    window.matchMedia = undefined;
    const fast = fastOf();
    const { rerender } = render(formOf({ fast }));
    rerender(formOf({ fast, confirmCardPaymentError: declined }));
    expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
  });
});
