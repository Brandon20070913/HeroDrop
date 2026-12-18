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
const { screen, userEvent } = testingLibrary;
const noop = () => null;

// CapeSwap faster checkout (Build 1, CHECKOUT_FAST): the checkout page with the switch on and
// off. In tests a message shows as its own name.

const routeConfiguration = [
  { path: '/', name: 'LandingPage', component: () => <div /> },
  { path: '/login', name: 'LoginPage', component: () => <div /> },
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

const savedCardOf = card => ({
  stripeCustomer: {
    id: new UUID('stripe-customer'),
    type: 'stripeCustomer',
    attributes: { stripeCustomerId: 'cus_test' },
    defaultPaymentMethod: {
      id: new UUID('saved-card'),
      type: 'stripePaymentMethod',
      attributes: {
        type: 'stripe-payment-method/card',
        stripePaymentMethodId: 'pm_test',
        card: {
          brand: 'visa',
          last4Digits: '4242',
          expirationMonth: 12,
          expirationYear: 2099,
          ...card,
        },
      },
    },
  },
});

const buyerOf = ({ book = [], card = null } = {}) => {
  const user = createCurrentUser('buyer', {}, card ? savedCardOf(card === true ? {} : card) : {});
  user.attributes.profile.privateData = { capeswapAddressBook: book };
  return user;
};

const ON = { initialState: { capeswapBuying: { switches: { checkoutFast: true } } } };
const OFF = { initialState: { capeswapBuying: { switches: { checkoutFast: false } } } };

describe('CheckoutPage with faster checkout', () => {
  beforeEach(() => {
    window.matchMedia = jest.fn(() => ({
      matches: true,
      addEventListener: noop,
      removeEventListener: noop,
    }));
    window.Stripe = jest.fn(() => fakeStripe());
  });

  afterEach(() => {
    delete window.Stripe;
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

  const propsOf = currentUser => ({
    dispatch: noop,
    history: {
      push: noop,
      replace: noop,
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
  });

  const renderPage = (currentUser, options) =>
    render(<CheckoutPageWithPayment {...propsOf(currentUser)} />, options);

  it('is the checkout it was while the switch is off, even with a saved address and card', () => {
    const { container } = renderPage(buyerOf({ book: [HOME], card: true }), OFF);
    expect(screen.queryByText('HeroDrop.checkoutFast.review.title')).not.toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.checkoutFast.total')).not.toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.checkoutFast.address.save')).not.toBeInTheDocument();
    expect(
      container.querySelector('[role="complementary"] button[type="submit"]')
    ).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'HeroDrop.addresses.line1Label' })).toHaveValue('');
    expect(
      screen.getByRole('button', { name: 'StripePaymentForm.submitPaymentInfo' })
    ).toBeInTheDocument();
  });

  it('is the checkout it was when nothing says the switch is on', () => {
    renderPage(buyerOf({ book: [HOME], card: true }));
    expect(screen.queryByText('HeroDrop.checkoutFast.review.title')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'StripePaymentForm.submitPaymentInfo' })
    ).toBeInTheDocument();
  });

  it('gives a first-time buyer the address fields, "Save this address" ticked, and the Pay button', () => {
    const { container } = renderPage(buyerOf(), ON);
    expect(screen.queryByText('HeroDrop.checkoutFast.review.title')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'HeroDrop.addresses.line1Label' })).toBeVisible();
    expect(
      screen.getByRole('checkbox', { name: 'HeroDrop.checkoutFast.address.save' })
    ).toBeChecked();
    // Billing address same as shipping from the start: it is not asked a second time
    expect(
      screen.getByRole('checkbox', { name: 'StripePaymentForm.sameBillingAndShippingAddress' })
    ).toBeChecked();
    expect(container.querySelector('input[name="addressLine1"]')).not.toBeInTheDocument();
    // In the form, in the bar at the bottom of a phone, and under the total in the summary
    expect(screen.getAllByRole('button', { name: 'HeroDrop.checkoutFast.pay' })).toHaveLength(3);
    expect(screen.getByText('HeroDrop.checkoutFast.total')).toBeInTheDocument();
  });

  it('fills in the default address of a buyer who has one but no saved card', () => {
    const { container } = renderPage(buyerOf({ book: [HOME] }), ON);
    expect(screen.queryByText('HeroDrop.checkoutFast.review.title')).not.toBeInTheDocument();
    expect(container.querySelector('input[name="recipientAddressLine1"]')).toHaveValue(
      '215 Clayton St'
    );
    expect(
      screen.getByRole('button', { name: 'HeroDrop.checkoutFast.address.useDifferent' })
    ).toBeInTheDocument();
    // The card is still asked for
    expect(container.querySelector('[data-card-field="number"]')).toBeInTheDocument();
  });

  it('shows the short review screen to a buyer with a saved address and a saved card', async () => {
    const user = userEvent.setup();
    const { container } = renderPage(buyerOf({ book: [HOME], card: true }), ON);

    expect(
      screen.getByRole('heading', { name: 'HeroDrop.checkoutFast.review.title' })
    ).toBeInTheDocument();
    expect(screen.getByText('215 Clayton St')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.checkoutFast.review.cardLine')).toBeInTheDocument();
    // No address form and no card form
    expect(
      screen.queryByRole('heading', { name: 'ShippingDetails.title' })
    ).not.toBeInTheDocument();
    expect(container.querySelector('[data-card-field="number"]')).not.toBeInTheDocument();
    expect(container.querySelector('input[name="recipientAddressLine1"]')).toHaveValue(
      '215 Clayton St'
    );
    // In the form, in the bar at the bottom of a phone, and under the total in the summary
    expect(screen.getAllByRole('button', { name: 'HeroDrop.checkoutFast.pay' })).toHaveLength(3);

    // "Change" next to the address opens the list of saved addresses
    await user.click(
      screen.getByRole('button', { name: 'HeroDrop.checkoutFast.review.changeAddress' })
    );
    expect(screen.queryByText('HeroDrop.checkoutFast.review.title')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'ShippingDetails.title' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio').length).toBeGreaterThanOrEqual(2);
  });

  // CapeSwap: State is required. A saved address from before that, with no state, or with the
  // state written out in full
  it('gives the address form, not the review screen, for a saved address with no state', () => {
    const { container } = renderPage(buyerOf({ book: [{ ...HOME, state: '' }], card: true }), ON);
    expect(screen.queryByText('HeroDrop.checkoutFast.review.title')).not.toBeInTheDocument();
    expect(screen.getByText('HeroDrop.checkout.address.pickState')).toBeInTheDocument();
    expect(container.querySelector('input[name="recipientAddressLine1"]')).toHaveValue(
      '215 Clayton St'
    );
    expect(container.querySelector('select[name="recipientState"]')).toHaveValue('');
  });

  // CapeSwap: a US ZIP code needs 5 digits. A saved address from before that, with a shorter one
  it('gives the address form, not the review screen, for a saved address without a 5-digit ZIP', () => {
    const { container } = renderPage(
      buyerOf({ book: [{ ...HOME, postal: '9411' }], card: true }),
      ON
    );
    expect(screen.queryByText('HeroDrop.checkoutFast.review.title')).not.toBeInTheDocument();
    expect(screen.getByText('HeroDrop.checkout.address.fixZip')).toBeInTheDocument();
    expect(container.querySelector('input[name="recipientPostal"]')).toHaveValue('9411');
    expect(container.querySelector('select[name="recipientState"]')).toHaveValue('CA');
  });

  it('shows the review screen for a saved address with a ZIP+4 code', () => {
    renderPage(buyerOf({ book: [{ ...HOME, postal: '94117-1234' }], card: true }), ON);
    expect(
      screen.getByRole('heading', { name: 'HeroDrop.checkoutFast.review.title' })
    ).toBeInTheDocument();
  });

  it('shows the review screen for an older saved address with the full state name', () => {
    const { container } = renderPage(
      buyerOf({ book: [{ ...HOME, state: 'California' }], card: true }),
      ON
    );
    expect(
      screen.getByRole('heading', { name: 'HeroDrop.checkoutFast.review.title' })
    ).toBeInTheDocument();
    expect(screen.getByText('San Francisco, CA 94117')).toBeInTheDocument();
    expect(container.querySelector('select[name="recipientState"]')).toHaveValue('CA');
  });

  it('has a Pay button under the total in the summary that presses the form', () => {
    const { container } = renderPage(buyerOf({ book: [HOME], card: true }), ON);
    const form = container.querySelector('form#CheckoutPagePaymentForm-form');
    expect(form).toBeInTheDocument();
    const button = container.querySelector('[role="complementary"] button[type="submit"]');
    expect(button).toHaveTextContent('HeroDrop.checkoutFast.pay');
    expect(button).toHaveAttribute('form', 'CheckoutPagePaymentForm-form');
    expect(button).toBeEnabled();
  });

  it('opens the card part when "Change" is pressed next to the card', async () => {
    const user = userEvent.setup();
    renderPage(buyerOf({ book: [HOME], card: true }), ON);
    await user.click(
      screen.getByRole('button', { name: 'HeroDrop.checkoutFast.review.changeCard' })
    );
    expect(screen.queryByText('HeroDrop.checkoutFast.review.title')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'StripePaymentForm.payWithHeading' })
    ).toBeInTheDocument();
    // The address stays as the short card
    expect(
      screen.getByRole('button', { name: 'HeroDrop.checkoutFast.address.useDifferent' })
    ).toBeInTheDocument();
  });

  it('opens the review screen up when the saved card did not go through', () => {
    const props = {
      ...propsOf(buyerOf({ book: [HOME], card: true })),
      confirmCardPaymentError: {
        type: 'card_error',
        code: 'card_declined',
        message: 'Your card was declined.',
      },
    };
    render(<CheckoutPageWithPayment {...props} />, ON);
    expect(screen.queryByText('HeroDrop.checkoutFast.review.title')).not.toBeInTheDocument();
    // The saved card can be seen and changed, and the message says what happened
    expect(
      screen.getByRole('heading', { name: 'StripePaymentForm.payWithHeading' })
    ).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.checkoutFast.problem.declined.title')).toBeInTheDocument();
  });

  // The card was declined: the order exists now (payment pending) and keeps its address
  const startedOrder = () => {
    const tx = createTransaction({
      id: 'tx-started',
      lineItems,
      total: new Money(6500, 'USD'),
      lastTransition: 'transition/request-payment',
      transitions: [
        {
          createdAt: new Date(),
          by: 'customer',
          transition: 'transition/request-payment',
        },
      ],
    });
    tx.attributes.protectedData = {
      shippingDetails: {
        name: 'Bea Buyer',
        address: {
          line1: '215 Clayton St',
          postalCode: '94117',
          city: 'San Francisco',
          state: 'CA',
          country: 'US',
        },
      },
    };
    return tx;
  };
  const declined = {
    type: 'card_error',
    code: 'card_declined',
    message: 'Your card was declined.',
  };

  it('keeps what the buyer typed when a card is declined, and shows the address read-only', async () => {
    const user = userEvent.setup();
    const buyer = buyerOf();
    const before = propsOf(buyer);
    const { container, rerender } = render(<CheckoutPageWithPayment {...before} />, ON);

    await user.type(
      screen.getByRole('textbox', { name: 'HeroDrop.addresses.line1Label' }),
      '215 Clayton St'
    );
    await user.type(
      screen.getByRole('textbox', { name: 'StripePaymentForm.messageLabel' }),
      'Please pack it well'
    );

    // The order was started, then the card was declined
    rerender(
      <CheckoutPageWithPayment
        {...before}
        pageData={{ ...before.pageData, transaction: startedOrder() }}
        confirmCardPaymentError={declined}
      />
    );

    expect(screen.getByText('HeroDrop.checkoutFast.problem.declined.title')).toBeInTheDocument();
    // The note to the seller is still there: the form did not start over
    expect(screen.getByRole('textbox', { name: 'StripePaymentForm.messageLabel' })).toHaveValue(
      'Please pack it well'
    );
    // The address can only be read now
    expect(container.querySelector('input[name="recipientAddressLine1"]')).not.toBeInTheDocument();
    expect(screen.getByText('215 Clayton St')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.checkoutFast.address.locked')).toBeInTheDocument();
    // "Same as shipping" is still ticked, so the billing address is not asked from scratch
    expect(
      screen.getByRole('checkbox', { name: 'StripePaymentForm.sameBillingAndShippingAddress' })
    ).toBeChecked();
    expect(container.querySelector('input[name="addressLine1"]')).not.toBeInTheDocument();
  });

  it('keeps the review screen up while Pay is at work', async () => {
    const user = userEvent.setup();
    const before = {
      ...propsOf(buyerOf({ book: [HOME], card: true })),
      // The order request never answers in this test: Pay stays at work
      onInitiateOrder: jest.fn(() => new Promise(() => {})),
    };
    const { rerender } = render(<CheckoutPageWithPayment {...before} />, ON);
    await user.click(screen.getAllByRole('button', { name: 'HeroDrop.checkoutFast.pay' })[0]);
    expect(before.onInitiateOrder).toHaveBeenCalledTimes(1);

    // Halfway through paying the order exists
    rerender(
      <CheckoutPageWithPayment
        {...before}
        pageData={{ ...before.pageData, transaction: startedOrder() }}
      />
    );
    expect(
      screen.getByRole('heading', { name: 'HeroDrop.checkoutFast.review.title' })
    ).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.checkoutFast.address.locked')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'StripePaymentForm.payWithHeading' })
    ).not.toBeInTheDocument();
  });

  it('shows the address read-only when the page is opened again on a started order', () => {
    const before = propsOf(buyerOf({ book: [HOME], card: true }));
    const { container } = render(
      <CheckoutPageWithPayment
        {...before}
        pageData={{ ...before.pageData, transaction: startedOrder() }}
      />,
      ON
    );
    expect(screen.queryByText('HeroDrop.checkoutFast.review.title')).not.toBeInTheDocument();
    expect(screen.getByText('HeroDrop.checkoutFast.address.locked')).toBeInTheDocument();
    expect(container.querySelector('input[name="recipientAddressLine1"]')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'HeroDrop.checkoutFast.address.useDifferent' })
    ).not.toBeInTheDocument();
  });

  it('asks for a card again when the saved card has expired', () => {
    renderPage(buyerOf({ book: [HOME], card: { expirationMonth: 1, expirationYear: 2020 } }), ON);
    expect(screen.queryByText('HeroDrop.checkoutFast.review.title')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'StripePaymentForm.payWithHeading' })
    ).toBeInTheDocument();
  });
});
