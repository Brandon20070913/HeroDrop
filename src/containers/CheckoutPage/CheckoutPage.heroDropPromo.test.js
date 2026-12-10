import React from 'react';
import '@testing-library/jest-dom';
import Decimal from 'decimal.js';

import { types as sdkTypes } from '../../util/sdkLoader';
import { checkPromoCode } from '../../util/api';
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
import { getProcess } from '../../transactions/transaction';

import CheckoutPageWithPayment from './CheckoutPageWithPayment';

// The grand opening offer as it is on the site, with a last day far away so these tests
// do not expire.
jest.mock('../../config/heroDropPromo', () => ({
  on: true,
  code: 'GRANDOPENING',
  percentOff: 10,
  maxDiscountInCents: 2500,
  endDate: '2999-12-31',
  timeZone: 'America/Los_Angeles',
}));

// The page asks the server whether a buyer may use a code. These tests answer for the server.
jest.mock('../../util/api', () => ({
  ...jest.requireActual('../../util/api'),
  checkPromoCode: jest.fn(),
}));

const promoSettings = require('../../config/heroDropPromo');

const { Money } = sdkTypes;
const { screen, fireEvent, waitFor } = testingLibrary;
const noop = () => null;

const REMEMBERED = 'GRANDOPENING|2999-12-31';
const both = ['customer', 'provider'];

const routeConfiguration = [
  { path: '/', name: 'LandingPage', component: () => <div /> },
  { path: '/s', name: 'SearchPage', component: () => <div /> },
];

// A $150 item, as the server prices it without and with the code.
// fakeIntl prints 15000 cents as "150".
const itemLine = {
  code: 'line-item/item',
  includeFor: both,
  quantity: new Decimal(1),
  unitPrice: new Money(15000, 'USD'),
  lineTotal: new Money(15000, 'USD'),
  reversal: false,
};
const feeLine = {
  code: 'line-item/provider-commission',
  includeFor: ['provider'],
  percentage: new Decimal(-5),
  unitPrice: new Money(15000, 'USD'),
  lineTotal: new Money(-750, 'USD'),
  reversal: false,
};
const discountLine = {
  code: 'line-item/grand-opening-discount',
  includeFor: ['customer'],
  quantity: new Decimal(-1),
  unitPrice: new Money(1500, 'USD'),
  lineTotal: new Money(-1500, 'USD'),
  reversal: false,
};
const owedLine = {
  code: 'line-item/herodrop-owes-seller',
  includeFor: ['provider'],
  quantity: new Decimal(-1),
  unitPrice: new Money(750, 'USD'),
  lineTotal: new Money(-750, 'USD'),
  reversal: false,
};

const priceWithoutCode = () =>
  createTransaction({
    id: 'preview',
    lineItems: [itemLine, feeLine],
    total: new Money(15000, 'USD'),
  });
const priceWithCode = () =>
  createTransaction({
    id: 'preview',
    lineItems: [itemLine, feeLine, discountLine, owedLine],
    total: new Money(13500, 'USD'),
  });

const listing = createListing(
  'listing1',
  { publicData: { transactionProcessAlias: 'default-purchase/release-1', unitType: 'item' } },
  { author: createUser('author'), images: [createImage('first-image')] }
);

const pageProps = (extra = {}) => ({
  dispatch: noop,
  history: { push: noop, replace: noop, action: 'PUSH', location: { search: '', pathname: '/' } },
  intl: fakeIntl,
  currentUser: createCurrentUser('currentUser'),
  params: { id: 'listing1', slug: 'listing1' },
  sendOrderRequest: noop,
  fetchStripeCustomer: noop,
  stripeCustomerFetched: true,
  fetchSpeculatedTransaction: jest.fn(),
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
  speculatedTransaction: priceWithoutCode(),
  ...extra,
});

