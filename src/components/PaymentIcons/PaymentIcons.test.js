import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { createCurrentUser, createListing, createStock, createUser } from '../../util/testData';
import { types as sdkTypes } from '../../util/sdkLoader';
import messages from '../../translations/en.json';
import configBuying from '../../config/configCapeSwapBuying';
import PaymentIcons from './PaymentIcons';

const { screen, waitFor, within } = testingLibrary;
const { Money } = sdkTypes;

// The browser is asked once per page load, so each test gives its own answer here
let mockWallet = null;
const mockAsked = jest.fn();
jest.mock('../../util/capeswapWallets', () => ({
  ...jest.requireActual('../../util/capeswapWallets'),
  askWallet: params => {
    mockAsked(params);
    return Promise.resolve(mockWallet);
  },
}));

const CARDS = [
  'Visa',
  'Mastercard',
  'American Express',
  'Discover',
  'Diners Club',
  'JCB',
  'UnionPay',
];

const listingOf = ({ cents = 10000, quantity = 1, publicData = {} } = {}) => ({
  ...createListing(
    'listing',
    {
      state: 'published',
      price: new Money(cents, 'USD'),
      publicData: {
        listingType: 'sell-new-products',
        transactionProcessAlias: 'default-purchase/release-1',
        unitType: 'item',
        shippingEnabled: true,
        ...publicData,
      },
    },
    { author: createUser('seller') }
  ),
  currentStock: createStock('stock', { quantity }),
});

const draw = (listing, switches = {}, state = {}) =>
  render(<PaymentIcons listing={listing} />, {
    messages,
    initialState: { capeswapBuying: { switches }, ...state },
  });

const names = () =>
  within(screen.getByRole('list', { name: 'Payment methods we accept' }))
    .getAllByRole('listitem')
    .map(item => item.querySelector('.name').textContent);

describe('PaymentIcons', () => {
  beforeEach(() => {
    mockWallet = null;
    mockAsked.mockClear();
    window.Stripe = jest.fn();
  });
  afterEach(() => {
    delete window.Stripe;
  });

  it('shows the cards checkout takes, each with a name for screen readers', () => {
    draw(listingOf());
    expect(names()).toEqual(CARDS);
    expect(configBuying.paymentIcons.cards).toHaveLength(CARDS.length);
    // Without the wallet switch, Stripe isn't asked anything
    expect(mockAsked).not.toHaveBeenCalled();
  });

  it('shows Apple Pay or Google Pay only when this browser has it', async () => {
    mockWallet = 'applePay';
    draw(listingOf(), { checkoutWallets: true });
    await waitFor(() => expect(names()).toEqual([...CARDS, 'Apple Pay']));
  });

  it('shows no wallet in a browser without one', async () => {
    draw(listingOf(), { checkoutWallets: true });
    await waitFor(() => expect(mockAsked).toHaveBeenCalled());
    expect(names()).toEqual(CARDS);
  });

  it('shows Klarna only while it is on and the item fits checkout’s rule for it', () => {
    const { unmount } = draw(listingOf(), { checkoutKlarna: true });
    expect(names()).toEqual([...CARDS, 'Klarna']);
    unmount();

    const small = draw(listingOf({ cents: 4900 }), { checkoutKlarna: true });
    expect(names()).toEqual(CARDS);
    small.unmount();

    draw(listingOf({ publicData: { shippingEnabled: false, pickupEnabled: true } }), {
      checkoutKlarna: true,
    });
    expect(names()).toEqual(CARDS);
  });

  it('shows nothing where there is no "Add to cart"', () => {
    const sold = draw(listingOf({ quantity: 0 }));
    expect(screen.queryByTestId('payment-icons')).toBeNull();
    sold.unmount();

    draw(listingOf(), {}, { user: { currentUser: createCurrentUser('seller') } });
    expect(screen.queryByTestId('payment-icons')).toBeNull();
  });
});
