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

// CapeSwap Apple Pay and Google Pay on Stripe's Express Checkout Element
// (CHECKOUT_WALLETS_EXPRESS): the checkout page with the new switch on and off, and a wallet
// payment from the press on the button to the placed order. The stand-in for Stripe says the
// browser has Google Pay. In tests a message shows as its own name.

const GOOGLE = {
  paymentMethods: { applePay: { available: false }, googlePay: { available: true } },
};
const SELLER_ACCOUNT = 'acct_1TestSellerAccount';
const SECRET = 'pi_test_secret_test';

const routeConfiguration = [
  { path: '/', name: 'LandingPage', component: () => <div /> },
  { path: '/login', name: 'LoginPage', component: () => <div /> },
  {
    path: '/order/:id',
    name: 'OrderDetailsPage',
    component: () => <div />,
    setInitialValues: () => ({ type: 'test/order-page-initial-values' }),
  },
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

const buyerOf = ({ book = [] } = {}) => {
  const user = createCurrentUser('buyer');
  user.attributes.profile.privateData = { capeswapAddressBook: book };
  return user;
};

const switches = (checkoutFast, checkoutWallets, checkoutWalletsExpress) => ({
  initialState: {
    capeswapBuying: { switches: { checkoutFast, checkoutWallets, checkoutWalletsExpress } },
  },
});
const EXPRESS_ON = switches(false, true, true);
const ALL_ON = switches(true, true, true);
const OLD_BUTTON = switches(true, true, false);
const EXPRESS_WITHOUT_WALLETS = switches(true, false, true);

describe("CheckoutPage with Stripe's newer wallet button", () => {
  let stripe;
  let walletAsks;
  let steps;

  const expressButton = () => stripe.created.find(el => el.type === 'expressCheckout');
  const expressGroup = () => stripe.groups.find(group => group.options?.mode === 'payment');
  const cardFields = () => stripe.created.filter(el => el.type !== 'expressCheckout');
  const buttonPlace = container => container.querySelector('#CheckoutPagePaymentForm-express');

  beforeEach(() => {
    window.matchMedia = jest.fn(() => ({
      matches: true,
      addEventListener: noop,
      removeEventListener: noop,
    }));
    // (the older button's stand-in is there too, to see that it is never asked)
    stripe = fakeStripe({ wallet: { applePay: false, googlePay: true, link: false } });
    // What the browser can read of Sharetribe's payment
    stripe.retrievePaymentIntent = jest.fn(() =>
      Promise.resolve({
        paymentIntent: { status: 'requires_payment_method', setup_future_usage: null },
      })
    );
    window.Stripe = jest.fn(() => stripe);
    // The server's answer to "which Stripe account has this listing's seller?"
    walletAsks = [];
    window.fetch = jest.fn((url, options = {}) => {
      const isWalletAccount = `${url}`.includes('/api/capeswap/checkout/wallet-account');
      if (isWalletAccount) {
        walletAsks.push(JSON.parse(options.body));
      }
      return Promise.resolve({
        ok: isWalletAccount,
        status: isWalletAccount ? 200 : 404,
        json: async () => (isWalletAccount ? { ok: true, account: SELLER_ACCOUNT } : { ok: false }),
      });
    });
    steps = [];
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
  const lineItems = [
    {
      code: 'line-item/item',
      includeFor: ['customer', 'provider'],
      quantity: new Decimal(1),
      unitPrice: new Money(6000, 'USD'),
      lineTotal: new Money(6000, 'USD'),
      reversal: false,
    },
    {
      code: 'line-item/shipping-fee',
      includeFor: ['customer', 'provider'],
      unitPrice: new Money(500, 'USD'),
      quantity: new Decimal(1),
      lineTotal: new Money(500, 'USD'),
      reversal: false,
    },
  ];

  // The order after Sharetribe started it: payment pending, with Sharetribe's own payment on it
  const startedOrder = (total = 6500) => {
    const tx = createTransaction({
      id: 'tx-started',
      lineItems,
      total: new Money(total, 'USD'),
      lastTransition: 'transition/request-payment',
      transitions: [
        { createdAt: new Date(), by: 'customer', transition: 'transition/request-payment' },
      ],
    });
    tx.attributes.protectedData = {
      stripePaymentIntents: {
        default: { stripePaymentIntentId: 'pi_test', stripePaymentIntentClientSecret: SECRET },
      },
    };
    return tx;
  };
  const paidOrder = () => createTransaction({ id: 'tx-started', lineItems });

  const propsOf = (currentUser, more = {}) => ({
    dispatch: noop,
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
    fetchSpeculatedTransaction: noop,
    speculateTransactionInProgress: false,
    scrollingDisabled: false,
    onInitiateOrder: jest.fn(() => Promise.resolve(startedOrder())),
    onConfirmCardPayment: jest.fn(() =>
      Promise.resolve({
        transactionId: new UUID('tx-started'),
        paymentIntent: { status: 'requires_capture' },
      })
    ),
    onConfirmPayment: jest.fn(() => Promise.resolve(paidOrder())),
    onRetrievePaymentIntent: noop,
    onSavePaymentMethod: jest.fn(),
    onFetchTransaction: jest.fn(() => Promise.resolve(startedOrder())),
    onSubmitCallback: jest.fn(),
    setPageData: jest.fn(),
    sessionStorageKey: 'CheckoutPageWalletsExpressTest',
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

  // The page asks the server for the seller account, the button is drawn, and Stripe says the
  // browser has a wallet
  const buttonShown = async container => {
    await waitFor(() => expect(buttonPlace(container)).toBeInTheDocument());
    await waitFor(() => expect(expressButton()).toBeDefined());
    expect(expressButton().mount).toHaveBeenCalledWith(buttonPlace(container));
    act(() => expressButton().report('availablepaymentmethodschange', GOOGLE));
    // The order in which Stripe and Sharetribe are asked
    expressGroup().submit.mockImplementation(() => {
      steps.push('stripe checks the wallet');
      return Promise.resolve({});
    });
  };

  const press = () => {
    const click = { expressPaymentType: 'google_pay', resolve: jest.fn(), reject: jest.fn() };
    act(() => expressButton().report('click', click));
    return click;
  };

  // The buyer approves the payment in the wallet's sheet
  const approve = async () => {
    const ev = { expressPaymentType: 'google_pay', paymentFailed: jest.fn() };
    await act(async () => {
      expressButton().report('confirm', ev);
    });
    return ev;
  };

  // Props whose order steps say when they ran
  const orderedProps = (currentUser, more = {}) => {
    const props = propsOf(currentUser, more);
    const named = (name, fn) =>
      jest.fn((...args) => {
        steps.push(name);
        return fn(...args);
      });
    return {
      ...props,
      onInitiateOrder: named('sharetribe starts the order', props.onInitiateOrder),
      onConfirmCardPayment: named('stripe confirms the payment', props.onConfirmCardPayment),
      onConfirmPayment: named('sharetribe confirms the order', props.onConfirmPayment),
    };
  };

  describe('while the new switch is off', () => {
    it("draws Stripe's older button and pays the way it did", async () => {
      const props = propsOf(buyerOf({ book: [HOME] }));
      const { container } = render(<CheckoutPageWithPayment {...props} />, OLD_BUTTON);
      await waitFor(() =>
        expect(container.querySelector('#CheckoutPagePaymentForm-prb')).toBeInTheDocument()
      );
      expect(stripe.paymentRequest).toHaveBeenCalledTimes(1);
      expect(expressButton()).toBeUndefined();
      expect(expressGroup()).toBeUndefined();
      expect(buttonPlace(container)).not.toBeInTheDocument();

      const oldButton = stripe.created.find(el => el.type === 'paymentRequestButton');
      act(() => oldButton.report('click', { preventDefault: jest.fn() }));
      const ev = { paymentMethod: { id: 'pm_wallet' }, complete: jest.fn() };
      await act(async () => {
        stripe.requests[0].report('paymentmethod', ev);
      });
      await waitFor(() => expect(props.history.push).toHaveBeenCalled());
      expect(props.onConfirmCardPayment).toHaveBeenCalledWith({
        stripe,
        stripePaymentIntentClientSecret: SECRET,
        paymentParams: { payment_method: 'pm_wallet' },
        confirmOptions: { handleActions: false },
        orderId: new UUID('tx-started'),
      });
      expect(ev.complete).toHaveBeenCalledWith('success');
    });

    it('draws no button at all while CHECKOUT_WALLETS is off, even with the new switch on', async () => {
      const { container } = render(
        <CheckoutPageWithPayment {...propsOf(buyerOf({ book: [HOME] }))} />,
        EXPRESS_WITHOUT_WALLETS
      );
      await act(() => Promise.resolve());
      await act(() => Promise.resolve());
      expect(walletAsks).toEqual([]);
      expect(stripe.paymentRequest).not.toHaveBeenCalled();
      expect(expressButton()).toBeUndefined();
      expect(buttonPlace(container)).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
    });
  });

  describe('the button', () => {
    it("asks the server for the seller's account once, and Stripe for one button on that account", async () => {
      const { container } = render(
        <CheckoutPageWithPayment {...propsOf(buyerOf({ book: [HOME] }))} />,
        ALL_ON
      );
      await buttonShown(container);
      expect(walletAsks).toEqual([{ listingId: 'listing1' }]);
      expect(stripe.paymentRequest).not.toHaveBeenCalled();
      expect(expressGroup().options).toMatchObject({
        mode: 'payment',
        amount: 6500,
        currency: 'usd',
        captureMethod: 'manual',
        onBehalfOf: SELLER_ACCOUNT,
      });
      expect(expressButton().options.paymentMethods).toMatchObject({
        applePay: 'auto',
        googlePay: 'auto',
        link: 'never',
        paypal: 'never',
        klarna: 'never',
        amazonPay: 'never',
      });
    });

    it('shows under "Express checkout" and above "Or pay with card", before any address is typed', async () => {
      const { container } = render(<CheckoutPageWithPayment {...propsOf(buyerOf())} />, EXPRESS_ON);
      await buttonShown(container);
      expect(
        screen.getByRole('heading', { name: 'HeroDrop.checkoutWallets.heading' })
      ).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.checkoutWallets.orCard')).toBeInTheDocument();
      expect(container.querySelector('input[name="recipientAddressLine1"]')).toHaveValue('');
      expect(screen.queryByText('HeroDrop.checkoutWallets.addressFirst')).not.toBeInTheDocument();
    });

    it('is blocked until the shipping address is complete, with the message and the jump', async () => {
      const props = propsOf(buyerOf());
      const { container } = render(<CheckoutPageWithPayment {...props} />, EXPRESS_ON);
      await buttonShown(container);
      const click = press();
      expect(click.resolve).not.toHaveBeenCalled();
      expect(click.reject).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('alert')).toHaveTextContent('HeroDrop.checkoutWallets.addressFirst');
      await waitFor(() =>
        expect(container.querySelector('input[name="recipientAddressLine1"]')).toHaveFocus()
      );
      expect(props.onInitiateOrder).not.toHaveBeenCalled();
    });

    it('shows no button when the server names no seller account', async () => {
      window.fetch = jest.fn(() =>
        Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, account: null }) })
      );
      const { container } = render(
        <CheckoutPageWithPayment {...propsOf(buyerOf({ book: [HOME] }))} />,
        ALL_ON
      );
      await act(() => Promise.resolve());
      await act(() => Promise.resolve());
      expect(expressButton()).toBeUndefined();
      expect(buttonPlace(container)).not.toBeInTheDocument();
    });
  });

  describe('a wallet payment', () => {
    it("places the order with Sharetribe's own payment, in the steps of Stripe's guide", async () => {
      const props = orderedProps(buyerOf({ book: [HOME] }));
      const { container } = render(<CheckoutPageWithPayment {...props} />, ALL_ON);
      await buttonShown(container);
      const click = press();
      expect(click.resolve).toHaveBeenCalledTimes(1);
      const ev = await approve();
      await waitFor(() => expect(props.history.push).toHaveBeenCalled());

      expect(steps).toEqual([
        'stripe checks the wallet',
        'sharetribe starts the order',
        'stripe confirms the payment',
        'sharetribe confirms the order',
      ]);

      // Sharetribe starts the order (and makes the payment for it), with the address
      expect(props.onInitiateOrder).toHaveBeenCalledTimes(1);
      const [orderParams, processAlias, , transition] = props.onInitiateOrder.mock.calls[0];
      expect(processAlias).toBe('default-purchase/release-1');
      expect(transition).toBe('transition/request-payment');
      expect(orderParams.protectedData.shippingDetails).toEqual({
        name: 'Bea Buyer',
        phoneNumber: undefined,
        address: {
          line1: '215 Clayton St',
          line2: undefined,
          postalCode: '94117',
          city: 'San Francisco',
          state: 'CA',
          country: 'US',
        },
      });
      expect(orderParams.expectedPayinTotal).toEqual({ amount: 6500, currency: 'USD' });
      // A wallet's card is not saved, and no saved card is put on the payment
      expect(orderParams.setupPaymentMethodForSaving).toBeUndefined();
      expect(orderParams.paymentMethod).toBeUndefined();

      // Stripe confirms that payment (by its own secret) with the button's elements
      expect(props.onConfirmCardPayment).toHaveBeenCalledTimes(1);
      expect(props.onConfirmCardPayment).toHaveBeenCalledWith({
        stripe,
        elements: expressGroup(),
        stripePaymentIntentClientSecret: SECRET,
        confirmParams: {
          return_url: expect.stringMatching(/\/l\/listing1\/listing1\/checkout\/return$/),
        },
        orderId: new UUID('tx-started'),
      });
      // It went through: Stripe closes the sheet, and is told nothing
      expect(ev.paymentFailed).not.toHaveBeenCalled();

      // Sharetribe confirms the order, and the buyer lands on it
      expect(props.onConfirmPayment).toHaveBeenCalledTimes(1);
      expect(props.onConfirmPayment.mock.calls[0][1]).toBe('transition/confirm-payment');
      expect(props.onSavePaymentMethod).not.toHaveBeenCalled();
      expect(props.history.push).toHaveBeenCalledWith('/order/tx-started');
    });

    it('asks for the same order a card payment asks for', async () => {
      const user = userEvent.setup();
      // With a card
      const card = propsOf(buyerOf({ book: [HOME] }));
      const first = render(<CheckoutPageWithPayment {...card} />, ALL_ON);
      await buttonShown(first.container);
      act(() => cardFields().forEach(field => field.report('change', { complete: true })));
      await user.click(screen.getAllByRole('button', { name: 'HeroDrop.checkoutFast.pay' })[0]);
      await waitFor(() => expect(card.onInitiateOrder).toHaveBeenCalledTimes(1));
      first.unmount();

      // With the wallet
      stripe = fakeStripe();
      window.Stripe = jest.fn(() => stripe);
      window.sessionStorage.clear();
      const wallet = propsOf(buyerOf({ book: [HOME] }));
      const second = render(<CheckoutPageWithPayment {...wallet} />, ALL_ON);
      await buttonShown(second.container);
      press();
      await approve();
      await waitFor(() => expect(wallet.onInitiateOrder).toHaveBeenCalledTimes(1));

      expect(wallet.onInitiateOrder.mock.calls[0]).toEqual(card.onInitiateOrder.mock.calls[0]);
    });

    it('never saves the wallet card, even with "Save this card" ticked in the card form', async () => {
      const user = userEvent.setup();
      const props = propsOf(buyerOf());
      const { container } = render(<CheckoutPageWithPayment {...props} />, EXPRESS_ON);
      await buttonShown(container);
      const type = (name, text) =>
        user.type(container.querySelector(`input[name="${name}"]`), text);
      await type('recipientAddressLine1', '215 Clayton St');
      await type('recipientPostal', '94117');
      await type('recipientCity', 'San Francisco');
      await user.selectOptions(container.querySelector('[name="recipientCountry"]'), 'US');
      const state = container.querySelector('[name="recipientState"]');
      if (state && state.tagName === 'SELECT') {
        await user.selectOptions(state, 'CA');
      }
      const save = container.querySelector('input[name="saveAfterOnetimePayment"]');
      if (save) {
        await user.click(save);
      }
      const click = press();
      expect(click.resolve).toHaveBeenCalledTimes(1);
      await approve();
      await waitFor(() => expect(props.history.push).toHaveBeenCalled());
      const [orderParams] = props.onInitiateOrder.mock.calls[0];
      expect(orderParams.setupPaymentMethodForSaving).toBeUndefined();
      expect(props.onSavePaymentMethod).not.toHaveBeenCalled();
    });

    it('confirms nothing when the wallet card is declined: Stripe has said so in the sheet', async () => {
      const declined = { type: 'card_error', code: 'card_declined', message: 'Declined.' };
      const props = propsOf(buyerOf({ book: [HOME] }), {
        onConfirmCardPayment: jest.fn(() => Promise.reject(declined)),
      });
      const { container } = render(<CheckoutPageWithPayment {...props} />, ALL_ON);
      await buttonShown(container);
      press();
      const ev = await approve();
      await waitFor(() => expect(props.onConfirmCardPayment).toHaveBeenCalledTimes(1));
      await act(() => Promise.resolve());
      expect(ev.paymentFailed).not.toHaveBeenCalled();
      expect(props.onConfirmPayment).not.toHaveBeenCalled();
      expect(props.history.push).not.toHaveBeenCalled();
      // The button works again for another try
      expect(press().resolve).toHaveBeenCalledTimes(1);
    });

    it('tells the wallet when the order could not be started (the item just sold)', async () => {
      const props = propsOf(buyerOf({ book: [HOME] }), {
        onInitiateOrder: jest.fn(() => Promise.reject(new Error('sold'))),
      });
      const { container } = render(<CheckoutPageWithPayment {...props} />, ALL_ON);
      await buttonShown(container);
      press();
      const ev = await approve();
      await waitFor(() => expect(ev.paymentFailed).toHaveBeenCalled());
      expect(ev.paymentFailed).toHaveBeenCalledTimes(1);
      expect(ev.paymentFailed).toHaveBeenCalledWith({ reason: 'fail' });
      expect(props.onConfirmCardPayment).not.toHaveBeenCalled();
      expect(props.onConfirmPayment).not.toHaveBeenCalled();
    });

    it('starts nothing when Stripe will not take what the wallet gave, and says so', async () => {
      const props = propsOf(buyerOf({ book: [HOME] }));
      const { container } = render(<CheckoutPageWithPayment {...props} />, ALL_ON);
      await buttonShown(container);
      expressGroup().submit.mockImplementation(() =>
        Promise.resolve({ error: { type: 'validation_error', message: 'Incomplete.' } })
      );
      press();
      const ev = await approve();
      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent(
          'HeroDrop.checkoutWallets.problem.notStarted'
        )
      );
      expect(props.onInitiateOrder).not.toHaveBeenCalled();
      expect(props.onConfirmCardPayment).not.toHaveBeenCalled();
      // Stripe showed the reason in the sheet itself
      expect(ev.paymentFailed).not.toHaveBeenCalled();
      // The message goes away at the next press
      press();
      expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    });

    it('starts nothing when Stripe cannot be asked at all, and closes the sheet', async () => {
      const props = propsOf(buyerOf({ book: [HOME] }));
      const { container } = render(<CheckoutPageWithPayment {...props} />, ALL_ON);
      await buttonShown(container);
      expressGroup().submit.mockImplementation(() => Promise.reject(new Error('offline')));
      press();
      const ev = await approve();
      await waitFor(() => expect(ev.paymentFailed).toHaveBeenCalledTimes(1));
      expect(props.onInitiateOrder).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'HeroDrop.checkoutWallets.problem.notStarted'
      );
    });

    it('starts nothing when the total is no longer the one the sheet showed', async () => {
      const props = propsOf(buyerOf({ book: [HOME] }));
      const { container, rerender } = render(<CheckoutPageWithPayment {...props} />, ALL_ON);
      await buttonShown(container);
      press();
      // The sheet is open with $65.00 when the page's total becomes $68.00
      rerender(
        <CheckoutPageWithPayment
          {...props}
          speculatedTransaction={createTransaction({
            id: 'tx1',
            lineItems,
            total: new Money(6800, 'USD'),
          })}
        />
      );
      expect(expressGroup().update).not.toHaveBeenCalled();
      const ev = await approve();

      expect(ev.paymentFailed).toHaveBeenCalledTimes(1);
      expect(expressGroup().submit).not.toHaveBeenCalled();
      expect(props.onInitiateOrder).not.toHaveBeenCalled();
      expect(props.onConfirmCardPayment).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'HeroDrop.checkoutWallets.problem.totalChanged'
      );
      // The sheet has closed: the button has the new total for the next press
      expect(expressGroup().update).toHaveBeenCalledWith({ amount: 6800, currency: 'usd' });
    });

    it('pays an order that was already started (a card was declined first)', async () => {
      const before = orderedProps(buyerOf({ book: [HOME] }));
      const props = { ...before, pageData: { ...before.pageData, transaction: startedOrder() } };
      const { container } = render(<CheckoutPageWithPayment {...props} />, ALL_ON);
      await buttonShown(container);
      press();
      const ev = await approve();
      await waitFor(() => expect(props.onConfirmPayment).toHaveBeenCalledTimes(1));
      // The order exists: it is not started a second time
      expect(props.onInitiateOrder).not.toHaveBeenCalled();
      expect(steps).toEqual([
        'stripe checks the wallet',
        'stripe confirms the payment',
        'sharetribe confirms the order',
      ]);
      expect(stripe.retrievePaymentIntent).toHaveBeenCalledWith(SECRET);
      expect(props.onConfirmCardPayment).toHaveBeenCalledWith(
        expect.objectContaining({
          elements: expressGroup(),
          stripePaymentIntentClientSecret: SECRET,
        })
      );
      expect(ev.paymentFailed).not.toHaveBeenCalled();
    });
  });

  describe('an order that was started with a card the buyer chose to save', () => {
    const keepsCard = { status: 'requires_payment_method', setup_future_usage: 'off_session' };

    it('keeps the wallet closed and says the order is finished with a card', async () => {
      const before = propsOf(buyerOf({ book: [HOME] }));
      const props = {
        ...before,
        pageData: { ...before.pageData, transaction: startedOrder() },
        paymentIntent: keepsCard,
      };
      const { container } = render(<CheckoutPageWithPayment {...props} />, ALL_ON);
      await buttonShown(container);
      const click = press();
      expect(click.resolve).not.toHaveBeenCalled();
      expect(click.reject).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('alert')).toHaveTextContent(
        'HeroDrop.checkoutWallets.problem.cardOnly'
      );
      expect(props.onConfirmCardPayment).not.toHaveBeenCalled();
    });

    it('knows it from the declined card too', async () => {
      const before = propsOf(buyerOf({ book: [HOME] }));
      const props = {
        ...before,
        pageData: { ...before.pageData, transaction: startedOrder() },
        confirmCardPaymentError: { type: 'card_error', payment_intent: keepsCard },
      };
      const { container } = render(<CheckoutPageWithPayment {...props} />, ALL_ON);
      await buttonShown(container);
      expect(press().resolve).not.toHaveBeenCalled();
      // (the declined card has a message of its own on the page)
      expect(screen.getByText('HeroDrop.checkoutWallets.problem.cardOnly')).toBeInTheDocument();
    });

    it("is stopped before Stripe is asked to confirm, even when the page didn't know", async () => {
      stripe.retrievePaymentIntent = jest.fn(() => Promise.resolve({ paymentIntent: keepsCard }));
      const before = propsOf(buyerOf({ book: [HOME] }));
      const props = { ...before, pageData: { ...before.pageData, transaction: startedOrder() } };
      const { container } = render(<CheckoutPageWithPayment {...props} />, ALL_ON);
      await buttonShown(container);
      expect(press().resolve).toHaveBeenCalledTimes(1);
      const ev = await approve();
      await waitFor(() => expect(ev.paymentFailed).toHaveBeenCalledTimes(1));
      expect(props.onConfirmCardPayment).not.toHaveBeenCalled();
      expect(props.onConfirmPayment).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'HeroDrop.checkoutWallets.problem.cardOnly'
      );
    });

    it('is stopped the same way with the older button', async () => {
      const before = propsOf(buyerOf({ book: [HOME] }));
      const props = {
        ...before,
        pageData: { ...before.pageData, transaction: startedOrder() },
        paymentIntent: keepsCard,
      };
      const { container } = render(<CheckoutPageWithPayment {...props} />, OLD_BUTTON);
      await waitFor(() =>
        expect(container.querySelector('#CheckoutPagePaymentForm-prb')).toBeInTheDocument()
      );
      const click = { preventDefault: jest.fn() };
      const oldButton = stripe.created.find(el => el.type === 'paymentRequestButton');
      act(() => oldButton.report('click', click));
      expect(click.preventDefault).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('alert')).toHaveTextContent(
        'HeroDrop.checkoutWallets.problem.cardOnly'
      );
    });
  });

  // Klarna at checkout (CHECKOUT_KLARNA) puts "Card" or "Klarna" right under the wallet button
  describe('with Klarna at checkout on as well', () => {
    const WITH_KLARNA = {
      initialState: {
        capeswapBuying: {
          switches: {
            checkoutFast: true,
            checkoutWallets: true,
            checkoutWalletsExpress: true,
            checkoutKlarna: true,
          },
        },
      },
    };
    const klarnaRadio = () =>
      screen.getByRole('radio', { name: /HeroDrop\.checkoutKlarna\.klarna/ });

    it('says "Or pay another way" between the button and "Card" or "Klarna"', async () => {
      const props = propsOf(buyerOf({ book: [HOME] }));
      const { container } = render(<CheckoutPageWithPayment {...props} />, WITH_KLARNA);
      await buttonShown(container);
      expect(klarnaRadio()).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.checkoutWallets.orOther')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkoutWallets.orCard')).not.toBeInTheDocument();
    });

    it('pays a wallet order as a card order, even while Klarna is the picked choice', async () => {
      const props = orderedProps(buyerOf({ book: [HOME] }), {
        onConfirmRedirectPayment: jest.fn(),
      });
      const { container } = render(<CheckoutPageWithPayment {...props} />, WITH_KLARNA);
      await buttonShown(container);
      await act(async () => {
        await userEvent.click(klarnaRadio());
      });
      expect(klarnaRadio()).toBeChecked();
      // The button is still there, with the same words under it
      expect(screen.getByText('HeroDrop.checkoutWallets.orOther')).toBeInTheDocument();

      const click = press();
      expect(click.resolve).toHaveBeenCalledTimes(1);
      const ev = await approve();
      await waitFor(() => expect(props.history.push).toHaveBeenCalled());

      // The card's step, and nothing on the order says Klarna
      expect(props.onInitiateOrder).toHaveBeenCalledTimes(1);
      const [orderParams, , , transition] = props.onInitiateOrder.mock.calls[0];
      expect(transition).toBe('transition/request-payment');
      expect(orderParams.protectedData.checkoutPaymentMethod).toBeUndefined();
      expect(orderParams.paymentMethodTypes).toBeUndefined();
      expect(orderParams.expectedPayinTotal).toEqual({ amount: 6500, currency: 'USD' });
      // Stripe confirms with the wallet, and nobody is sent to Klarna's page
      expect(props.onConfirmCardPayment).toHaveBeenCalledTimes(1);
      expect(props.onConfirmRedirectPayment).not.toHaveBeenCalled();
      expect(props.onConfirmPayment.mock.calls[0][1]).toBe('transition/confirm-payment');
      expect(ev.paymentFailed).not.toHaveBeenCalled();
      expect(props.history.push).toHaveBeenCalledWith('/order/tx-started');
      expect(props.history.replace).not.toHaveBeenCalled();
    });
  });
});