const codeField = () => screen.queryByRole('textbox', { name: 'HeroDrop.promo.box.label' });
const applyButton = () => screen.getByRole('button', { name: 'HeroDrop.promo.box.apply' });
const boxMessage = () => document.getElementById('heroDropPromoCodeMessage');
// The pay button of the payment form. While the form is busy it shows a spinner in place of
// its words, so it is found by where it is, not by its name.
const payButton = () =>
  Array.from(document.querySelectorAll('form button[type="submit"]')).find(
    button => !button.closest('form').querySelector('#heroDropPromoCode')
  ) || null;
// True while the pay button is switched off and shows its spinner
const payIsBusy = () =>
  payButton().disabled &&
  screen.queryByRole('button', { name: 'StripePaymentForm.submitPaymentInfo' }) === null;
const typeAndApply = code => {
  fireEvent.change(codeField(), { target: { value: code } });
  fireEvent.click(applyButton());
};
// What the page last asked the server to price
const lastPriceRequest = props => {
  const calls = props.fetchSpeculatedTransaction.mock.calls;
  return calls.length > 0 ? calls[calls.length - 1][0] : null;
};

describe('CheckoutPage with the grand opening code', () => {
  beforeEach(() => {
    window.localStorage.clear();
    checkPromoCode.mockReset();
    promoSettings.on = true;
    promoSettings.endDate = '2999-12-31';

    window.matchMedia = jest.fn(() => ({
      matches: true,
      addEventListener: noop,
      removeEventListener: noop,
    }));
    window.Stripe = jest.fn(() => ({
      elements: () => ({
        create: () => ({
          mount: noop,
          unmount: noop,
          update: noop,
          addEventListener: noop,
          removeEventListener: noop,
        }),
      }),
    }));
  });

  describe('the "Promo code" box', () => {
    it('is on the checkout page of a purchase, above the payment form', () => {
      const props = pageProps();
      render(<CheckoutPageWithPayment {...props} />);

      expect(codeField()).toBeInTheDocument();
      expect(applyButton()).toBeDisabled();
      // The box comes before the pay button on the page
      const order = codeField().compareDocumentPosition(payButton());
      expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // Nothing was asked of the server just by opening the page
      expect(checkPromoCode).not.toHaveBeenCalled();
      expect(props.fetchSpeculatedTransaction).not.toHaveBeenCalled();
    });

    it('is its own form: pressing Enter in it never sends the payment form', () => {
      render(<CheckoutPageWithPayment {...pageProps()} />);

      const promoForm = codeField().closest('form');
      expect(promoForm).not.toBeNull();
      expect(promoForm.contains(payButton())).toBe(false);
      expect(payButton().closest('form')).not.toBe(promoForm);
    });

    it('is not shown while the offer is switched off', () => {
      promoSettings.on = false;
      // The same box takes shop codes and creator codes, so those are switched off here too
      render(<CheckoutPageWithPayment {...pageProps()} />, {
        initialState: {
          capeswapFeatures22: { switches: { shopSales: false, creatorCodes: false } },
        },
      });

      expect(codeField()).not.toBeInTheDocument();
      expect(payButton()).toBeInTheDocument();
    });

    it('stays for shop codes and creator codes while only the grand opening offer is off', () => {
      promoSettings.on = false;
      render(<CheckoutPageWithPayment {...pageProps()} />);

      expect(codeField()).toBeInTheDocument();
    });

    it('stays after the last day, so a late buyer is told the code expired', async () => {
      promoSettings.endDate = '2020-01-31';
      checkPromoCode.mockResolvedValue({ valid: false, reason: 'expired' });
      const props = pageProps();
      render(<CheckoutPageWithPayment {...props} />);

      typeAndApply('GRANDOPENING');

      await waitFor(() =>
        expect(boxMessage()).toHaveTextContent('HeroDrop.promo.box.error.expired')
      );
      expect(props.fetchSpeculatedTransaction).not.toHaveBeenCalled();
    });

    it('is not shown on a booking checkout', () => {
      const bookingListing = createListing(
        'listing1',
        { publicData: { transactionProcessAlias: 'default-booking/release-1', unitType: 'day' } },
        { author: createUser('author'), images: [createImage('first-image')] }
      );
      render(
        <CheckoutPageWithPayment
          {...pageProps({
            pageData: { orderData: { quantity: 2 }, listing: bookingListing },
            processName: 'default-booking',
            title: 'CheckoutPage.default-booking.title',
          })}
        />
      );

      expect(codeField()).not.toBeInTheDocument();
    });
  });

  describe('a code the server accepts', () => {
    it('asks the server, then asks for the price with the code', async () => {
      checkPromoCode.mockResolvedValue({ valid: true });
      const props = pageProps();
      render(<CheckoutPageWithPayment {...props} />);

      typeAndApply(' grandopening ');

      // The listing goes along so the server can also try the code as a shop or creator code
      expect(checkPromoCode).toHaveBeenCalledWith({
        code: ' grandopening ',
        transactionId: undefined,
        listingId: 'listing1',
      });
      await waitFor(() => expect(props.fetchSpeculatedTransaction).toHaveBeenCalled());
      expect(lastPriceRequest(props)).toEqual(
        expect.objectContaining({ promoCode: 'GRANDOPENING' })
      );
      // It is a price request for this listing, through the server's own pricing
      const [
        ,
        processAlias,
        ,
        transition,
        isPrivileged,
      ] = props.fetchSpeculatedTransaction.mock.calls[0];
      expect(processAlias).toEqual('default-purchase/release-1');
      expect(transition).toEqual(getProcess('default-purchase').transitions.REQUEST_PAYMENT);
      expect(isPrivileged).toBe(true);
    });

    it('does not let the buyer pay while the new price is on its way', async () => {
      checkPromoCode.mockResolvedValue({ valid: true });
      const props = pageProps();
      render(<CheckoutPageWithPayment {...props} />);

      typeAndApply('GRANDOPENING');

      await waitFor(() => expect(props.fetchSpeculatedTransaction).toHaveBeenCalled());
      // The page still shows the old price here
      expect(payIsBusy()).toBe(true);
      expect(screen.queryByText('HeroDrop.promo.box.applied')).not.toBeInTheDocument();
    });

    it('lets the buyer pay again once the new price is on the page', async () => {
      checkPromoCode.mockResolvedValue({ valid: true });
      const props = pageProps();
      const { rerender } = render(<CheckoutPageWithPayment {...props} />);
      expect(payIsBusy()).toBe(false);
      typeAndApply('GRANDOPENING');
      await waitFor(() => expect(props.fetchSpeculatedTransaction).toHaveBeenCalled());

      rerender(<CheckoutPageWithPayment {...props} speculatedTransaction={priceWithCode()} />);

      expect(payIsBusy()).toBe(false);
    });

    it('shows the discount line, the new total and "applied" once the price arrives', async () => {
      checkPromoCode.mockResolvedValue({ valid: true });
      const props = pageProps();
      const { rerender } = render(<CheckoutPageWithPayment {...props} />);
      typeAndApply('GRANDOPENING');
      await waitFor(() => expect(props.fetchSpeculatedTransaction).toHaveBeenCalled());

      rerender(<CheckoutPageWithPayment {...props} speculatedTransaction={priceWithCode()} />);

      expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.promo.box.applied');
      expect(screen.getByRole('button', { name: 'HeroDrop.promo.box.remove' })).toBeInTheDocument();
      // The order summary is on the page twice (phone and desktop)
      expect(screen.getAllByText('HeroDrop.promo.breakdown.discount')).toHaveLength(2);
      const totalRow = screen.getAllByText('HeroDrop.money.breakdown.total')[0].parentNode
        .parentNode;
      expect(totalRow).toHaveTextContent('135');
      // The buyer never sees the seller's side of it
      expect(screen.queryByText('HeroDrop.promo.breakdown.sentByHeroDrop')).not.toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/owes/i);
    });

    it('"Remove" asks for the full price again and forgets the code', async () => {
      window.localStorage.setItem('heroDropPromoCode', REMEMBERED);
      checkPromoCode.mockResolvedValue({ valid: true });
      const props = pageProps();
      const { rerender } = render(<CheckoutPageWithPayment {...props} />);
      await waitFor(() => expect(props.fetchSpeculatedTransaction).toHaveBeenCalled());
      rerender(<CheckoutPageWithPayment {...props} speculatedTransaction={priceWithCode()} />);
      const requestsBefore = props.fetchSpeculatedTransaction.mock.calls.length;

      fireEvent.click(screen.getByRole('button', { name: 'HeroDrop.promo.box.remove' }));

      await waitFor(() =>
        expect(props.fetchSpeculatedTransaction.mock.calls.length).toBeGreaterThan(requestsBefore)
      );
      expect(lastPriceRequest(props)).not.toHaveProperty('promoCode');
      expect(window.localStorage.getItem('heroDropPromoCode')).toBe(null);
      // No paying the old, lower total while the full price is on its way
      expect(payIsBusy()).toBe(true);

      rerender(<CheckoutPageWithPayment {...props} speculatedTransaction={priceWithoutCode()} />);
      expect(payIsBusy()).toBe(false);
      expect(codeField()).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.promo.breakdown.discount')).not.toBeInTheDocument();
    });
  });

  describe('a code the server refuses', () => {
    it.each(['invalid', 'expired', 'used', 'pending', 'login'])(
      'shows the "%s" message and keeps the full price',
      async reason => {
        checkPromoCode.mockResolvedValue({ valid: false, reason });
        const props = pageProps();
        render(<CheckoutPageWithPayment {...props} />);

        typeAndApply('GRANDOPENING');

        await waitFor(() =>
          expect(boxMessage()).toHaveTextContent(`HeroDrop.promo.box.error.${reason}`)
        );
        expect(props.fetchSpeculatedTransaction).not.toHaveBeenCalled();
        expect(screen.queryByText('HeroDrop.promo.breakdown.discount')).not.toBeInTheDocument();
        // The buyer can still pay the normal price
        expect(payButton()).toBeInTheDocument();
        expect(codeField()).toHaveValue('GRANDOPENING');
      }
    );

    it('says "try again" when the server cannot be reached', async () => {
      checkPromoCode.mockRejectedValue(new Error('offline'));
      const props = pageProps();
      render(<CheckoutPageWithPayment {...props} />);

      typeAndApply('GRANDOPENING');

      await waitFor(() =>
        expect(boxMessage()).toHaveTextContent('HeroDrop.promo.box.error.unknown')
      );
      expect(props.fetchSpeculatedTransaction).not.toHaveBeenCalled();
    });

    it('stops filling in a code this buyer can never use', async () => {
      window.localStorage.setItem('heroDropPromoCode', REMEMBERED);
      checkPromoCode.mockResolvedValue({ valid: false, reason: 'used' });
      render(<CheckoutPageWithPayment {...pageProps()} />);

      await waitFor(() => expect(boxMessage()).toHaveTextContent('HeroDrop.promo.box.error.used'));
      expect(window.localStorage.getItem('heroDropPromoCode')).toBe(null);
    });

    it('keeps a remembered code when the buyer only has to wait or log in', async () => {
      window.localStorage.setItem('heroDropPromoCode', REMEMBERED);
      checkPromoCode.mockResolvedValue({ valid: false, reason: 'pending' });
      render(<CheckoutPageWithPayment {...pageProps()} />);

      await waitFor(() =>
        expect(boxMessage()).toHaveTextContent('HeroDrop.promo.box.error.pending')
      );
      expect(window.localStorage.getItem('heroDropPromoCode')).toEqual(REMEMBERED);
    });
  });

  describe('the server changes its mind after "Apply"', () => {
    const applied = async () => {
      checkPromoCode.mockResolvedValue({ valid: true });
      const props = pageProps();
      const view = render(<CheckoutPageWithPayment {...props} />);
      typeAndApply('GRANDOPENING');
      await waitFor(() => expect(props.fetchSpeculatedTransaction).toHaveBeenCalled());
      return { props, ...view };
    };
    const refusal = reason => ({
      type: 'error',
      name: 'Error',
      message: 'Bad Request',
      status: 400,
      statusText: `heroDropPromo/${reason}`,
    });

    it('refused while pricing: the payment form stays, the reason shows, the full price is asked for', async () => {
      const { props, rerender } = await applied();
      const requestsBefore = props.fetchSpeculatedTransaction.mock.calls.length;

      rerender(<CheckoutPageWithPayment {...props} speculateTransactionError={refusal('used')} />);

      await waitFor(() => expect(boxMessage()).toHaveTextContent('HeroDrop.promo.box.error.used'));
      expect(boxMessage()).not.toHaveTextContent('HeroDrop.promo.box.notCharged');
      expect(payButton()).toBeInTheDocument();
      expect(screen.queryByText('CheckoutPage.speculateFailedMessage')).not.toBeInTheDocument();
      expect(props.fetchSpeculatedTransaction.mock.calls.length).toBeGreaterThan(requestsBefore);
      expect(lastPriceRequest(props)).not.toHaveProperty('promoCode');
    });

    it('a Gold member whose Gold savings are bigger: says so, and asks for the price without the code', async () => {
      const { props, rerender } = await applied();
      rerender(
        <CheckoutPageWithPayment {...props} speculateTransactionError={refusal('goldBetter')} />
      );
      await waitFor(() =>
        expect(boxMessage()).toHaveTextContent('HeroDrop.promo.box.error.goldBetter')
      );
      expect(boxMessage()).not.toHaveTextContent('HeroDrop.promo.box.error.unknown');
      expect(payButton()).toBeInTheDocument();
      expect(lastPriceRequest(props)).not.toHaveProperty('promoCode');
    });

    it('refused while paying: says nothing was charged and shows the full price again', async () => {
      const { props, rerender } = await applied();
      rerender(<CheckoutPageWithPayment {...props} speculatedTransaction={priceWithCode()} />);
      const requestsBefore = props.fetchSpeculatedTransaction.mock.calls.length;

      rerender(
        <CheckoutPageWithPayment
          {...props}
          speculatedTransaction={priceWithCode()}
          initiateOrderError={refusal('used')}
        />
      );

      await waitFor(() => expect(boxMessage()).toHaveTextContent('HeroDrop.promo.box.error.used'));
      expect(boxMessage()).toHaveTextContent('HeroDrop.promo.box.notCharged');
      // The payment form is still there, with everything the buyer typed
      expect(payButton()).toBeInTheDocument();
      expect(screen.queryByText('CheckoutPage.initiateOrderError')).not.toBeInTheDocument();
      expect(props.fetchSpeculatedTransaction.mock.calls.length).toBeGreaterThan(requestsBefore);
      expect(lastPriceRequest(props)).not.toHaveProperty('promoCode');
      // No paying until the full price is back on the page
      expect(payIsBusy()).toBe(true);

      rerender(
        <CheckoutPageWithPayment
          {...props}
          speculatedTransaction={priceWithoutCode()}
          initiateOrderError={refusal('used')}
        />
      );
      expect(payIsBusy()).toBe(false);
      expect(boxMessage()).toHaveTextContent('HeroDrop.promo.box.notCharged');
      expect(screen.queryByText('HeroDrop.promo.breakdown.discount')).not.toBeInTheDocument();
    });

    it('any other checkout error is shown the usual way', () => {
      const props = pageProps({
        initiateOrderError: { type: 'error', name: 'Error', message: 'Server Error', status: 500 },
      });
      render(<CheckoutPageWithPayment {...props} />);

      expect(payButton()).toBe(null);
      expect(codeField()).not.toBeInTheDocument();
    });
  });

  describe('a buyer who copied the code or clicked the bar', () => {
    it('gets the code filled in and tried for them', async () => {
      window.localStorage.setItem('heroDropPromoCode', REMEMBERED);
      checkPromoCode.mockResolvedValue({ valid: true });
      const props = pageProps();
      render(<CheckoutPageWithPayment {...props} />);

      expect(checkPromoCode).toHaveBeenCalledWith({
        code: 'GRANDOPENING',
        transactionId: undefined,
        listingId: 'listing1',
      });
      await waitFor(() => expect(props.fetchSpeculatedTransaction).toHaveBeenCalled());
      expect(lastPriceRequest(props)).toEqual(
        expect.objectContaining({ promoCode: 'GRANDOPENING' })
      );
    });

    it('sees the code in the box when the server says no', async () => {
      window.localStorage.setItem('heroDropPromoCode', REMEMBERED);
      checkPromoCode.mockResolvedValue({ valid: false, reason: 'login' });
      render(<CheckoutPageWithPayment {...pageProps()} />);

      await waitFor(() => expect(boxMessage()).toHaveTextContent('HeroDrop.promo.box.error.login'));
      expect(codeField()).toHaveValue('GRANDOPENING');
    });

    it('is not offered a code from an older offer', () => {
      window.localStorage.setItem('heroDropPromoCode', 'SPRING|2026-04-30');
      render(<CheckoutPageWithPayment {...pageProps()} />);

      expect(checkPromoCode).not.toHaveBeenCalled();
      expect(codeField()).toHaveValue('');
    });
  });

  describe('an order that is already placed (the buyer came back to finish paying)', () => {
    const transitions = getProcess('default-purchase').transitions;
    const placedOrder = lineItems =>
      createTransaction({
        id: 'order',
        lineItems,
        total: new Money(13500, 'USD'),
        lastTransition: transitions.REQUEST_PAYMENT,
        lastTransitionedAt: new Date(),
        transitions: [
          { createdAt: new Date(), by: 'customer', transition: transitions.REQUEST_PAYMENT },
        ],
        customer: createUser('currentUser'),
        provider: createUser('author'),
        listing,
      });

    it('with the code: shows it as applied and it cannot be taken off', () => {
      window.localStorage.setItem('heroDropPromoCode', REMEMBERED);
      const props = pageProps({
        speculatedTransaction: null,
        pageData: {
          orderData: { quantity: 1, deliveryMethod: 'shipping' },
          listing,
          transaction: placedOrder([itemLine, feeLine, discountLine]),
        },
      });
      render(<CheckoutPageWithPayment {...props} />);

      expect(screen.getByText('HeroDrop.promo.box.applied')).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'HeroDrop.promo.box.remove' })
      ).not.toBeInTheDocument();
      expect(codeField()).not.toBeInTheDocument();
      // The price of a placed order is settled: nothing is asked again
      expect(checkPromoCode).not.toHaveBeenCalled();
      expect(props.fetchSpeculatedTransaction).not.toHaveBeenCalled();
    });

    it('without the code: no box, the price cannot change any more', () => {
      window.localStorage.setItem('heroDropPromoCode', REMEMBERED);
      const props = pageProps({
        speculatedTransaction: null,
        pageData: {
          orderData: { quantity: 1, deliveryMethod: 'shipping' },
          listing,
          transaction: placedOrder([itemLine, feeLine]),
        },
      });
      render(<CheckoutPageWithPayment {...props} />);

      expect(codeField()).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.promo.box.applied')).not.toBeInTheDocument();
      expect(checkPromoCode).not.toHaveBeenCalled();
    });
  });
});
