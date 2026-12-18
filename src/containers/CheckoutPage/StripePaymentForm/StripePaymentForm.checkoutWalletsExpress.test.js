import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { fakeStripe } from '../../../util/testStripe';
import { types as sdkTypes } from '../../../util/sdkLoader';
import configBuying from '../../../config/configCapeSwapBuying';

import StripePaymentForm from './StripePaymentForm';

const { screen, act, waitFor } = testingLibrary;
const { Money } = sdkTypes;

// CapeSwap Apple Pay and Google Pay on Stripe's Express Checkout Element
// (CHECKOUT_WALLETS_EXPRESS): the payment form with both wallet switches on. The stand-in for
// Stripe reports which wallets the browser has, the way Stripe's button does. In tests a
// message shows as its own name.

const SEEN_KEY = configBuying.wallets.seenKey;
const SELLER = 'acct_1TestSellerAccount';

const available = names => ({
  paymentMethods: ['applePay', 'googlePay', 'link'].reduce(
    (all, name) => ({ ...all, [name]: { available: names.includes(name) } }),
    {}
  ),
});
const GOOGLE = available(['googlePay']);
const APPLE = available(['applePay']);
const BOTH = available(['applePay', 'googlePay']);
const NONE = available([]);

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

// What the page passes while CHECKOUT_WALLETS and CHECKOUT_WALLETS_EXPRESS are both on
const walletProps = more => ({
  wallets: {
    beforeOpen: jest.fn(() => true),
    registerOpen: jest.fn(),
    problem: null,
    express: true,
  },
  payinTotal: new Money(6500, 'USD'),
  stripeCountry: 'US',
  providerStripeAccountId: SELLER,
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

const settle = () => act(() => Promise.resolve());

describe("StripePaymentForm with Stripe's newer wallet button", () => {
  let stripe;

  const expressButton = () => stripe.created.find(el => el.type === 'expressCheckout');
  const expressGroup = () => stripe.groups.find(group => group.options?.mode === 'payment');
  const buttonPlace = container => container.querySelector('#TestCheckoutForm-express');
  const heading = () => screen.queryByRole('heading', { name: 'HeroDrop.checkoutWallets.heading' });
  // Stripe says which wallet buttons it drew
  const stripeSays = wallets =>
    act(() => expressButton().report('availablepaymentmethodschange', wallets));
  const pressOf = type => ({ expressPaymentType: type, resolve: jest.fn(), reject: jest.fn() });
  const press = (type = 'google_pay') => {
    const click = pressOf(type);
    act(() => expressButton().report('click', click));
    return click;
  };
  const opened = click =>
    click.resolve.mock.calls.length === 1 && click.reject.mock.calls.length === 0;
  const stayedClosed = click =>
    click.resolve.mock.calls.length === 0 && click.reject.mock.calls.length === 1;

  beforeEach(() => {
    window.localStorage.removeItem(SEEN_KEY);
    // (the older button's stand-in is there too, to see that it is never asked)
    stripe = fakeStripe({ wallet: { applePay: false, googlePay: true, link: false } });
    window.Stripe = jest.fn(() => stripe);
  });

  afterEach(() => {
    delete window.Stripe;
    window.localStorage.removeItem(SEEN_KEY);
  });

  describe('while the new switch is off', () => {
    it("draws Stripe's older button, exactly as before", async () => {
      const props = walletProps();
      props.wallets.express = false;
      const { container } = render(formOf(props));
      await settle();
      expect(stripe.paymentRequest).toHaveBeenCalledTimes(1);
      expect(expressButton()).toBeUndefined();
      expect(expressGroup()).toBeUndefined();
      expect(buttonPlace(container)).not.toBeInTheDocument();
      expect(container.querySelector('#TestCheckoutForm-prb')).toBeInTheDocument();
      expect(container.querySelector('.walletSectionIdle')).not.toBeInTheDocument();
    });

    it('draws nothing at all while CHECKOUT_WALLETS is off too', async () => {
      const { container } = render(formOf());
      await settle();
      expect(stripe.paymentRequest).not.toHaveBeenCalled();
      expect(expressButton()).toBeUndefined();
      expect(buttonPlace(container)).not.toBeInTheDocument();
      expect(container.querySelector('.walletSectionIdle')).not.toBeInTheDocument();
    });
  });

  describe('what Stripe is asked', () => {
    it("is a button on Sharetribe's payment: the total, held first, on behalf of the seller", async () => {
      render(formOf(walletProps()));
      await settle();
      expect(expressGroup().options).toEqual({
        mode: 'payment',
        amount: 6500,
        currency: 'usd',
        captureMethod: 'manual',
        onBehalfOf: SELLER,
        paymentMethodTypes: ['card'],
        appearance: { variables: { borderRadius: '12px' } },
      });
      // The older button is not asked for as well
      expect(stripe.paymentRequest).not.toHaveBeenCalled();
      expect(stripe.created.filter(el => el.type === 'expressCheckout')).toHaveLength(1);
    });

    it('is Apple Pay and Google Pay only, with the marketplace name as the label', async () => {
      render(formOf(walletProps()));
      await settle();
      const options = expressButton().options;
      expect(options.paymentMethods).toEqual({
        applePay: 'auto',
        googlePay: 'auto',
        link: 'never',
        paypal: 'never',
        klarna: 'never',
        amazonPay: 'never',
      });
      expect(options.business).toEqual({ name: 'CapeSwap' });
      expect(options.buttonHeight).toBe(48);
      // The shipping address comes from the page, as with a card
      expect(options.shippingAddressRequired).toBe(false);
    });

    it('waits for the seller account and for the total', async () => {
      const { rerender } = render(
        formOf(walletProps({ providerStripeAccountId: undefined, payinTotal: null }))
      );
      await settle();
      expect(expressButton()).toBeUndefined();

      rerender(formOf(walletProps({ payinTotal: null })));
      await settle();
      expect(expressButton()).toBeUndefined();

      rerender(formOf(walletProps()));
      await settle();
      expect(expressButton()).toBeDefined();
      expect(expressButton().mount).toHaveBeenCalledTimes(1);
    });

    it('asks nothing for a listing without a wallet button (no seller account)', async () => {
      const { container } = render(formOf(walletProps({ providerStripeAccountId: null })));
      await settle();
      expect(expressButton()).toBeUndefined();
      expect(buttonPlace(container)).not.toBeInTheDocument();
      expect(heading()).not.toBeInTheDocument();
    });
  });

  describe('where and when the button shows', () => {
    it('has its place on the page from the start, taking up no room until Stripe answers', async () => {
      const { container } = render(formOf(walletProps()));
      await settle();
      const place = buttonPlace(container);
      expect(place).toBeInTheDocument();
      expect(expressButton().mount).toHaveBeenCalledWith(place);
      // Nothing of the wallet part shows yet, and nothing of it can be reached
      expect(place.closest('.walletSectionIdle')).toBeInTheDocument();
      expect(heading()).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkoutWallets.orCard')).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows as soon as Stripe has a wallet, before any shipping address, in the same place', async () => {
      const { container } = render(formOf(walletProps()));
      await settle();
      const place = buttonPlace(container);
      stripeSays(GOOGLE);
      expect(heading()).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.checkoutWallets.orCard')).toBeInTheDocument();
      // The button is not taken out and put back: Stripe drew it once
      expect(buttonPlace(container)).toBe(place);
      expect(place.closest('.walletSectionIdle')).not.toBeInTheDocument();
      expect(place.closest('.walletSection')).toBeInTheDocument();
      expect(expressButton().mount).toHaveBeenCalledTimes(1);
      expect(expressButton().unmount).not.toHaveBeenCalled();
      // Nothing is said before a tap
      expect(screen.getByRole('alert')).toBeEmptyDOMElement();
      expect(screen.queryByText('HeroDrop.checkoutWallets.addressFirst')).not.toBeInTheDocument();
    });

    it('is first in the payment part: after the address, above "Or pay with card" and the card', async () => {
      const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      stripeSays(GOOGLE);
      const place = buttonPlace(container);
      const orCard = screen.getByText('HeroDrop.checkoutWallets.orCard');
      const cardNumber = container.querySelector('[data-card-field="number"]');
      const address = container.querySelector('input[name="recipientAddressLine1"]');
      const follows = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); // eslint-disable-line no-bitwise
      expect(follows(address, heading())).toBe(true);
      expect(follows(heading(), place)).toBe(true);
      expect(follows(place, orCard)).toBe(true);
      expect(follows(orCard, cardNumber)).toBe(true);
    });

    it('shows nothing in a browser without a wallet, and remembers that', async () => {
      const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      stripeSays(NONE);
      expect(heading()).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkoutWallets.orCard')).not.toBeInTheDocument();
      expect(buttonPlace(container).closest('.walletSectionIdle')).toBeInTheDocument();
      expect(window.localStorage.getItem(SEEN_KEY)).toBe('none');
    });

    it('shows nothing when the browser only has Link', async () => {
      render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      stripeSays(available(['link']));
      expect(heading()).not.toBeInTheDocument();
      expect(window.localStorage.getItem(SEEN_KEY)).toBe('none');
    });

    it('shows nothing when the button could not load', async () => {
      render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      act(() => expressButton().report('loaderror', { error: { type: 'api_error' } }));
      expect(heading()).not.toBeInTheDocument();
    });

    it('shows for Apple Pay, and for both wallets at once', async () => {
      render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      stripeSays(APPLE);
      expect(heading()).toBeInTheDocument();
      expect(window.localStorage.getItem(SEEN_KEY)).toBe('applePay');
      stripeSays(BOTH);
      expect(heading()).toBeInTheDocument();
    });

    it('goes away again when Stripe says the wallet is gone', async () => {
      render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      stripeSays(GOOGLE);
      expect(heading()).toBeInTheDocument();
      stripeSays(NONE);
      expect(heading()).not.toBeInTheDocument();
    });

    it("stays off the faster checkout's short review screen, and is drawn when the form opens", async () => {
      const props = walletProps();
      const review = fastOf({ addressBook: [HOME], initialAddressId: HOME.id, reviewMode: true });
      const { container, rerender } = render(
        formOf({ ...props, fast: review, initialValues: homeValues })
      );
      await settle();
      expect(buttonPlace(container)).not.toBeInTheDocument();
      expect(heading()).not.toBeInTheDocument();

      // "Change" next to the card: the whole form opens
      rerender(
        formOf({ ...props, fast: { ...review, reviewMode: false }, initialValues: homeValues })
      );
      await settle();
      const place = buttonPlace(container);
      expect(place).toBeInTheDocument();
      expect(expressButton().mount).toHaveBeenCalledWith(place);
    });
  });

  describe("keeping the button's place free while the page loads", () => {
    it('keeps it in a browser that had a wallet last time, until Stripe answers', async () => {
      window.localStorage.setItem(SEEN_KEY, 'googlePay');
      const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      // The heading and the room for the button are there before Stripe has said anything
      expect(heading()).toBeInTheDocument();
      const place = buttonPlace(container);
      expect(place.closest('.walletSection')).toBeInTheDocument();
      expect(place.parentElement).toHaveClass('walletSlot');
      expect(place).toHaveClass('walletButton');

      stripeSays(GOOGLE);
      expect(buttonPlace(container)).toBe(place);
      expect(heading()).toBeInTheDocument();
    });

    it('gives the place back when the wallet is gone', async () => {
      window.localStorage.setItem(SEEN_KEY, 'googlePay');
      render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      expect(heading()).toBeInTheDocument();
      stripeSays(NONE);
      expect(heading()).not.toBeInTheDocument();
      expect(window.localStorage.getItem(SEEN_KEY)).toBe('none');
    });

    it('keeps nothing in a browser that never had a wallet', async () => {
      render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      expect(heading()).not.toBeInTheDocument();
    });

    it('shows a quiet bar in the place, marked as loading, until Stripe answers', async () => {
      window.localStorage.setItem(SEEN_KEY, 'googlePay');
      const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      const place = buttonPlace(container);
      expect(place.parentElement).toHaveClass('walletSlot', 'walletSlotWaiting');
      expect(place.closest('.walletSection')).toHaveAttribute('aria-busy', 'true');

      stripeSays(GOOGLE);
      expect(place.parentElement).toHaveClass('walletSlot');
      expect(place.parentElement).not.toHaveClass('walletSlotWaiting');
      expect(place.closest('.walletSection')).not.toHaveAttribute('aria-busy');
    });

    describe('when Stripe takes too long to answer', () => {
      const WAIT = configBuying.wallets.placeWaitMs;
      const later = ms => act(() => jest.advanceTimersByTime(ms));

      beforeEach(() => {
        jest.useFakeTimers();
        window.localStorage.setItem(SEEN_KEY, 'googlePay');
      });

      afterEach(() => {
        jest.useRealTimers();
      });

      it('gives the place back, and the card form is all there is', async () => {
        const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
        await settle();
        expect(heading()).toBeInTheDocument();
        later(WAIT - 1);
        expect(heading()).toBeInTheDocument();

        later(1);
        expect(heading()).not.toBeInTheDocument();
        expect(screen.queryByText('HeroDrop.checkoutWallets.orCard')).not.toBeInTheDocument();
        // The button's place is still there for Stripe, taking up no room
        const place = buttonPlace(container);
        expect(place.closest('.walletSectionIdle')).toBeInTheDocument();
        expect(place.closest('.walletSectionIdle')).not.toHaveAttribute('aria-busy');
        expect(container.querySelector('.walletSlotWaiting')).not.toBeInTheDocument();
        expect(container.querySelector('[data-card-field="number"]')).toBeInTheDocument();
        // Stripe never said the wallet is gone, so the browser is not marked as without one
        expect(window.localStorage.getItem(SEEN_KEY)).toBe('googlePay');
      });

      it('still shows a button that arrives after that, in the same place', async () => {
        const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
        await settle();
        const place = buttonPlace(container);
        later(WAIT);
        expect(heading()).not.toBeInTheDocument();

        stripeSays(GOOGLE);
        expect(heading()).toBeInTheDocument();
        expect(buttonPlace(container)).toBe(place);
        expect(place.closest('.walletSection')).toBeInTheDocument();
        expect(place.parentElement).not.toHaveClass('walletSlotWaiting');
        expect(opened(press())).toBe(true);
      });

      it('never takes away a button Stripe has drawn', async () => {
        render(formOf({ ...walletProps(), initialValues: homeValues }));
        await settle();
        stripeSays(GOOGLE);
        later(WAIT * 3);
        expect(heading()).toBeInTheDocument();
        expect(screen.getByText('HeroDrop.checkoutWallets.orCard')).toBeInTheDocument();
      });

      it("counts from when the place is on the page, not from the short review screen's start", async () => {
        const props = walletProps();
        const review = fastOf({ addressBook: [HOME], initialAddressId: HOME.id, reviewMode: true });
        const { rerender } = render(formOf({ ...props, fast: review, initialValues: homeValues }));
        await settle();
        later(WAIT * 2);
        expect(heading()).not.toBeInTheDocument();

        // "Change" next to the card, a good while later: the place is kept free from now
        rerender(
          formOf({ ...props, fast: { ...review, reviewMode: false }, initialValues: homeValues })
        );
        await settle();
        expect(heading()).toBeInTheDocument();
        later(WAIT - 1);
        expect(heading()).toBeInTheDocument();
        later(1);
        expect(heading()).not.toBeInTheDocument();
      });

      it('leaves no timer behind when the form goes away', async () => {
        const { unmount } = render(formOf({ ...walletProps(), initialValues: homeValues }));
        await settle();
        expect(jest.getTimerCount()).toBeGreaterThan(0);
        unmount();
        expect(jest.getTimerCount()).toBe(0);
      });
    });
  });

  describe('the words between the button and the rest', () => {
    const klarna = { country: 'US', waitMinutes: 30 };
    const withKlarna = more => ({
      ...walletProps(),
      klarna,
      onCheckoutPaymentMethodChange: jest.fn(),
      ...more,
    });

    it('are "Or pay with card" when the card is the only other way', async () => {
      render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      stripeSays(GOOGLE);
      expect(screen.getByText('HeroDrop.checkoutWallets.orCard')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkoutWallets.orOther')).not.toBeInTheDocument();
    });

    it('are "Or pay another way" when "Card" or "Klarna" is right below', async () => {
      const { container } = render(formOf(withKlarna({ initialValues: homeValues })));
      await settle();
      stripeSays(GOOGLE);
      // (the Klarna choice itself is on the page)
      expect(container.querySelector('input[name="capeswapPayWith"]')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.checkoutWallets.orOther')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkoutWallets.orCard')).not.toBeInTheDocument();
    });

    it('stay "Or pay another way" while Klarna is picked and the card form is away', async () => {
      render(formOf(withKlarna({ initialValues: homeValues, checkoutPaymentMethod: 'klarna' })));
      await settle();
      stripeSays(GOOGLE);
      expect(screen.getByText('HeroDrop.checkoutWallets.orOther')).toBeInTheDocument();
    });

    it('go back to "Or pay with card" for an address Klarna is not offered for', async () => {
      const { container } = render(
        formOf(withKlarna({ initialValues: { ...homeValues, recipientCountry: 'CA' } }))
      );
      await settle();
      stripeSays(GOOGLE);
      expect(container.querySelector('input[name="capeswapPayWith"]')).not.toBeInTheDocument();
      expect(screen.getByText('HeroDrop.checkoutWallets.orCard')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.checkoutWallets.orOther')).not.toBeInTheDocument();
    });
  });

  describe('the total in the wallet', () => {
    it('follows the order total, and Stripe is not told the same total twice', async () => {
      const props = walletProps();
      const { rerender } = render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      stripeSays(GOOGLE);
      expect(expressGroup().update).not.toHaveBeenCalled();

      // A box protector was added: $68.00
      rerender(formOf({ ...props, initialValues: homeValues, payinTotal: new Money(6800, 'USD') }));
      expect(expressGroup().update).toHaveBeenCalledTimes(1);
      expect(expressGroup().update).toHaveBeenCalledWith({ amount: 6800, currency: 'usd' });

      rerender(formOf({ ...props, initialValues: homeValues, payinTotal: new Money(6800, 'USD') }));
      expect(expressGroup().update).toHaveBeenCalledTimes(1);
    });

    it('keeps the last total while a new price is on its way, and takes no press', async () => {
      const props = walletProps();
      const { rerender } = render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      stripeSays(GOOGLE);
      rerender(formOf({ ...props, initialValues: homeValues, payinTotal: null }));
      expect(expressGroup().update).not.toHaveBeenCalled();
      expect(stayedClosed(press())).toBe(true);
      expect(props.wallets.beforeOpen).not.toHaveBeenCalled();
    });
  });

  describe('a press on the button', () => {
    it("opens the wallet's sheet when the order is ready, before the handler returns", async () => {
      const props = walletProps();
      render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      stripeSays(GOOGLE);
      // Stripe waits one second for the answer: it is given at once
      let answeredInTime = false;
      const click = pressOf('google_pay');
      act(() => {
        expressButton().report('click', click);
        answeredInTime = click.resolve.mock.calls.length === 1;
      });
      expect(answeredInTime).toBe(true);
      expect(opened(click)).toBe(true);
      expect(props.wallets.beforeOpen).toHaveBeenCalledTimes(1);
    });

    it('does nothing while a payment or a new price is on its way', async () => {
      const props = walletProps();
      render(formOf({ ...props, initialValues: homeValues, inProgress: true }));
      await settle();
      stripeSays(GOOGLE);
      expect(stayedClosed(press())).toBe(true);
      expect(props.wallets.beforeOpen).not.toHaveBeenCalled();
    });

    it("stays closed when the page's own checks say so (a gift message, the budget note)", async () => {
      const props = walletProps();
      props.wallets.beforeOpen = jest.fn(() => false);
      render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      stripeSays(GOOGLE);
      expect(stayedClosed(press())).toBe(true);
      expect(props.wallets.beforeOpen).toHaveBeenCalledTimes(1);
    });

    it('takes a new total only after the sheet has closed', async () => {
      const props = walletProps();
      const { rerender } = render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      stripeSays(GOOGLE);
      expect(opened(press())).toBe(true);
      rerender(formOf({ ...props, initialValues: homeValues, payinTotal: new Money(6800, 'USD') }));
      expect(expressGroup().update).not.toHaveBeenCalled();
      // The buyer closed the sheet
      act(() => expressButton().report('cancel'));
      expect(expressGroup().update).toHaveBeenCalledWith({ amount: 6800, currency: 'usd' });
    });

    it('is not blocked for good when Stripe never says the sheet was closed', async () => {
      const props = walletProps();
      render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      stripeSays(GOOGLE);
      expect(opened(press())).toBe(true);
      expect(opened(press())).toBe(true);
      expect(props.wallets.beforeOpen).toHaveBeenCalledTimes(2);
    });
  });

  describe('"Buy anyway" on the budget note', () => {
    const messages = {
      'HeroDrop.checkoutWallets.tapAgain': 'Now tap {wallet} to pay.',
      'HeroDrop.checkoutWallets.applePay': 'Apple Pay',
      'HeroDrop.checkoutWallets.googlePay': 'Google Pay',
    };

    it('asks for one more tap on the button, and puts the keyboard on it', async () => {
      const props = walletProps();
      render(formOf({ ...props, initialValues: homeValues }), { messages });
      await settle();
      stripeSays(GOOGLE);
      expect(props.wallets.registerOpen).toHaveBeenCalledTimes(1);
      const open = props.wallets.registerOpen.mock.calls[0][0];
      act(() => open());
      // Stripe's newer button opens a wallet only on the buyer's own tap
      expect(screen.getByRole('alert')).toHaveTextContent('Now tap Google Pay to pay.');
      expect(expressButton().focus).toHaveBeenCalledTimes(1);

      // The tap that follows opens the sheet, and the note goes away
      expect(opened(press())).toBe(true);
      expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    });

    describe('bringing the button into view', () => {
      const realMatchMedia = window.matchMedia;
      const realScroll = Element.prototype.scrollIntoView;

      afterEach(() => {
        window.matchMedia = realMatchMedia;
        Element.prototype.scrollIntoView = realScroll;
      });

      const buyAnyway = async () => {
        const scroll = jest.fn();
        Element.prototype.scrollIntoView = scroll;
        const props = walletProps();
        render(formOf({ ...props, initialValues: homeValues }), { messages });
        await settle();
        stripeSays(GOOGLE);
        act(() => props.wallets.registerOpen.mock.calls[0][0]());
        return scroll;
      };

      it('moves the page smoothly', async () => {
        window.matchMedia = jest.fn(() => ({ matches: false }));
        const scroll = await buyAnyway();
        expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
      });

      it('moves it at once for a buyer who asked their device for less motion', async () => {
        window.matchMedia = jest.fn(query => ({ matches: /reduce/.test(query) }));
        const scroll = await buyAnyway();
        expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' });
      });
    });

    it('says nothing while a payment or a new price is on its way', async () => {
      const props = walletProps();
      render(formOf({ ...props, initialValues: homeValues, inProgress: true }), { messages });
      await settle();
      stripeSays(GOOGLE);
      const open = props.wallets.registerOpen.mock.calls[0][0];
      act(() => open());
      expect(screen.getByRole('alert')).toBeEmptyDOMElement();
      expect(expressButton().focus).not.toHaveBeenCalled();
    });

    it('asks for the shipping address first when it is no longer complete', async () => {
      const props = walletProps();
      render(formOf(props));
      await settle();
      stripeSays(GOOGLE);
      const open = props.wallets.registerOpen.mock.calls[0][0];
      act(() => open());
      expect(screen.getByRole('alert')).toHaveTextContent('HeroDrop.checkoutWallets.addressFirst');
      expect(expressButton().focus).not.toHaveBeenCalled();
    });
  });

  describe('a tap before the shipping address is complete', () => {
    const blockNote = () => screen.queryByText('HeroDrop.checkoutWallets.addressFirst');
    const field = (container, name) => container.querySelector(`[name="${name}"]`);

    it('does not open the wallet: nothing is started', async () => {
      const props = walletProps();
      render(formOf(props));
      await settle();
      stripeSays(GOOGLE);
      // Stripe keeps the sheet closed when it is told so before the handler returns
      let stoppedInTime = false;
      const click = pressOf('google_pay');
      act(() => {
        expressButton().report('click', click);
        stoppedInTime = click.reject.mock.calls.length === 1;
      });
      expect(stoppedInTime).toBe(true);
      expect(stayedClosed(click)).toBe(true);
      expect(props.wallets.beforeOpen).not.toHaveBeenCalled();
      expect(props.onPRBPaymentMethod).not.toHaveBeenCalled();
    });

    it('says why right under the button, for screen readers too', async () => {
      const { container } = render(formOf(walletProps()));
      await settle();
      stripeSays(GOOGLE);
      expect(blockNote()).not.toBeInTheDocument();
      press();
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('HeroDrop.checkoutWallets.addressFirst');
      const follows = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); // eslint-disable-line no-bitwise
      expect(follows(buttonPlace(container), alert)).toBe(true);
      expect(follows(alert, screen.getByText('HeroDrop.checkoutWallets.orCard'))).toBe(true);
    });

    it.each([['google_pay', 'Google Pay'], ['apple_pay', 'Apple Pay']])(
      'names the wallet that was tapped when the browser has both (%s)',
      async (type, name) => {
        render(formOf(walletProps()), {
          messages: {
            'HeroDrop.checkoutWallets.addressFirst':
              'Add your shipping address first. Then tap {wallet}.',
            'HeroDrop.checkoutWallets.applePay': 'Apple Pay',
            'HeroDrop.checkoutWallets.googlePay': 'Google Pay',
          },
        });
        await settle();
        stripeSays(BOTH);
        press(type);
        expect(screen.getByRole('alert')).toHaveTextContent(
          `Add your shipping address first. Then tap ${name}.`
        );
      }
    );

    it('marks every missing field with its own message, and goes to the first one', async () => {
      const { container } = render(formOf(walletProps()));
      await settle();
      stripeSays(GOOGLE);
      expect(screen.queryByText('HeroDrop.addresses.line1Required')).not.toBeInTheDocument();
      press();
      expect(screen.getByText('HeroDrop.addresses.line1Required')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.addresses.zipRequired')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.addresses.cityRequired')).toBeInTheDocument();
      // A missing state is a missing address
      expect(screen.getByText('HeroDrop.addresses.stateRequired')).toBeInTheDocument();
      expect(screen.getByText('ShippingDetails.countryRequired')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.addresses.nameRequired')).not.toBeInTheDocument();
      await waitFor(() => expect(field(container, 'recipientAddressLine1')).toHaveFocus());
    });

    it('takes the message away by itself once the address is complete, and then opens', async () => {
      const props = walletProps();
      const { container } = render(formOf(props));
      await settle();
      stripeSays(GOOGLE);
      expect(stayedClosed(press())).toBe(true);
      expect(blockNote()).toBeInTheDocument();

      const user = testingLibrary.userEvent.setup();
      await user.type(field(container, 'recipientAddressLine1'), '215 Clayton St');
      expect(blockNote()).toBeInTheDocument();
      await user.type(field(container, 'recipientPostal'), '94117');
      await user.type(field(container, 'recipientCity'), 'San Francisco');
      await user.selectOptions(field(container, 'recipientCountry'), 'US');
      // Still missing the state
      expect(blockNote()).toBeInTheDocument();
      await user.selectOptions(field(container, 'recipientState'), 'CA');
      expect(blockNote()).not.toBeInTheDocument();
      expect(screen.getByRole('alert')).toBeEmptyDOMElement();

      expect(opened(press())).toBe(true);
      expect(props.wallets.beforeOpen).toHaveBeenCalledTimes(1);
    });

    it('works right away with a saved address (faster checkout on)', async () => {
      render(
        formOf({
          ...walletProps(),
          fast: fastOf({ addressBook: [HOME], initialAddressId: HOME.id }),
          initialValues: homeValues,
        })
      );
      await settle();
      stripeSays(GOOGLE);
      expect(opened(press())).toBe(true);
      expect(blockNote()).not.toBeInTheDocument();
    });

    it('asks for no address when the order is not shipped', async () => {
      render(formOf({ ...walletProps(), askShippingDetails: false }));
      await settle();
      stripeSays(GOOGLE);
      expect(opened(press())).toBe(true);
      expect(blockNote()).not.toBeInTheDocument();
    });
  });

  describe('a payment approved in the wallet', () => {
    it("goes to the page with the address, the amount the sheet showed and the button's elements", async () => {
      const props = walletProps();
      render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      stripeSays(GOOGLE);
      press();

      const approved = { expressPaymentType: 'google_pay', paymentFailed: jest.fn() };
      act(() => expressButton().report('confirm', approved));
      expect(props.onPRBPaymentMethod).toHaveBeenCalledTimes(1);
      const [
        event,
        stripeGiven,
        formValues,
        amount,
        elements,
      ] = props.onPRBPaymentMethod.mock.calls[0];
      expect(event.wallet).toBe('googlePay');
      expect(stripeGiven).toBe(stripe);
      expect(formValues).toMatchObject(homeValues);
      expect(amount).toBe(6500);
      expect(elements).toBe(expressGroup());

      // The sheet is told once that nothing was paid, whatever the page says after that
      event.complete('fail');
      event.complete('fail');
      expect(approved.paymentFailed).toHaveBeenCalledTimes(1);
    });

    it('takes a new total only after the payment has ended', async () => {
      const props = walletProps();
      const { rerender } = render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      stripeSays(GOOGLE);
      press();
      act(() => expressButton().report('confirm', { expressPaymentType: 'google_pay' }));
      const [event] = props.onPRBPaymentMethod.mock.calls[0];

      rerender(formOf({ ...props, initialValues: homeValues, payinTotal: new Money(6800, 'USD') }));
      expect(expressGroup().update).not.toHaveBeenCalled();
      act(() => event.complete('closed'));
      expect(expressGroup().update).toHaveBeenCalledWith({ amount: 6800, currency: 'usd' });
    });

    it('keeps the amount of a payment that is on its way, even if Stripe says the sheet closed', async () => {
      const props = walletProps();
      const { rerender } = render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      stripeSays(GOOGLE);
      press();
      act(() => expressButton().report('confirm', { expressPaymentType: 'google_pay' }));
      const [event] = props.onPRBPaymentMethod.mock.calls[0];
      rerender(formOf({ ...props, initialValues: homeValues, payinTotal: new Money(6800, 'USD') }));
      act(() => expressButton().report('cancel'));
      expect(expressGroup().update).not.toHaveBeenCalled();
      // No second payment is started on top of the first
      expect(stayedClosed(press())).toBe(true);
      expect(props.onPRBPaymentMethod).toHaveBeenCalledTimes(1);

      act(() => event.complete('success'));
      expect(expressGroup().update).toHaveBeenCalledWith({ amount: 6800, currency: 'usd' });
      expect(opened(press())).toBe(true);
    });

    it.each(['totalChanged', 'notStarted', 'cardOnly'])(
      'says so next to the button when it was stopped (%s)',
      async problem => {
        const props = walletProps();
        props.wallets.problem = problem;
        render(formOf({ ...props, initialValues: homeValues }));
        await settle();
        stripeSays(GOOGLE);
        expect(screen.getByRole('alert')).toHaveTextContent(
          `HeroDrop.checkoutWallets.problem.${problem}`
        );
      }
    );
  });

  it('leaves the card form alone when Stripe refuses to make the button', async () => {
    const real = stripe.elements.getMockImplementation();
    stripe.elements.mockImplementation(options => {
      if (options?.mode === 'payment') {
        throw new Error('IntegrationError: unsupported currency');
      }
      return real(options);
    });
    const props = walletProps();
    const { container, rerender } = render(formOf({ ...props, initialValues: homeValues }));
    await settle();
    expect(heading()).not.toBeInTheDocument();
    expect(container.querySelector('[data-card-field="number"]')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'StripePaymentForm.submitPaymentInfo' })
    ).toBeInTheDocument();
    // It is not tried again with every change on the page
    const asked = () => stripe.elements.mock.calls.filter(([o]) => o?.mode === 'payment').length;
    expect(asked()).toBe(1);
    rerender(formOf({ ...props, initialValues: homeValues, payinTotal: new Money(6800, 'USD') }));
    expect(asked()).toBe(1);
  });

  it('tidies up when the form goes away', async () => {
    const props = walletProps();
    const { unmount } = render(formOf({ ...props, initialValues: homeValues }));
    await settle();
    stripeSays(GOOGLE);
    const button = expressButton();
    unmount();
    expect(button.unmount).toHaveBeenCalled();
    // Nothing reaches the page from a button that is gone
    button.report('confirm', { expressPaymentType: 'google_pay' });
    expect(props.onPRBPaymentMethod).not.toHaveBeenCalled();
  });

  it('waits for Stripe to load before it asks', async () => {
    delete window.Stripe;
    render(formOf(walletProps()));
    await settle();
    expect(expressButton()).toBeUndefined();
  });
});
