import React from 'react';
import '@testing-library/jest-dom';
import Decimal from 'decimal.js';

import { types as sdkTypes } from '../../util/sdkLoader';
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

const { Money, UUID } = sdkTypes;
const { screen, act, waitFor, userEvent } = testingLibrary;
const noop = () => null;

// Klarna at checkout (CHECKOUT_KLARNA): the checkout page with the switch on and off, and a
// Klarna order from the choice to the hand-over to Klarna's page. In tests a message shows as
// its own name.

const SECRET = 'pi_test_secret_test';
const HEADING = 'HeroDrop.checkoutKlarna.heading';
const CONTINUE = 'HeroDrop.checkoutKlarna.continue';

const routeConfiguration = [
  { path: '/', name: 'LandingPage', component: () => <div /> },
  { path: '/login', name: 'LoginPage', component: () => <div /> },
  {
    path: '/order/:id',
    name: 'OrderDetailsPage',
    component: () => <div />,
    setInitialValues: () => ({ type: 'test/order-page-initial-values' }),
  },
  { path: '/order/:id/klarna-return', name: 'KlarnaReturnPage', component: () => <div /> },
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

const buyerOf = ({ book = [HOME] } = {}) => {
  const user = createCurrentUser('buyer');
  user.attributes.profile.privateData = { capeswapAddressBook: book };
  return user;
};

const stateOf = (switches, more = {}) => ({
  initialState: { capeswapBuying: { switches }, ...more },
});
// The faster checkout is on too, so the saved address fills the form in
const KLARNA_ON = stateOf({ checkoutFast: true, checkoutKlarna: true });
const KLARNA_ONLY = stateOf({ checkoutFast: false, checkoutKlarna: true });
const KLARNA_OFF = stateOf({ checkoutFast: true, checkoutKlarna: false });

describe('CheckoutPage with Klarna', () => {
  let stripe;

  beforeEach(() => {
    window.matchMedia = jest.fn(() => ({
      matches: true,
      addEventListener: noop,
      removeEventListener: noop,
    }));
    stripe = fakeStripe();
    window.Stripe = jest.fn(() => stripe);
    window.fetch = jest.fn(() =>
      Promise.resolve({ ok: false, status: 404, json: async () => ({ ok: false }) })
    );
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    delete window.Stripe;
    delete window.fetch;
    console.error.mockRestore(); // eslint-disable-line no-console
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  const listing = createListing(
    'listing1',
    { publicData: { transactionProcessAlias: 'default-purchase/release-1', unitType: 'item' } },
    { author: createUser('author'), images: [createImage('first-image')] }
  );
  const linesOf = (item, shipping) => [
    {
      code: 'line-item/item',
      includeFor: ['customer', 'provider'],
      quantity: new Decimal(1),
      unitPrice: new Money(item, 'USD'),
      lineTotal: new Money(item, 'USD'),
      reversal: false,
    },
    {
      code: 'line-item/shipping-fee',
      includeFor: ['customer', 'provider'],
      unitPrice: new Money(shipping, 'USD'),
      quantity: new Decimal(1),
      lineTotal: new Money(shipping, 'USD'),
      reversal: false,
    },
  ];
  const lineItems = linesOf(6000, 500);

  // The order after Sharetribe started it with Klarna: it waits, with Sharetribe's payment on it
  const startedOrder = (lastTransition = 'transition/request-klarna-payment') => {
    const tx = createTransaction({
      id: 'tx-started',
      lineItems,
      total: new Money(6500, 'USD'),
      lastTransition,
      transitions: [{ createdAt: new Date(), by: 'customer', transition: lastTransition }],
    });
    tx.attributes.protectedData = {
      stripePaymentIntents: {
        default: { stripePaymentIntentId: 'pi_test', stripePaymentIntentClientSecret: SECRET },
      },
    };
    return tx;
  };

  const propsOf = (currentUser, more = {}) => ({
    dispatch: jest.fn(() => Promise.resolve({ ok: true })),
    history: {
      push: jest.fn(),
      replace: jest.fn(),
      action: 'PUSH',
      location: { search: '', pathname: '/' },
    },
    intl: fakeIntl,
    currentUser,
    params: { id: 'listing1', slug: 'listing1' },
    sendOrderRequest: noop,
    fetchStripeCustomer: noop,
    stripeCustomerFetched: true,
    fetchSpeculatedTransaction: jest.fn(),
    speculateTransactionInProgress: false,
    scrollingDisabled: false,
    onInitiateOrder: jest.fn(() => Promise.resolve(startedOrder())),
    onConfirmCardPayment: jest.fn(),
    // Stripe takes the buyer to Klarna's page here. In this test it answers instead.
    onConfirmRedirectPayment: jest.fn(() =>
      Promise.resolve({
        transactionId: new UUID('tx-started'),
        paymentIntent: { status: 'requires_action' },
      })
    ),
    onConfirmPayment: jest.fn(),
    onRetrievePaymentIntent: noop,
    onSavePaymentMethod: jest.fn(),
    onFetchTransaction: jest.fn(() => Promise.resolve(startedOrder())),
    onSubmitCallback: jest.fn(),
    setPageData: jest.fn(),
    sessionStorageKey: 'CheckoutPageKlarnaTest',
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
    ...more,
  });

  const settle = () => act(() => Promise.resolve());
  const cardRadio = () => screen.getByRole('radio', { name: /HeroDrop\.checkoutKlarna\.card/ });
  const klarnaRadio = () => screen.getByRole('radio', { name: /HeroDrop\.checkoutKlarna\.klarna/ });
  const pickKlarna = async () => {
    await act(async () => {
      await userEvent.click(klarnaRadio());
    });
  };
  const cardFields = () => stripe.created.filter(el => !el.unmount.mock.calls.length);

  describe('while the switch is off', () => {
    it.each([['its switch is off', KLARNA_OFF], ['nothing says a switch is on', undefined]])(
      'draws no choice and the card form is what it was, when %s',
      async (name, options) => {
        render(<CheckoutPageWithPayment {...propsOf(buyerOf())} />, options);
        await settle();
        expect(screen.queryByText(HEADING)).not.toBeInTheDocument();
        expect(screen.queryByRole('radio', { name: /checkoutKlarna/ })).not.toBeInTheDocument();
        expect(screen.queryByText(CONTINUE)).not.toBeInTheDocument();
        expect(cardFields().length).toBeGreaterThan(0);
      }
    );
  });

  describe('the choice', () => {
    it('shows "Card" and "Klarna" for an order that fits, with the card picked', async () => {
      render(<CheckoutPageWithPayment {...propsOf(buyerOf())} />, KLARNA_ON);
      await settle();
      expect(screen.getByText(HEADING)).toBeInTheDocument();
      expect(cardRadio()).toBeChecked();
      expect(klarnaRadio()).not.toBeChecked();
      expect(screen.getByText('HeroDrop.checkoutKlarna.klarnaNote')).toBeInTheDocument();
      // Nothing about Klarna's page until it is picked
      expect(screen.queryByText('HeroDrop.checkoutKlarna.next')).not.toBeInTheDocument();
      expect(screen.queryByText(CONTINUE)).not.toBeInTheDocument();
      expect(cardFields().length).toBeGreaterThan(0);
    });

    it('shows without the faster checkout too', async () => {
      render(<CheckoutPageWithPayment {...propsOf(buyerOf({ book: [] }))} />, KLARNA_ONLY);
      await settle();
      expect(screen.getByText(HEADING)).toBeInTheDocument();
      expect(cardRadio()).toBeChecked();
    });

    it('swaps the card form for "Continue to Klarna" when Klarna is picked, and back', async () => {
      const props = propsOf(buyerOf());
      const { container } = render(<CheckoutPageWithPayment {...props} />, KLARNA_ON);
      await settle();
      props.fetchSpeculatedTransaction.mockClear();
      await pickKlarna();
      expect(klarnaRadio()).toBeChecked();
      expect(screen.getByText('HeroDrop.checkoutKlarna.next')).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: CONTINUE }).length).toBeGreaterThan(0);
      // No card field, no billing address and no "save this card" for a Klarna payment
      expect(cardFields()).toHaveLength(0);
      expect(container.querySelector('input[name="saveAfterOnetimePayment"]')).toBeNull();
      // The price is the card order's price: none is asked for again
      expect(props.fetchSpeculatedTransaction).not.toHaveBeenCalled();

      await act(async () => {
        await userEvent.click(cardRadio());
      });
      expect(cardRadio()).toBeChecked();
      expect(screen.queryByText(CONTINUE)).not.toBeInTheDocument();
      expect(cardFields().length).toBeGreaterThan(0);
      expect(props.fetchSpeculatedTransaction).not.toHaveBeenCalled();
    });
  });

  describe('when the order does not fit', () => {
    const noChoice = async (props, options = KLARNA_ON) => {
      render(<CheckoutPageWithPayment {...props} />, options);
      await settle();
      expect(screen.queryByText(HEADING)).not.toBeInTheDocument();
      expect(screen.queryByRole('radio', { name: /checkoutKlarna/ })).not.toBeInTheDocument();
    };

    it('shows no choice below the lowest total', async () => {
      await noChoice(
        propsOf(buyerOf(), {
          speculatedTransaction: createTransaction({
            id: 'tx1',
            lineItems: linesOf(4400, 500),
            total: new Money(4900, 'USD'),
          }),
        })
      );
    });

    it('shows no choice above the highest total', async () => {
      await noChoice(
        propsOf(buyerOf(), {
          speculatedTransaction: createTransaction({
            id: 'tx1',
            lineItems: linesOf(1000000, 500),
            total: new Money(1000500, 'USD'),
          }),
        })
      );
    });

    it('shows no choice for local pickup', async () => {
      await noChoice(
        propsOf(buyerOf(), {
          pageData: { orderData: { quantity: 1, deliveryMethod: 'pickup' }, listing },
        })
      );
    });

    it('shows no choice for an order that was already started with a card', async () => {
      await noChoice(
        propsOf(buyerOf(), {
          pageData: {
            orderData: { quantity: 1, deliveryMethod: 'shipping' },
            listing,
            transaction: startedOrder('transition/request-payment'),
          },
        })
      );
    });

    it('shows no choice in Family Mode', async () => {
      await noChoice(
        propsOf(buyerOf()),
        stateOf(
          { checkoutFast: true, checkoutKlarna: true },
          { capeswapFirsts: { familyMode: true } }
        )
      );
    });

    // (An address outside the US: see KlarnaChoice.test.js. The server refuses it too.)
  });

  describe('a Klarna order', () => {
    const pressContinue = async () => {
      await act(async () => {
        await userEvent.click(screen.getAllByRole('button', { name: CONTINUE })[0]);
      });
    };

    it('starts the order with the Klarna step and hands the buyer over to Klarna', async () => {
      const props = propsOf(buyerOf());
      render(<CheckoutPageWithPayment {...props} />, KLARNA_ON);
      await settle();
      await pickKlarna();
      await pressContinue();
      await waitFor(() => expect(props.onConfirmRedirectPayment).toHaveBeenCalled());

      // Step 1: Sharetribe starts the order with the Klarna step, on the server
      expect(props.onInitiateOrder).toHaveBeenCalledTimes(1);
      const [
        orderParams,
        processAlias,
        orderId,
        transition,
        isPrivileged,
      ] = props.onInitiateOrder.mock.calls[0];
      expect(transition).toBe('transition/request-klarna-payment');
      expect(isPrivileged).toBe(true);
      // A new order: none is continued
      expect(orderId).toBeNull();
      // (the server itself puts a Klarna order on the Klarna process version)
      expect(processAlias).toBe('default-purchase/release-1');
      expect(orderParams.paymentMethodTypes).toEqual(['klarna']);
      expect(orderParams.protectedData.checkoutPaymentMethod).toBe('klarna');
      expect(orderParams.protectedData.shippingDetails.address.country).toBe('US');
      // The total the page showed, so the buyer can never be asked for another amount
      expect(orderParams.expectedPayinTotal).toEqual({ amount: 6500, currency: 'USD' });
      // Nothing of a card payment is sent
      expect(orderParams.paymentMethod).toBeUndefined();
      expect(orderParams.setupPaymentMethodForSaving).toBeUndefined();

      // Step 2: Stripe sends the buyer to Klarna, and Klarna sends them back to the order's
      // own "back from Klarna" page
      expect(props.onConfirmRedirectPayment).toHaveBeenCalledTimes(1);
      const sent = props.onConfirmRedirectPayment.mock.calls[0][0];
      expect(sent.checkoutPaymentMethod).toBe('klarna');
      expect(sent.stripePaymentIntentClientSecret).toBe(SECRET);
      expect(sent.returnUrl).toBe(
        `${props.config.marketplaceRootURL}/order/tx-started/klarna-return`
      );
      // Klarna gets the account's email, name and country. It asks for the rest itself.
      expect(sent.billingDetails).toEqual({
        email: props.currentUser.attributes.email,
        name: expect.any(String),
        address: { country: 'US' },
      });

      // The order is finished on the "back from Klarna" page, never here
      expect(props.onConfirmCardPayment).not.toHaveBeenCalled();
      expect(props.onConfirmPayment).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(props.history.replace).toHaveBeenCalledWith('/order/tx-started/klarna-return')
      );
      expect(props.history.push).not.toHaveBeenCalled();
    });

    it('takes the buyer to the order’s own page when the hand-over to Klarna fails', async () => {
      const props = propsOf(buyerOf(), {
        onConfirmRedirectPayment: jest.fn(() => Promise.reject(new Error('stripe is down'))),
      });
      render(<CheckoutPageWithPayment {...props} />, KLARNA_ON);
      await settle();
      await pickKlarna();
      await pressContinue();
      await waitFor(() =>
        expect(props.history.replace).toHaveBeenCalledWith('/order/tx-started/klarna-return')
      );
      expect(props.onConfirmPayment).not.toHaveBeenCalled();
    });

    it('stays on checkout when the order could not be started at all', async () => {
      const props = propsOf(buyerOf(), {
        onInitiateOrder: jest.fn(() => Promise.reject(new Error('refused'))),
      });
      render(<CheckoutPageWithPayment {...props} />, KLARNA_ON);
      await settle();
      await pickKlarna();
      await pressContinue();
      await waitFor(() => expect(props.onInitiateOrder).toHaveBeenCalled());
      await settle();
      expect(props.onConfirmRedirectPayment).not.toHaveBeenCalled();
      expect(props.history.replace).not.toHaveBeenCalled();
      expect(props.history.push).not.toHaveBeenCalled();
    });
  });

  describe('the price shown', () => {
    it('is always asked for with the card step, never with anything of Klarna', async () => {
      const props = propsOf(buyerOf(), { speculatedTransaction: null });
      render(<CheckoutPageWithPayment {...props} />, KLARNA_ON);
      await settle();
      props.fetchSpeculatedTransaction.mock.calls.forEach(call => {
        const [orderParams, , , transition] = call;
        expect(transition).toBe('transition/request-payment');
        expect(orderParams.paymentMethodTypes).toBeUndefined();
        expect(orderParams.protectedData?.checkoutPaymentMethod).toBeUndefined();
      });
    });
  });
});
