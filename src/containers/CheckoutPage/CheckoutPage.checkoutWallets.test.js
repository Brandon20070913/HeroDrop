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

// CapeSwap Apple Pay and Google Pay (Build 2, CHECKOUT_WALLETS): the checkout page with the
// switch on and off, and a wallet payment from the press on the button to the placed order.
// The stand-in for Stripe says the browser has Google Pay. In tests a message shows as its own
// name.

const GOOGLE = { applePay: false, googlePay: true, link: false };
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

const switches = (checkoutFast, checkoutWallets) => ({
  initialState: { capeswapBuying: { switches: { checkoutFast, checkoutWallets } } },
});
const WALLETS_ON = switches(false, true);
const BOTH_ON = switches(true, true);
const FAST_ONLY = switches(true, false);
const ALL_OFF = switches(false, false);

describe('CheckoutPage with Apple Pay and Google Pay', () => {
  let stripe;
  let walletAsks;

  const request = () => stripe.requests[0];
  const walletButton = () => stripe.created.find(el => el.type === 'paymentRequestButton');
  const cardFields = () => stripe.created.filter(el => el.type !== 'paymentRequestButton');
  const buttonPlace = container => container.querySelector('#CheckoutPagePaymentForm-prb');

  beforeEach(() => {
    window.matchMedia = jest.fn(() => ({
      matches: true,
      addEventListener: noop,
      removeEventListener: noop,
    }));
    stripe = fakeStripe({ wallet: GOOGLE });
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
    sessionStorageKey: 'CheckoutPageWalletsTest',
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

  // The page asks the server for the seller account, Stripe says the browser has a wallet, and
  // the button is drawn
  const buttonShown = async container => {
    await waitFor(() => expect(buttonPlace(container)).toBeInTheDocument());
    expect(walletButton().mount).toHaveBeenCalled();
  };

  const press = () => {
    const click = { preventDefault: jest.fn() };
    act(() => walletButton().report('click', click));
    return click;
  };

  // The buyer approves the payment in the wallet's sheet
  const approve = async () => {
    const ev = { paymentMethod: { id: 'pm_wallet' }, complete: jest.fn() };
    await act(async () => {
      request().report('paymentmethod', ev);
    });
    return ev;
  };

  describe('while the switch is off', () => {
    it.each([
      ['every switch is off', ALL_OFF],
      ['only the faster checkout is on', FAST_ONLY],
      ['nothing says a switch is on', undefined],
    ])('asks nothing and draws nothing when %s', async (name, options) => {
      const { container } = render(
        <CheckoutPageWithPayment {...propsOf(buyerOf({ book: [HOME] }))} />,
        options
      );
      await act(() => Promise.resolve());
      expect(walletAsks).toEqual([]);
      expect(stripe.paymentRequest).not.toHaveBeenCalled();
      expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
      expect(buttonPlace(container)).not.toBeInTheDocument();
    });
  });

  describe('the button', () => {
    it("asks the server for the seller's account once, by the listing", async () => {
      const { container } = render(
        <CheckoutPageWithPayment {...propsOf(buyerOf({ book: [HOME] }))} />,
        BOTH_ON
      );
      await buttonShown(container);
      expect(walletAsks).toEqual([{ listingId: 'listing1' }]);
      expect(stripe.paymentRequest).toHaveBeenCalledTimes(1);
      expect(request().options).toMatchObject({
        country: 'US',
        currency: 'usd',
        total: { amount: 6500 },
        onBehalfOf: SELLER_ACCOUNT,
        disableWallets: ['link', 'browserCard'],
      });
    });

    it('shows with a saved address, under "Express checkout" and above "Or pay with card"', async () => {
      const { container } = render(
        <CheckoutPageWithPayment {...propsOf(buyerOf({ book: [HOME] }))} />,
        BOTH_ON
      );
      await buttonShown(container);
      expect(
        screen.getByRole('heading', { name: 'HeroDrop.checkoutWallets.heading' })
      ).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.checkoutWallets.orCard')).toBeInTheDocument();
    });

    it('shows before any address is typed, in the checkout without the faster checkout', async () => {
      const { container } = render(<CheckoutPageWithPayment {...propsOf(buyerOf())} />, WALLETS_ON);
      await buttonShown(container);
      expect(container.querySelector('input[name="recipientAddressLine1"]')).toHaveValue('');
      expect(screen.queryByText('HeroDrop.checkoutWallets.addressFirst')).not.toBeInTheDocument();
    });

    it('shows no button when the server names no seller account', async () => {
      window.fetch = jest.fn(() =>
        Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, account: null }) })
      );
      const { container } = render(
        <CheckoutPageWithPayment {...propsOf(buyerOf({ book: [HOME] }))} />,
        BOTH_ON
      );
      await act(() => Promise.resolve());
      await act(() => Promise.resolve());
      expect(stripe.paymentRequest).not.toHaveBeenCalled();
      expect(buttonPlace(container)).not.toBeInTheDocument();
    });
  });

  describe('a wallet payment', () => {
    it("places the order with Sharetribe's own payment, in the two steps of the guide", async () => {
      const props = propsOf(buyerOf({ book: [HOME] }));
      const { container } = render(<CheckoutPageWithPayment {...props} />, BOTH_ON);
      await buttonShown(container);
      expect(press().preventDefault).not.toHaveBeenCalled();
      const ev = await approve();
      await waitFor(() => expect(props.history.push).toHaveBeenCalled());

      // Step 1: Sharetribe starts the order (and makes the payment for it), with the address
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

      // Step 2: that payment is confirmed with the wallet's card, without anything opening on
      // top of the wallet's sheet
      expect(props.onConfirmCardPayment).toHaveBeenCalledTimes(1);
      expect(props.onConfirmCardPayment).toHaveBeenCalledWith({
        stripe,
        stripePaymentIntentClientSecret: SECRET,
        paymentParams: { payment_method: 'pm_wallet' },
        confirmOptions: { handleActions: false },
        orderId: new UUID('tx-started'),
      });
      expect(ev.complete).toHaveBeenCalledTimes(1);
      expect(ev.complete).toHaveBeenCalledWith('success');

      // Step 3: Sharetribe confirms the order, and the buyer lands on it
      expect(props.onConfirmPayment).toHaveBeenCalledTimes(1);
      expect(props.onConfirmPayment.mock.calls[0][1]).toBe('transition/confirm-payment');
      expect(props.onSavePaymentMethod).not.toHaveBeenCalled();
      expect(props.history.push).toHaveBeenCalledWith('/order/tx-started');
    });

    it('asks for the same order a card payment asks for', async () => {
      const user = userEvent.setup();
      // With a card
      const card = propsOf(buyerOf({ book: [HOME] }));
      const first = render(<CheckoutPageWithPayment {...card} />, BOTH_ON);
      await buttonShown(first.container);
      act(() => cardFields().forEach(field => field.report('change', { complete: true })));
      await user.click(screen.getAllByRole('button', { name: 'HeroDrop.checkoutFast.pay' })[0]);
      await waitFor(() => expect(card.onInitiateOrder).toHaveBeenCalledTimes(1));
      first.unmount();

      // With the wallet
      stripe = fakeStripe({ wallet: GOOGLE });
      window.Stripe = jest.fn(() => stripe);
      window.sessionStorage.clear();
      const wallet = propsOf(buyerOf({ book: [HOME] }));
      const second = render(<CheckoutPageWithPayment {...wallet} />, BOTH_ON);
      await buttonShown(second.container);
      press();
      await approve();
      await waitFor(() => expect(wallet.onInitiateOrder).toHaveBeenCalledTimes(1));

      expect(wallet.onInitiateOrder.mock.calls[0]).toEqual(card.onInitiateOrder.mock.calls[0]);
    });

    it("lets the bank's extra check run after the wallet's sheet has closed", async () => {
      const props = propsOf(buyerOf({ book: [HOME] }), {
        onConfirmCardPayment: jest
          .fn()
          .mockResolvedValueOnce({
            transactionId: new UUID('tx-started'),
            paymentIntent: { status: 'requires_action' },
          })
          .mockResolvedValueOnce({
            transactionId: new UUID('tx-started'),
            paymentIntent: { status: 'requires_capture' },
          }),
      });
      const { container } = render(<CheckoutPageWithPayment {...props} />, BOTH_ON);
      await buttonShown(container);
      press();
      const ev = await approve();
      await waitFor(() => expect(props.onConfirmPayment).toHaveBeenCalledTimes(1));

      expect(props.onConfirmCardPayment).toHaveBeenCalledTimes(2);
      // The second time Stripe is left to show the bank's check: nothing is passed along
      expect(props.onConfirmCardPayment.mock.calls[1][0]).toEqual({
        stripe,
        stripePaymentIntentClientSecret: SECRET,
        orderId: new UUID('tx-started'),
      });
      expect(ev.complete).toHaveBeenCalledTimes(1);
      expect(ev.complete).toHaveBeenCalledWith('success');
    });

    it('tells the wallet when its card is declined, and nothing is confirmed', async () => {
      const declined = { type: 'card_error', code: 'card_declined', message: 'Declined.' };
      const props = propsOf(buyerOf({ book: [HOME] }), {
        onConfirmCardPayment: jest.fn(() => Promise.reject(declined)),
      });
      const { container } = render(<CheckoutPageWithPayment {...props} />, BOTH_ON);
      await buttonShown(container);
      press();
      const ev = await approve();
      await waitFor(() => expect(ev.complete).toHaveBeenCalled());
      expect(ev.complete).toHaveBeenCalledTimes(1);
      expect(ev.complete).toHaveBeenCalledWith('fail');
      expect(props.onConfirmPayment).not.toHaveBeenCalled();
      expect(props.history.push).not.toHaveBeenCalled();
    });

    it('tells the wallet when the order could not be started (the item just sold)', async () => {
      const props = propsOf(buyerOf({ book: [HOME] }), {
        onInitiateOrder: jest.fn(() => Promise.reject(new Error('sold'))),
      });
      const { container } = render(<CheckoutPageWithPayment {...props} />, BOTH_ON);
      await buttonShown(container);
      press();
      const ev = await approve();
      await waitFor(() => expect(ev.complete).toHaveBeenCalled());
      expect(ev.complete).toHaveBeenCalledTimes(1);
      expect(ev.complete).toHaveBeenCalledWith('fail');
      expect(props.onConfirmCardPayment).not.toHaveBeenCalled();
      expect(props.onConfirmPayment).not.toHaveBeenCalled();
    });

    it('starts nothing when the total is no longer the one the sheet showed', async () => {
      const props = propsOf(buyerOf({ book: [HOME] }));
      const { container, rerender } = render(<CheckoutPageWithPayment {...props} />, BOTH_ON);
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
      expect(request().update).not.toHaveBeenCalled();
      const ev = await approve();

      expect(ev.complete).toHaveBeenCalledTimes(1);
      expect(ev.complete).toHaveBeenCalledWith('fail');
      expect(props.onInitiateOrder).not.toHaveBeenCalled();
      expect(props.onConfirmCardPayment).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'HeroDrop.checkoutWallets.problem.totalChanged'
      );
      // The sheet has closed: the wallet has the new total for the next press
      expect(request().update).toHaveBeenCalledWith({
        currency: 'usd',
        total: { label: expect.any(String), amount: 6800 },
      });
    });

    it('pays an order that was already started (a card was declined first)', async () => {
      const before = propsOf(buyerOf({ book: [HOME] }));
      const props = { ...before, pageData: { ...before.pageData, transaction: startedOrder() } };
      const { container } = render(<CheckoutPageWithPayment {...props} />, BOTH_ON);
      await buttonShown(container);
      press();
      const ev = await approve();
      await waitFor(() => expect(props.onConfirmPayment).toHaveBeenCalledTimes(1));
      // The order exists: it is not started a second time
      expect(props.onInitiateOrder).not.toHaveBeenCalled();
      expect(props.onConfirmCardPayment).toHaveBeenCalledWith(
        expect.objectContaining({
          stripePaymentIntentClientSecret: SECRET,
          paymentParams: { payment_method: 'pm_wallet' },
          confirmOptions: { handleActions: false },
        })
      );
      expect(ev.complete).toHaveBeenCalledWith('success');
    });
  });

  // "Save card details for future orders" was ticked when the order was started with a typed
  // card. Stripe keeps the card of such a payment for later, and a wallet's card is never
  // saved: the order is finished with a card.
  describe('an order that was started with a card the buyer chose to save', () => {
    const keepsCard = { status: 'requires_payment_method', setup_future_usage: 'off_session' };
    const plain = { status: 'requires_payment_method', setup_future_usage: null };
    const startedProps = (more = {}) => {
      const before = propsOf(buyerOf({ book: [HOME] }));
      return {
        ...before,
        pageData: { ...before.pageData, transaction: startedOrder() },
        ...more,
      };
    };

    it('keeps the wallet closed and says the order is finished with a card', async () => {
      const props = startedProps({ paymentIntent: keepsCard });
      const { container } = render(<CheckoutPageWithPayment {...props} />, BOTH_ON);
      await buttonShown(container);
      expect(press().preventDefault).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('alert')).toHaveTextContent(
        'HeroDrop.checkoutWallets.problem.cardOnly'
      );
      expect(props.onConfirmCardPayment).not.toHaveBeenCalled();
    });

    it('knows it from the declined card too', async () => {
      const props = startedProps({
        confirmCardPaymentError: { type: 'card_error', payment_intent: keepsCard },
      });
      const { container } = render(<CheckoutPageWithPayment {...props} />, BOTH_ON);
      await buttonShown(container);
      expect(press().preventDefault).toHaveBeenCalledTimes(1);
      // (the declined card has a message of its own on the page)
      expect(screen.getByText('HeroDrop.checkoutWallets.problem.cardOnly')).toBeInTheDocument();
      expect(props.onConfirmCardPayment).not.toHaveBeenCalled();
    });

    it("is stopped before Stripe is asked to confirm, even when the page didn't know", async () => {
      stripe.retrievePaymentIntent = jest.fn(() => Promise.resolve({ paymentIntent: keepsCard }));
      const props = startedProps();
      const { container } = render(<CheckoutPageWithPayment {...props} />, BOTH_ON);
      await buttonShown(container);
      expect(press().preventDefault).not.toHaveBeenCalled();
      const ev = await approve();
      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent(
          'HeroDrop.checkoutWallets.problem.cardOnly'
        )
      );
      expect(stripe.retrievePaymentIntent).toHaveBeenCalledWith(SECRET);
      // The wallet's sheet is told once that nothing was paid
      expect(ev.complete).toHaveBeenCalledTimes(1);
      expect(ev.complete).toHaveBeenCalledWith('fail');
      expect(props.onConfirmCardPayment).not.toHaveBeenCalled();
      expect(props.onConfirmPayment).not.toHaveBeenCalled();
    });

    it('pays as before when the started order does not keep its card', async () => {
      stripe.retrievePaymentIntent = jest.fn(() => Promise.resolve({ paymentIntent: plain }));
      const props = startedProps({ paymentIntent: plain });
      const { container } = render(<CheckoutPageWithPayment {...props} />, BOTH_ON);
      await buttonShown(container);
      expect(press().preventDefault).not.toHaveBeenCalled();
      const ev = await approve();
      await waitFor(() => expect(props.onConfirmPayment).toHaveBeenCalledTimes(1));
      expect(props.onConfirmCardPayment).toHaveBeenCalledWith(
        expect.objectContaining({ paymentParams: { payment_method: 'pm_wallet' } })
      );
      expect(ev.complete).toHaveBeenCalledWith('success');
      expect(
        screen.queryByText('HeroDrop.checkoutWallets.problem.cardOnly')
      ).not.toBeInTheDocument();
    });

    it('pays as before when Stripe does not answer the question', async () => {
      stripe.retrievePaymentIntent = jest.fn(() => Promise.reject(new Error('no answer')));
      const props = startedProps();
      const { container } = render(<CheckoutPageWithPayment {...props} />, BOTH_ON);
      await buttonShown(container);
      press();
      const ev = await approve();
      await waitFor(() => expect(props.onConfirmPayment).toHaveBeenCalledTimes(1));
      expect(props.onConfirmCardPayment).toHaveBeenCalledTimes(1);
      expect(ev.complete).toHaveBeenCalledWith('success');
    });

    it('does not ask Stripe about an order that is started by the wallet itself', async () => {
      stripe.retrievePaymentIntent = jest.fn(() => Promise.resolve({ paymentIntent: keepsCard }));
      const props = propsOf(buyerOf({ book: [HOME] }));
      const { container } = render(<CheckoutPageWithPayment {...props} />, BOTH_ON);
      await buttonShown(container);
      press();
      const ev = await approve();
      await waitFor(() => expect(props.onConfirmPayment).toHaveBeenCalledTimes(1));
      expect(props.onInitiateOrder).toHaveBeenCalledTimes(1);
      expect(stripe.retrievePaymentIntent).not.toHaveBeenCalled();
      expect(ev.complete).toHaveBeenCalledWith('success');
    });
  });
});
