import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { fakeStripe } from '../../../util/testStripe';
import { types as sdkTypes } from '../../../util/sdkLoader';
import configBuying from '../../../config/configCapeSwapBuying';

import StripePaymentForm from './StripePaymentForm';

const { screen, act, waitFor } = testingLibrary;
const { Money } = sdkTypes;

// CapeSwap Apple Pay and Google Pay (Build 2, CHECKOUT_WALLETS): the payment form with the
// switch on. The stand-in for Stripe says which wallet the browser has. In tests a message
// shows as its own name.

const GOOGLE = { applePay: false, googlePay: true, link: false };
const APPLE = { applePay: true, googlePay: false, link: false };
const SEEN_KEY = configBuying.wallets.seenKey;

const homeValues = {
  name: 'Bea Buyer',
  recipientName: 'Bea Buyer',
  recipientAddressLine1: '215 Clayton St',
  recipientPostal: '94117',
  recipientCity: 'San Francisco',
  recipientState: 'CA',
  recipientCountry: 'US',
};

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

// What the page passes while CHECKOUT_WALLETS is on
const walletProps = more => ({
  wallets: { beforeOpen: jest.fn(() => true), registerOpen: jest.fn(), problem: null },
  payinTotal: new Money(6500, 'USD'),
  stripeCountry: 'US',
  providerStripeAccountId: 'acct_1TestSellerAccount',
  onPRBPaymentMethod: jest.fn(),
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
    totalPrice="$65.00"
    locale="en"
    marketplaceName="CapeSwap"
    processName="default-purchase"
    providerDisplayName="Seller"
    checkoutPaymentMethod="card"
    initialValues={{ name: 'Bea Buyer', recipientName: 'Bea Buyer' }}
    {...props}
  />
);

// Stripe's answer to "does this browser have a wallet?" arrives a moment after the page
const settle = () => act(() => Promise.resolve());

describe('StripePaymentForm with Apple Pay and Google Pay', () => {
  let stripe;

  const useStripe = wallet => {
    stripe = fakeStripe({ wallet });
    window.Stripe = jest.fn(() => stripe);
  };
  const request = () => stripe.requests[0];
  const walletButton = () => stripe.created.find(el => el.type === 'paymentRequestButton');
  const buttonPlace = container => container.querySelector('#TestCheckoutForm-prb');

  beforeEach(() => {
    window.localStorage.removeItem(SEEN_KEY);
    useStripe(GOOGLE);
  });

  afterEach(() => {
    delete window.Stripe;
    window.localStorage.removeItem(SEEN_KEY);
  });

  describe('while the switch is off', () => {
    it('is the form it was: no wallet is asked for and nothing is drawn', async () => {
      const { container } = render(formOf());
      await settle();
      expect(stripe.paymentRequest).not.toHaveBeenCalled();
      expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkoutWallets.orCard')).not.toBeInTheDocument();
      expect(buttonPlace(container)).not.toBeInTheDocument();
      expect(window.localStorage.getItem(SEEN_KEY)).toBe(null);
    });

    it('stays that way even if a seller account were passed without the switch', async () => {
      const { wallets, ...withoutSwitch } = walletProps();
      render(formOf(withoutSwitch));
      await settle();
      expect(stripe.paymentRequest).not.toHaveBeenCalled();
      expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
    });
  });

  describe('what Stripe is asked', () => {
    it("is Sharetribe's guide: the total, on behalf of the seller, only Apple Pay and Google Pay", async () => {
      render(formOf(walletProps()));
      await settle();
      expect(stripe.paymentRequest).toHaveBeenCalledTimes(1);
      expect(stripe.paymentRequest).toHaveBeenCalledWith({
        country: 'US',
        currency: 'usd',
        total: { label: 'CapeSwap', amount: 6500 },
        requestPayerEmail: true,
        onBehalfOf: 'acct_1TestSellerAccount',
        disableWallets: ['link', 'browserCard'],
      });
      // The shipping address comes from the page, as with a card: the wallet is not asked for one
      expect(request().options.requestShipping).toBeUndefined();
    });

    it('waits for the seller account and for the total', async () => {
      const { rerender } = render(
        formOf(walletProps({ providerStripeAccountId: undefined, payinTotal: null }))
      );
      await settle();
      expect(stripe.paymentRequest).not.toHaveBeenCalled();

      rerender(formOf(walletProps({ payinTotal: null })));
      await settle();
      expect(stripe.paymentRequest).not.toHaveBeenCalled();

      rerender(formOf(walletProps()));
      await settle();
      expect(stripe.paymentRequest).toHaveBeenCalledTimes(1);
    });

    it('asks nothing for a listing without a wallet button (no seller account)', async () => {
      render(formOf(walletProps({ providerStripeAccountId: null })));
      await settle();
      expect(stripe.paymentRequest).not.toHaveBeenCalled();
      expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
    });
  });

  describe('where and when the button shows', () => {
    it('shows only once the shipping address is complete, with a note in its place before', async () => {
      const { container } = render(formOf(walletProps()));
      await settle();
      expect(
        screen.getByRole('heading', { name: 'HeroDrop.checkoutWallets.heading' })
      ).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.checkoutWallets.needAddress')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.checkoutWallets.orCard')).toBeInTheDocument();
      expect(buttonPlace(container)).not.toBeInTheDocument();
      expect(walletButton().mount).not.toHaveBeenCalled();
    });

    it('shows with a complete typed address, first in the payment part, above the card form', async () => {
      const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      const place = buttonPlace(container);
      expect(place).toBeInTheDocument();
      expect(walletButton().mount).toHaveBeenCalledWith(place);
      expect(walletButton().options.paymentRequest).toBe(request());
      expect(screen.queryByText('HeroDrop.checkoutWallets.needAddress')).not.toBeInTheDocument();

      const heading = screen.getByRole('heading', { name: 'HeroDrop.checkoutWallets.heading' });
      const orCard = screen.getByText('HeroDrop.checkoutWallets.orCard');
      const cardNumber = container.querySelector('[data-card-field="number"]');
      const address = container.querySelector('input[name="recipientAddressLine1"]');
      const follows = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); // eslint-disable-line no-bitwise
      // Shipping address, "Express checkout", the button, "Or pay with card", the card
      expect(follows(address, heading)).toBe(true);
      expect(follows(heading, place)).toBe(true);
      expect(follows(place, orCard)).toBe(true);
      expect(follows(orCard, cardNumber)).toBe(true);
    });

    it('goes away again when the address stops being complete', async () => {
      const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      expect(buttonPlace(container)).toBeInTheDocument();
      const street = container.querySelector('input[name="recipientAddressLine1"]');
      const user = testingLibrary.userEvent.setup();
      await user.clear(street);
      expect(buttonPlace(container)).not.toBeInTheDocument();
      expect(walletButton().unmount).toHaveBeenCalled();
      expect(screen.getByText('HeroDrop.checkoutWallets.needAddress')).toBeInTheDocument();

      await user.type(street, '1 Market St');
      expect(buttonPlace(container)).toBeInTheDocument();
      expect(walletButton().mount).toHaveBeenCalledTimes(2);
    });

    it('shows with a saved address that is chosen (faster checkout on)', async () => {
      const { container } = render(
        formOf({
          ...walletProps(),
          fast: fastOf({ addressBook: [HOME], initialAddressId: HOME.id }),
          initialValues: homeValues,
        })
      );
      await settle();
      expect(buttonPlace(container)).toBeInTheDocument();
      expect(walletButton().mount).toHaveBeenCalled();
    });

    it("stays off the faster checkout's short review screen", async () => {
      const { container } = render(
        formOf({
          ...walletProps(),
          fast: fastOf({ addressBook: [HOME], initialAddressId: HOME.id, reviewMode: true }),
          initialValues: homeValues,
        })
      );
      await settle();
      expect(buttonPlace(container)).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
    });

    it('needs no address for an order that is not shipped, or one that was already started', async () => {
      const { container } = render(formOf({ ...walletProps(), askShippingDetails: false }));
      await settle();
      expect(buttonPlace(container)).toBeInTheDocument();
    });

    it('draws nothing in a browser without a wallet', async () => {
      useStripe(null);
      const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      expect(stripe.paymentRequest).toHaveBeenCalledTimes(1);
      expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkoutWallets.orCard')).not.toBeInTheDocument();
      expect(buttonPlace(container)).not.toBeInTheDocument();
      expect(walletButton()).toBeUndefined();
    });

    it('draws nothing when the browser only has Link', async () => {
      useStripe({ applePay: false, googlePay: false, link: true });
      const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
      expect(buttonPlace(container)).not.toBeInTheDocument();
    });

    it('shows for Apple Pay too', async () => {
      useStripe(APPLE);
      const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      expect(buttonPlace(container)).toBeInTheDocument();
      expect(window.localStorage.getItem(SEEN_KEY)).toBe('applePay');
    });

    it('has the height its place is kept free with', async () => {
      render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      expect(walletButton().options.style.paymentRequestButton.height).toBe('48px');
    });
  });

  describe("keeping the button's place free while the page loads", () => {
    it('keeps it in a browser that had a wallet last time, until Stripe answers', async () => {
      window.localStorage.setItem(SEEN_KEY, 'googlePay');
      let answer;
      useStripe(
        new Promise(resolve => {
          answer = resolve;
        })
      );
      const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
      expect(
        screen.getByRole('heading', { name: 'HeroDrop.checkoutWallets.heading' })
      ).toBeInTheDocument();
      expect(buttonPlace(container)).not.toBeInTheDocument();
      expect(container.querySelector('[aria-hidden="true"].walletButton')).toBeInTheDocument();

      await act(async () => answer(GOOGLE));
      expect(buttonPlace(container)).toBeInTheDocument();
    });

    it('gives the place back when the wallet is gone, and forgets it', async () => {
      window.localStorage.setItem(SEEN_KEY, 'googlePay');
      useStripe(null);
      render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
      expect(window.localStorage.getItem(SEEN_KEY)).toBe(null);
    });

    it('keeps nothing in a browser that never had a wallet', () => {
      useStripe(new Promise(() => {}));
      render(formOf({ ...walletProps(), initialValues: homeValues }));
      expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
    });

    it('remembers the wallet for the next visit', async () => {
      render(formOf(walletProps()));
      await settle();
      expect(window.localStorage.getItem(SEEN_KEY)).toBe('googlePay');
    });
  });

  describe('the total in the wallet', () => {
    it('follows the order total', async () => {
      const props = walletProps();
      const { rerender } = render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      expect(request().update).not.toHaveBeenCalled();

      // A box protector was added: $68.00
      rerender(formOf({ ...props, initialValues: homeValues, payinTotal: new Money(6800, 'USD') }));
      expect(request().update).toHaveBeenCalledTimes(1);
      expect(request().update).toHaveBeenCalledWith({
        currency: 'usd',
        total: { label: 'CapeSwap', amount: 6800 },
      });

      // The same total again: Stripe is not told twice
      rerender(formOf({ ...props, initialValues: homeValues, payinTotal: new Money(6800, 'USD') }));
      expect(request().update).toHaveBeenCalledTimes(1);
    });

    it('keeps the last total while a new price is on its way, and takes no press', async () => {
      const props = walletProps();
      const { rerender } = render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      rerender(formOf({ ...props, initialValues: homeValues, payinTotal: null }));
      expect(request().update).not.toHaveBeenCalled();
      const click = { preventDefault: jest.fn() };
      act(() => walletButton().report('click', click));
      expect(click.preventDefault).toHaveBeenCalled();
      expect(props.wallets.beforeOpen).not.toHaveBeenCalled();
    });
  });

  describe('a press on the button', () => {
    const press = () => {
      const click = { preventDefault: jest.fn() };
      act(() => walletButton().report('click', click));
      return click;
    };

    it("opens the wallet's sheet when the order is ready", async () => {
      const props = walletProps();
      render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      const click = press();
      expect(props.wallets.beforeOpen).toHaveBeenCalledTimes(1);
      expect(click.preventDefault).not.toHaveBeenCalled();
    });

    it('does nothing while a payment or a new price is on its way', async () => {
      const props = walletProps();
      render(formOf({ ...props, initialValues: homeValues, inProgress: true }));
      await settle();
      const click = press();
      expect(click.preventDefault).toHaveBeenCalled();
      expect(props.wallets.beforeOpen).not.toHaveBeenCalled();
    });

    it("stays closed when the page's own checks say so (a gift message, the budget note)", async () => {
      const props = walletProps();
      props.wallets.beforeOpen = jest.fn(() => false);
      render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      const click = press();
      expect(props.wallets.beforeOpen).toHaveBeenCalledTimes(1);
      expect(click.preventDefault).toHaveBeenCalled();
    });

    it('does not open a second sheet on top of the first', async () => {
      const props = walletProps();
      render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      expect(press().preventDefault).not.toHaveBeenCalled();
      expect(press().preventDefault).toHaveBeenCalled();
      // The buyer closed the sheet: the button works again
      act(() => request().report('cancel'));
      expect(press().preventDefault).not.toHaveBeenCalled();
    });

    it('hands the page a way to open the sheet ("Buy anyway" on the budget note)', async () => {
      const props = walletProps();
      render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      expect(props.wallets.registerOpen).toHaveBeenCalledTimes(1);
      const open = props.wallets.registerOpen.mock.calls[0][0];
      act(() => open());
      expect(request().show).toHaveBeenCalledTimes(1);
    });

    it('does not open that way while a payment or a new price is on its way', async () => {
      const props = walletProps();
      render(formOf({ ...props, initialValues: homeValues, inProgress: true }));
      await settle();
      const open = props.wallets.registerOpen.mock.calls[0][0];
      act(() => open());
      expect(request().show).not.toHaveBeenCalled();
    });
  });

  describe('a payment approved in the wallet', () => {
    it('goes to the page with the address in the form and the amount the sheet showed', async () => {
      const props = walletProps();
      render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      act(() => walletButton().report('click', { preventDefault: jest.fn() }));

      const ev = { paymentMethod: { id: 'pm_wallet' }, complete: jest.fn() };
      act(() => request().report('paymentmethod', ev));
      expect(props.onPRBPaymentMethod).toHaveBeenCalledTimes(1);
      const [event, stripeGiven, formValues, amount] = props.onPRBPaymentMethod.mock.calls[0];
      expect(event.paymentMethod).toEqual({ id: 'pm_wallet' });
      expect(stripeGiven).toBe(stripe);
      expect(formValues).toMatchObject(homeValues);
      expect(amount).toBe(6500);

      // The sheet is told once, whatever the page says after that
      event.complete('success');
      event.complete('fail');
      expect(ev.complete).toHaveBeenCalledTimes(1);
      expect(ev.complete).toHaveBeenCalledWith('success');
    });

    it('takes a new total only after the sheet has closed', async () => {
      const props = walletProps();
      const { rerender } = render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      act(() => walletButton().report('click', { preventDefault: jest.fn() }));
      const ev = { paymentMethod: { id: 'pm_wallet' }, complete: jest.fn() };
      act(() => request().report('paymentmethod', ev));
      const [event] = props.onPRBPaymentMethod.mock.calls[0];

      rerender(formOf({ ...props, initialValues: homeValues, payinTotal: new Money(6800, 'USD') }));
      expect(request().update).not.toHaveBeenCalled();
      act(() => event.complete('fail'));
      expect(request().update).toHaveBeenCalledWith({
        currency: 'usd',
        total: { label: 'CapeSwap', amount: 6800 },
      });
    });

    it('says so next to the button when the total had changed', async () => {
      const props = walletProps();
      props.wallets.problem = 'totalChanged';
      render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'HeroDrop.checkoutWallets.problem.totalChanged'
      );
    });
  });

  it('leaves the card form alone when Stripe refuses to make a wallet payment', async () => {
    stripe.paymentRequest.mockImplementation(() => {
      throw new Error('IntegrationError: unsupported currency');
    });
    const props = walletProps();
    const { container, rerender } = render(formOf({ ...props, initialValues: homeValues }));
    await settle();
    expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
    expect(container.querySelector('[data-card-field="number"]')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'StripePaymentForm.submitPaymentInfo' })
    ).toBeInTheDocument();
    // It is not tried again with every change on the page
    rerender(formOf({ ...props, initialValues: homeValues, payinTotal: new Money(6800, 'USD') }));
    expect(stripe.paymentRequest).toHaveBeenCalledTimes(1);
  });

  it('tidies up when the form goes away', async () => {
    const { unmount } = render(formOf({ ...walletProps(), initialValues: homeValues }));
    await settle();
    const made = request();
    const button = walletButton();
    expect(made.listenerCount('paymentmethod')).toBe(1);
    unmount();
    expect(button.unmount).toHaveBeenCalled();
    expect(made.listenerCount('paymentmethod')).toBe(0);
    expect(made.listenerCount('cancel')).toBe(0);
  });

  it('waits for Stripe to load before it asks', async () => {
    delete window.Stripe;
    render(formOf(walletProps()));
    await settle();
    expect(stripe.paymentRequest).not.toHaveBeenCalled();
    await waitFor(() => expect(stripe.paymentRequest).not.toHaveBeenCalled());
  });
});
