import React from 'react';
import '@testing-library/jest-dom';
import Decimal from 'decimal.js';

import { types as sdkTypes } from '../../util/sdkLoader';
import { ERROR_CODE_TRANSACTION_LISTING_INSUFFICIENT_STOCK } from '../../util/types';
import {
  createCurrentUser,
  createImage,
  createListing,
  createTransaction,
  createUser,
  fakeIntl,
} from '../../util/testData';
import {
  renderWithProviders as render,
  testingLibrary,
  getDefaultConfiguration,
} from '../../util/testHelpers';
import { fakeStripe } from '../../util/testStripe';

import CheckoutPageWithPayment from './CheckoutPageWithPayment';
import StripePaymentForm from './StripePaymentForm/StripePaymentForm';

const { Money } = sdkTypes;
const { screen, act, waitFor, userEvent } = testingLibrary;
const noop = () => null;

// The checkout's page moves outside the payment form (CapeSwap faster checkout, CHECKOUT_FAST):
// to "This item just sold", to "Did you mean this address?" and to the address list after
// "Change". They are smooth, and happen at once for a buyer whose device is set to reduce
// motion. (The payment form's own moves are in StripePaymentForm.lessMotion.test.js.)

const routeConfiguration = [
  { path: '/', name: 'LandingPage', component: () => <div /> },
  { path: '/login', name: 'LoginPage', component: () => <div /> },
  { path: '/s', name: 'SearchPage', component: () => <div /> },
  { path: '/cart', name: 'CartPage', component: () => <div /> },
  { path: '/l/:slug/:id', name: 'ListingPage', component: () => <div /> },
  {
    path: '/l/:slug/:id/checkout/return',
    name: 'CheckoutRedirectReturnPage',
    component: () => <div />,
  },
];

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
      recipientCountry: 'US',
      sameAddressCheckbox: ['sameAddress'],
    }}
    {...props}
  />
);

describe("the checkout's page moves outside the payment form", () => {
  const realMatchMedia = window.matchMedia;
  const realScroll = Element.prototype.scrollIntoView;
  let stripe;
  let scroll;

  // The device's setting: "reduce motion" on or off. (Every other question is answered with
  // yes, as in the other checkout page tests.)
  const deviceAsksForLessMotion = lessMotion => {
    window.matchMedia = jest.fn(query => ({
      matches: /prefers-reduced-motion/.test(query) ? lessMotion : true,
      addEventListener: noop,
      removeEventListener: noop,
      addListener: noop,
      removeListener: noop,
    }));
  };
  const lastMoved = () => scroll.mock.instances[scroll.mock.calls.length - 1];

  beforeEach(() => {
    stripe = fakeStripe();
    window.Stripe = jest.fn(() => stripe);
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

    it('goes to "This item just sold" on the page', () => {
      const listing = createListing(
        'listing1',
        { publicData: { transactionProcessAlias: 'default-purchase/release-1', unitType: 'item' } },
        { author: createUser('author'), images: [createImage('first-image')] }
      );
      const lineItems = [
        {
          code: 'line-item/item',
          includeFor: ['customer', 'provider'],
          quantity: new Decimal(1),
          unitPrice: new Money(6500, 'USD'),
          lineTotal: new Money(6500, 'USD'),
          reversal: false,
        },
      ];
      const buyer = createCurrentUser('buyer');
      buyer.attributes.profile.privateData = { capeswapAddressBook: [] };
      const props = {
        dispatch: noop,
        history: {
          push: noop,
          replace: noop,
          action: 'PUSH',
          location: { search: '', pathname: '/' },
        },
        intl: fakeIntl,
        currentUser: buyer,
        params: { id: 'listing1', slug: 'listing1' },
        sendOrderRequest: noop,
        fetchStripeCustomer: noop,
        stripeCustomerFetched: true,
        fetchSpeculatedTransaction: noop,
        speculateTransactionInProgress: false,
        scrollingDisabled: false,
        onConfirmPayment: noop,
        onConfirmCardPayment: noop,
        onInitiateOrder: noop,
        onRetrievePaymentIntent: noop,
        onSavePaymentMethod: noop,
        confirmCardPaymentInProgress: false,
        config: getDefaultConfiguration(),
        routeConfiguration,
        pageData: { orderData: { quantity: 1, deliveryMethod: 'shipping' }, listing },
        processName: 'default-purchase',
        listingTitle: listing.attributes.title,
        title: 'CheckoutPage.default-purchase.title',
        speculatedTransaction: createTransaction({
          id: 'tx1',
          lineItems,
          total: new Money(6500, 'USD'),
        }),
        // The item sold to someone else while this buyer was paying
        initiateOrderError: {
          type: 'error',
          status: 409,
          apiErrors: [{ code: ERROR_CODE_TRANSACTION_LISTING_INSUFFICIENT_STOCK }],
        },
      };
      render(<CheckoutPageWithPayment {...props} />, {
        initialState: { capeswapBuying: { switches: { checkoutFast: true } } },
      });

      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('HeroDrop.checkoutFast.problem.sold.title');
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior });
      expect(scroll.mock.instances[0]).toContainElement(alert);
    });

    it('goes to "Did you mean this address?" when Pay is pressed while it is open', async () => {
      const user = userEvent.setup();
      const onSubmit = jest.fn();
      const suggestion = {
        line1: '215 CLAYTON ST',
        line2: '',
        city: 'SAN FRANCISCO',
        state: 'CA',
        postal: '94117-1913',
      };
      render(
        formOf({
          fast: fastOf({
            onCheckAddress: jest.fn(() =>
              Promise.resolve({ checked: true, valid: true, suggestion })
            ),
          }),
          onSubmit,
        })
      );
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
      await waitFor(() =>
        expect(screen.getByText('HeroDrop.checkoutFast.address.suggestTitle')).toBeInTheDocument()
      );
      act(() => stripe.created.forEach(field => field.report('change', { complete: true })));
      scroll.mockClear();

      await user.click(screen.getAllByRole('button', { name: 'HeroDrop.checkoutFast.pay' })[0]);
      expect(onSubmit).not.toHaveBeenCalled();
      await waitFor(() => expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior }));
      // The question itself is what the page went to, and it has the keyboard
      const question = lastMoved();
      expect(question).toContainElement(
        screen.getByText('HeroDrop.checkoutFast.address.suggestTitle')
      );
      expect(question).toHaveFocus();
    });

    it('goes to the address list after "Change" next to the address on the review screen', async () => {
      const review = fastOf({
        addressBook: [HOME, WORK],
        initialAddressId: HOME.id,
        reviewMode: true,
      });
      const props = {
        defaultPaymentMethod: savedCard,
        initialValues: { name: 'Bea Buyer', ...homeValues, sameAddressCheckbox: ['sameAddress'] },
      };
      const { rerender } = render(formOf({ ...props, fast: review }));
      expect(scroll).not.toHaveBeenCalled();

      // The page turns the review screen off and sends the signal
      rerender(formOf({ ...props, fast: { ...review, reviewMode: false, addressSignal: 1 } }));
      await waitFor(() => expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior }));
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(lastMoved()).toContainElement(screen.getAllByRole('radio')[0]);
    });
  });
});
