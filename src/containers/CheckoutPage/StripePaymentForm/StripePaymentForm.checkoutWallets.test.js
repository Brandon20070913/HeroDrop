import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { fakeStripe } from '../../../util/testStripe';
import { types as sdkTypes } from '../../../util/sdkLoader';
import { useIntl } from '../../../util/reactIntl';
import configBuying from '../../../config/configCapeSwapBuying';
import { NEEDED_ADDRESS_FIELDS } from '../../../util/capeswapWalletsCore';
import { Form as FinalForm } from 'react-final-form';

import ShippingDetails from '../ShippingDetails/ShippingDetails';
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
    it('is on the page as soon as it has loaded, before any shipping address', async () => {
      const { container } = render(formOf(walletProps()));
      await settle();
      expect(
        screen.getByRole('heading', { name: 'HeroDrop.checkoutWallets.heading' })
      ).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.checkoutWallets.orCard')).toBeInTheDocument();
      const place = buttonPlace(container);
      expect(place).toBeInTheDocument();
      expect(walletButton().mount).toHaveBeenCalledWith(place);
      // No note stands in for the button, and nothing is said before a tap
      expect(screen.queryByText('HeroDrop.checkoutWallets.addressFirst')).not.toBeInTheDocument();
      expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    });

    it('shows with a complete typed address, first in the payment part, above the card form', async () => {
      const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      const place = buttonPlace(container);
      expect(place).toBeInTheDocument();
      expect(walletButton().mount).toHaveBeenCalledWith(place);
      expect(walletButton().options.paymentRequest).toBe(request());
      expect(screen.queryByText('HeroDrop.checkoutWallets.addressFirst')).not.toBeInTheDocument();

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

    it('stays on the page when the address stops being complete', async () => {
      const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      const place = buttonPlace(container);
      const street = container.querySelector('input[name="recipientAddressLine1"]');
      const user = testingLibrary.userEvent.setup();
      await user.clear(street);
      expect(buttonPlace(container)).toBe(place);
      expect(walletButton().unmount).not.toHaveBeenCalled();

      await user.type(street, '1 Market St');
      expect(buttonPlace(container)).toBe(place);
      expect(walletButton().mount).toHaveBeenCalledTimes(1);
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

    it('shows a quiet bar in the place, marked as loading, until Stripe answers', async () => {
      window.localStorage.setItem(SEEN_KEY, 'googlePay');
      let answer;
      useStripe(
        new Promise(resolve => {
          answer = resolve;
        })
      );
      const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
      expect(container.querySelector('.walletSlot')).toHaveClass('walletSlotWaiting');
      expect(container.querySelector('.walletSection')).toHaveAttribute('aria-busy', 'true');

      await act(async () => answer(GOOGLE));
      expect(container.querySelector('.walletSlot')).not.toHaveClass('walletSlotWaiting');
      expect(container.querySelector('.walletSection')).not.toHaveAttribute('aria-busy');
    });

    describe('when Stripe takes too long to answer', () => {
      const WAIT = configBuying.wallets.placeWaitMs;
      const later = ms => act(() => jest.advanceTimersByTime(ms));
      let answer;

      beforeEach(() => {
        jest.useFakeTimers();
        window.localStorage.setItem(SEEN_KEY, 'googlePay');
        useStripe(
          new Promise(resolve => {
            answer = resolve;
          })
        );
      });

      afterEach(() => {
        jest.useRealTimers();
      });

      it('gives the place back, and the card form is all there is', async () => {
        const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
        const headingNow = () =>
          screen.queryByRole('heading', { name: 'HeroDrop.checkoutWallets.heading' });
        expect(headingNow()).toBeInTheDocument();
        later(WAIT - 1);
        expect(headingNow()).toBeInTheDocument();

        later(1);
        expect(headingNow()).not.toBeInTheDocument();
        expect(screen.queryByText('HeroDrop.checkoutWallets.orCard')).not.toBeInTheDocument();
        expect(container.querySelector('.walletSection')).not.toBeInTheDocument();
        expect(container.querySelector('[data-card-field="number"]')).toBeInTheDocument();
        // Stripe never said the wallet is gone, so the browser is not marked as without one
        expect(window.localStorage.getItem(SEEN_KEY)).toBe('googlePay');
        expect(jest.getTimerCount()).toBe(0);
      });

      it('still shows a button that arrives after that', async () => {
        const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
        later(WAIT);
        expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();

        await act(async () => answer(GOOGLE));
        expect(screen.getByText('HeroDrop.checkoutWallets.heading')).toBeInTheDocument();
        expect(buttonPlace(container)).toBeInTheDocument();
        expect(walletButton().mount).toHaveBeenCalledWith(buttonPlace(container));
        expect(container.querySelector('.walletSlotWaiting')).not.toBeInTheDocument();
      });

      it('never takes away a button Stripe has drawn', async () => {
        const { container } = render(formOf({ ...walletProps(), initialValues: homeValues }));
        await act(async () => answer(GOOGLE));
        later(WAIT * 3);
        expect(buttonPlace(container)).toBeInTheDocument();
        expect(screen.getByText('HeroDrop.checkoutWallets.orCard')).toBeInTheDocument();
      });

      it('leaves no timer behind when the form goes away', async () => {
        const { unmount } = render(formOf({ ...walletProps(), initialValues: homeValues }));
        expect(jest.getTimerCount()).toBeGreaterThan(0);
        unmount();
        expect(jest.getTimerCount()).toBe(0);
      });
    });

    it('gives the place back when the wallet is gone, and remembers that', async () => {
      window.localStorage.setItem(SEEN_KEY, 'googlePay');
      useStripe(null);
      render(formOf({ ...walletProps(), initialValues: homeValues }));
      await settle();
      expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
      expect(window.localStorage.getItem(SEEN_KEY)).toBe('none');
    });

    describe('on a first visit', () => {
      afterEach(() => {
        delete window.ApplePaySession;
      });

      it('keeps it on a device that has Apple Pay, with no address yet', () => {
        window.ApplePaySession = { canMakePayments: () => true };
        useStripe(new Promise(() => {}));
        const { container } = render(formOf(walletProps()));
        expect(
          screen.getByRole('heading', { name: 'HeroDrop.checkoutWallets.heading' })
        ).toBeInTheDocument();
        expect(container.querySelector('[aria-hidden="true"].walletButton')).toBeInTheDocument();
      });

      it('keeps nothing on a device without Apple Pay, or one that will not say', () => {
        window.ApplePaySession = { canMakePayments: () => false };
        useStripe(new Promise(() => {}));
        const first = render(formOf(walletProps()));
        expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
        first.unmount();

        window.ApplePaySession = {
          canMakePayments: () => {
            throw new Error('not allowed here');
          },
        };
        render(formOf(walletProps()));
        expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
      });

      it('keeps nothing once Stripe has said this browser has no wallet', () => {
        window.localStorage.setItem(SEEN_KEY, 'none');
        window.ApplePaySession = { canMakePayments: () => true };
        useStripe(new Promise(() => {}));
        render(formOf(walletProps()));
        expect(screen.queryByText('HeroDrop.checkoutWallets.heading')).not.toBeInTheDocument();
      });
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

  describe('a tap before the shipping address is complete', () => {
    const press = () => {
      const click = { preventDefault: jest.fn() };
      act(() => walletButton().report('click', click));
      return click;
    };
    const blockNote = () => screen.queryByText('HeroDrop.checkoutWallets.addressFirst');
    const field = (container, name) => container.querySelector(`[name="${name}"]`);
    const fillRest = async (user, container) => {
      await user.type(field(container, 'recipientAddressLine1'), '215 Clayton St');
      await user.type(field(container, 'recipientPostal'), '94117');
      await user.type(field(container, 'recipientCity'), 'San Francisco');
      await user.selectOptions(field(container, 'recipientState'), 'CA');
      await user.selectOptions(field(container, 'recipientCountry'), 'US');
    };

    it('does not open the wallet: nothing is started', async () => {
      const props = walletProps();
      render(formOf(props));
      await settle();
      // Stripe opens the sheet unless the press is stopped before the handler returns
      let stoppedInTime = false;
      const click = { preventDefault: jest.fn() };
      act(() => {
        walletButton().report('click', click);
        stoppedInTime = click.preventDefault.mock.calls.length === 1;
      });
      expect(stoppedInTime).toBe(true);
      expect(request().show).not.toHaveBeenCalled();
      expect(props.wallets.beforeOpen).not.toHaveBeenCalled();
      expect(props.onPRBPaymentMethod).not.toHaveBeenCalled();
    });

    it('says why right under the button, for screen readers too', async () => {
      const { container } = render(formOf(walletProps()));
      await settle();
      expect(blockNote()).not.toBeInTheDocument();
      press();
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('HeroDrop.checkoutWallets.addressFirst');
      const follows = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); // eslint-disable-line no-bitwise
      expect(follows(buttonPlace(container), alert)).toBe(true);
      expect(follows(alert, screen.getByText('HeroDrop.checkoutWallets.orCard'))).toBe(true);
    });

    it.each([[GOOGLE, 'Google Pay'], [APPLE, 'Apple Pay']])(
      "uses the wallet's own name (%#)",
      async (wallet, name) => {
        useStripe(wallet);
        render(formOf(walletProps()), {
          messages: {
            'HeroDrop.checkoutWallets.addressFirst':
              'Add your shipping address first. Then tap {wallet}.',
            'HeroDrop.checkoutWallets.applePay': 'Apple Pay',
            'HeroDrop.checkoutWallets.googlePay': 'Google Pay',
          },
        });
        await settle();
        press();
        expect(screen.getByRole('alert')).toHaveTextContent(
          `Add your shipping address first. Then tap ${name}.`
        );
      }
    );

    it('marks every missing field with its own message, and goes to the first one', async () => {
      const { container } = render(formOf(walletProps()));
      await settle();
      expect(screen.queryByText('HeroDrop.addresses.line1Required')).not.toBeInTheDocument();
      press();
      expect(screen.getByText('HeroDrop.addresses.line1Required')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.addresses.zipRequired')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.addresses.cityRequired')).toBeInTheDocument();
      // A missing state is a missing address
      expect(screen.getByText('HeroDrop.addresses.stateRequired')).toBeInTheDocument();
      expect(screen.getByText('ShippingDetails.countryRequired')).toBeInTheDocument();
      // The name is there already. The card's own fields are not the wallet's business.
      expect(screen.queryByText('HeroDrop.addresses.nameRequired')).not.toBeInTheDocument();
      // (the billing address uses the same words: each message shows once, under the
      // shipping address)
      expect(screen.getAllByText('HeroDrop.addresses.line1Required')).toHaveLength(1);
      expect(screen.getAllByText('HeroDrop.addresses.stateRequired')).toHaveLength(1);
      expect(field(container, 'addressLine1').closest('div').parentElement).not.toHaveTextContent(
        'HeroDrop.addresses.line1Required'
      );
      await waitFor(() => expect(field(container, 'recipientAddressLine1')).toHaveFocus());
    });

    it('goes to the first field that is wrong, wherever it is in the address', async () => {
      const { container } = render(
        formOf({ ...walletProps(), initialValues: { ...homeValues, recipientCity: undefined } })
      );
      await settle();
      press();
      expect(screen.getByText('HeroDrop.addresses.cityRequired')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.addresses.line1Required')).not.toBeInTheDocument();
      await waitFor(() => expect(field(container, 'recipientCity')).toHaveFocus());
    });

    it('takes the message away by itself once the address is complete, and then opens', async () => {
      const props = walletProps();
      const { container } = render(formOf(props));
      await settle();
      expect(press().preventDefault).toHaveBeenCalled();
      expect(blockNote()).toBeInTheDocument();

      const user = testingLibrary.userEvent.setup();
      await user.type(field(container, 'recipientAddressLine1'), '215 Clayton St');
      // Still missing a ZIP code, a city, a state and a country
      expect(blockNote()).toBeInTheDocument();
      await user.type(field(container, 'recipientPostal'), '94117');
      await user.type(field(container, 'recipientCity'), 'San Francisco');
      await user.selectOptions(field(container, 'recipientCountry'), 'US');
      // Still missing the state: a missing state is a missing address
      expect(blockNote()).toBeInTheDocument();
      expect(press().preventDefault).toHaveBeenCalled();
      await waitFor(() => expect(field(container, 'recipientState')).toHaveFocus());
      await user.selectOptions(field(container, 'recipientState'), 'CA');
      expect(blockNote()).not.toBeInTheDocument();
      expect(screen.getByRole('alert')).toBeEmptyDOMElement();

      const click = press();
      expect(click.preventDefault).not.toHaveBeenCalled();
      expect(props.wallets.beforeOpen).toHaveBeenCalledTimes(1);
    });

    it('sends the typed address with the order', async () => {
      const props = walletProps();
      const { container } = render(formOf(props));
      await settle();
      press();
      await fillRest(testingLibrary.userEvent.setup(), container);
      expect(press().preventDefault).not.toHaveBeenCalled();
      act(() =>
        request().report('paymentmethod', { paymentMethod: { id: 'pm_1' }, complete: jest.fn() })
      );
      const formValues = props.onPRBPaymentMethod.mock.calls[0][2];
      expect(formValues).toMatchObject({
        recipientName: 'Bea Buyer',
        recipientAddressLine1: '215 Clayton St',
        recipientPostal: '94117',
        recipientCity: 'San Francisco',
        recipientState: 'CA',
        recipientCountry: 'US',
      });
    });

    it('blocks the tap again after a field is cleared, and says so at that tap', async () => {
      const props = walletProps();
      const { container } = render(formOf({ ...props, initialValues: homeValues }));
      await settle();
      expect(press().preventDefault).not.toHaveBeenCalled();
      // The buyer closed the sheet and took the ZIP code out
      act(() => request().report('cancel'));
      const user = testingLibrary.userEvent.setup();
      await user.clear(field(container, 'recipientPostal'));
      expect(blockNote()).not.toBeInTheDocument();

      expect(press().preventDefault).toHaveBeenCalled();
      expect(blockNote()).toBeInTheDocument();
      expect(props.wallets.beforeOpen).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(field(container, 'recipientPostal')).toHaveFocus());

      // Filled in, taken out again: the message does not come back without a tap
      await user.type(field(container, 'recipientPostal'), '94117');
      expect(blockNote()).not.toBeInTheDocument();
      await user.clear(field(container, 'recipientPostal'));
      expect(blockNote()).not.toBeInTheDocument();
      expect(press().preventDefault).toHaveBeenCalled();
      expect(blockNote()).toBeInTheDocument();
    });

    it('works right away with a saved address (faster checkout on)', async () => {
      const props = walletProps();
      render(
        formOf({
          ...props,
          fast: fastOf({ addressBook: [HOME], initialAddressId: HOME.id }),
          initialValues: homeValues,
        })
      );
      await settle();
      expect(press().preventDefault).not.toHaveBeenCalled();
      expect(blockNote()).not.toBeInTheDocument();
    });

    it('is blocked the same way in the faster checkout while a new address is typed', async () => {
      const { container } = render(formOf({ ...walletProps(), fast: fastOf() }));
      await settle();
      expect(press().preventDefault).toHaveBeenCalled();
      expect(blockNote()).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.addresses.line1Required')).toBeInTheDocument();
      await waitFor(() => expect(field(container, 'recipientAddressLine1')).toHaveFocus());
    });

    it('asks for no address when the order is not shipped', async () => {
      render(formOf({ ...walletProps(), askShippingDetails: false }));
      await settle();
      expect(press().preventDefault).not.toHaveBeenCalled();
      expect(blockNote()).not.toBeInTheDocument();
    });

    it('"Buy anyway" on the budget note does not open the wallet either', async () => {
      const props = walletProps();
      render(formOf(props));
      await settle();
      const open = props.wallets.registerOpen.mock.calls[0][0];
      act(() => open());
      expect(request().show).not.toHaveBeenCalled();
      expect(blockNote()).toBeInTheDocument();
    });

    it('stops listening to the form when the form goes away', async () => {
      const { unmount } = render(formOf(walletProps()));
      await settle();
      press();
      expect(() => unmount()).not.toThrow();
    });
  });

  // One set of rules: the fields the wallet waits for are the fields the address form asks for
  it('waits for exactly the address fields the address form itself asks for', () => {
    let formErrors = null;
    const Address = () => {
      const intl = useIntl();
      return (
        <FinalForm
          onSubmit={() => {}}
          render={({ form, errors }) => {
            formErrors = errors;
            return <ShippingDetails intl={intl} formApi={form} fieldId="t" locale="en" />;
          }}
        />
      );
    };
    render(<Address />);
    expect(Object.keys(formErrors).sort()).toEqual([...NEEDED_ADDRESS_FIELDS].sort());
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
