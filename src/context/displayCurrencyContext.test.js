import React from 'react';
import '@testing-library/jest-dom';
import Decimal from 'decimal.js';

import { types as sdkTypes } from '../util/sdkLoader';
import { createListing, createUser } from '../util/testData';
import { renderWithProviders as render, testingLibrary } from '../util/testHelpers';
import { fetchExchangeRates } from '../util/api';
import { getProcess, TX_TRANSITION_ACTOR_CUSTOMER } from '../transactions/transaction';

import { ListingCard, OrderBreakdown } from '../components';
import { ItemPrice } from '../containers/ListingPage/ItemParts';
import { DisplayCurrencyProvider } from './displayCurrencyContext';

// HeroDrop display currency: what a visitor sees on prices around the site after picking
// another currency, and what never changes (the order's own price lines).

// A small list of its own, so these tests do not change when the owner edits the real one.
jest.mock('../config/configDisplayCurrency', () => ({
  on: true,
  baseCurrency: 'USD',
  pinned: ['USD', 'CAD'],
  currencies: [
    { code: 'USD', name: 'US Dollar', flag: 'us' },
    { code: 'CAD', name: 'Canadian Dollar', flag: 'ca' },
  ],
  storageKey: 'testDisplayCurrency',
}));

jest.mock('../util/api', () => ({
  ...jest.requireActual('../util/api'),
  fetchExchangeRates: jest.fn(),
}));

const { screen, waitFor } = testingLibrary;
const { Money, UUID } = sdkTypes;

const RATES = { base: 'USD', date: '2026-12-04', rates: { CAD: 1.4 } };

const withCurrency = ui => <DisplayCurrencyProvider>{ui}</DisplayCurrencyProvider>;
const ratesLoaded = () => waitFor(() => expect(fetchExchangeRates).toHaveBeenCalledTimes(1));

const transaction = () => {
  const transitions = getProcess('default-purchase')?.transitions;
  const created = new Date(Date.UTC(2026, 11, 4));
  return {
    id: new UUID('example-transaction'),
    type: 'transaction',
    attributes: {
      processName: 'default-purchase',
      processVersion: 1,
      createdAt: created,
      lastTransitionedAt: created,
      lastTransition: transitions.REQUEST_PAYMENT,
      transitions: [
        {
          createdAt: created,
          by: TX_TRANSITION_ACTOR_CUSTOMER,
          transition: transitions.REQUEST_PAYMENT,
        },
      ],
      payinTotal: new Money(16000, 'USD'),
      payoutTotal: new Money(16000, 'USD'),
      lineItems: [
        {
          code: 'line-item/item',
          includeFor: ['customer', 'provider'],
          quantity: new Decimal(1),
          unitPrice: new Money(15000, 'USD'),
          lineTotal: new Money(15000, 'USD'),
          reversal: false,
        },
        {
          code: 'line-item/shipping-fee',
          includeFor: ['customer', 'provider'],
          quantity: new Decimal(1),
          unitPrice: new Money(1000, 'USD'),
          lineTotal: new Money(1000, 'USD'),
          reversal: false,
        },
      ],
    },
  };
};

const breakdown = (userRole, atCheckout = false) => (
  <OrderBreakdown
    atCheckout={atCheckout}
    userRole={userRole}
    currency="USD"
    marketplaceName="HeroDrop"
    transaction={transaction()}
  />
);

const itemPriceProps = {
  price: new Money(15000, 'USD'),
  publicData: { listingType: 'sell-new-products' },
  validListingTypes: [{ listingType: 'sell-new-products', defaultListingFields: { price: true } }],
  marketplaceCurrency: 'USD',
};

describe('display currency around the site', () => {
  beforeEach(() => {
    window.localStorage.clear();
    fetchExchangeRates.mockReset();
    fetchExchangeRates.mockResolvedValue(RATES);
  });

  describe('with another currency picked', () => {
    beforeEach(() => {
      window.localStorage.setItem('testDisplayCurrency', 'CAD');
    });

    it('shows an estimate on the item page, with the real price under it', async () => {
      render(withCurrency(<ItemPrice {...itemPriceProps} />), {
        messages: { 'HeroDrop.currency.about': 'About {price}' },
      });

      // "About" goes before the estimate (fix #13); the amount is left alone by the browser's
      // translator (user friction #16)
      const amount = await screen.findByText('CA$210.00');
      expect(amount).toHaveAttribute('translate', 'no');
      expect(amount.parentElement).toHaveTextContent('About CA$210.00');
      expect(screen.getByText('HeroDrop.currency.realPrice')).toBeInTheDocument();
      expect(screen.queryByText('$150')).not.toBeInTheDocument();
    });

    it('shows an estimate on a listing card and says the real price in its label', async () => {
      const listing = createListing('listing1', {}, { author: createUser('user1') });
      // The card's own wording, so the amounts inside it can be read here
      const messages = {
        'ListingCard.price': '{priceValue} {pricePerUnit}',
        'ListingCard.screenreader.label': '{listingTitle}, {formattedPrice}',
        'HeroDrop.currency.realPriceTooltip': 'Real price: {price} {currency}',
        'HeroDrop.currency.about': 'About {price}',
      };
      render(withCurrency(<ListingCard listing={listing} />), { messages });

      // $55 at 1.4
      const amount = await screen.findByText(/CA\$77\.00/);
      expect(amount).toHaveAttribute('translate', 'no');
      const estimate = amount.parentElement;
      expect(estimate).toHaveTextContent('About CA$77.00');
      expect(estimate.closest('[title]')).toHaveAttribute('title', 'Real price: $55 USD');
      expect(screen.getByRole('link')).toHaveAccessibleName(
        // the estimate as shown, then the real price last (fix #50)
        'listing1 title, About CA$77.00, ListingCard.author, Real price: $55 USD'
      );
    });

    it('keeps every line of an order in US dollars and adds the note for the buyer', async () => {
      render(withCurrency(breakdown('customer')));
      await ratesLoaded();

      expect(await screen.findByText('HeroDrop.currency.chargedInUsd')).toBeInTheDocument();
      expect(screen.getByText('$150.00')).toBeInTheDocument();
      expect(screen.getByText('$160.00')).toBeInTheDocument();
      expect(screen.queryByText(/CA\$/)).not.toBeInTheDocument();
    });

    it("at checkout, says the buyer pays in US dollars at their bank's rate (fix #13)", async () => {
      render(withCurrency(breakdown('customer', true)));
      await ratesLoaded();

      expect(await screen.findByText('HeroDrop.currency.checkoutNote')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.currency.chargedInUsd')).not.toBeInTheDocument();
    });

    it('does not show the note to the seller', async () => {
      render(withCurrency(breakdown('provider')));
      await ratesLoaded();

      expect(screen.getByText('$160.00')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.currency.chargedInUsd')).not.toBeInTheDocument();
    });

    it('shows the real prices when the rates cannot be loaded', async () => {
      fetchExchangeRates.mockRejectedValue(new Error('no rates'));
      render(withCurrency(<ItemPrice {...itemPriceProps} />));
      await ratesLoaded();

      expect(screen.getByText('$150')).toBeInTheDocument();
      expect(screen.queryByText(/About|HeroDrop\.currency\.about/)).not.toBeInTheDocument();
    });

    it('makes no estimate for an item that is not priced in US dollars', async () => {
      const listing = createListing(
        'listing2',
        { price: new Money(5500, 'EUR') },
        { author: createUser('user1') }
      );
      const messages = { 'ListingCard.price': '{priceValue} {pricePerUnit}' };
      render(withCurrency(<ListingCard listing={listing} />), { messages });
      await ratesLoaded();

      expect(screen.getByText('ListingCard.unsupportedPrice')).toBeInTheDocument();
      expect(screen.queryByText(/CA\$/)).not.toBeInTheDocument();
      expect(screen.queryByText(/About|HeroDrop\.currency\.about/)).not.toBeInTheDocument();
    });
  });

  describe('with US dollars', () => {
    it('shows real prices and no note', () => {
      render(
        withCurrency(
          <>
            <ItemPrice {...itemPriceProps} />
            {breakdown('customer')}
          </>
        )
      );

      expect(screen.getByText('$150')).toBeInTheDocument();
      expect(screen.queryByText(/About|HeroDrop\.currency\.about/)).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.currency.chargedInUsd')).not.toBeInTheDocument();
      expect(fetchExchangeRates).not.toHaveBeenCalled();
    });
  });

  describe('without the app wrapper', () => {
    it('shows real prices, whatever is remembered on the device', () => {
      window.localStorage.setItem('testDisplayCurrency', 'CAD');
      render(<ItemPrice {...itemPriceProps} />);

      expect(screen.getByText('$150')).toBeInTheDocument();
      expect(fetchExchangeRates).not.toHaveBeenCalled();
    });
  });
});

// User friction #18: prices drawn in dollars before the page ran stay invisible until they show
// in the picked currency (the class comes from a script in server/renderer.js)
describe('prices waiting for the picked currency', () => {
  const pending = () => document.documentElement.classList.contains('capeswapPricePending');

  beforeEach(() => {
    window.localStorage.clear();
    fetchExchangeRates.mockReset();
    document.documentElement.classList.add('capeswapPricePending');
  });
  afterEach(() => document.documentElement.classList.remove('capeswapPricePending'));

  it('are shown once the estimate is ready, not before', async () => {
    window.localStorage.setItem('testDisplayCurrency', 'CAD');
    let answer;
    fetchExchangeRates.mockReturnValue(new Promise(resolve => (answer = resolve)));
    render(withCurrency(<ItemPrice {...itemPriceProps} />), {
      messages: { 'HeroDrop.currency.about': 'About {price}' },
    });
    await ratesLoaded();
    // The price is marked, and still waiting
    expect(screen.getByText('$150').closest('[data-capeswap-price]')).not.toBeNull();
    expect(pending()).toBe(true);

    answer(RATES);
    expect((await screen.findByText('CA$210.00')).parentElement).toHaveTextContent(
      'About CA$210.00'
    );
    await waitFor(() => expect(pending()).toBe(false));
  });

  it('are shown in dollars when the rates cannot be loaded', async () => {
    window.localStorage.setItem('testDisplayCurrency', 'CAD');
    fetchExchangeRates.mockRejectedValue(new Error('no rates'));
    render(withCurrency(<ItemPrice {...itemPriceProps} />));
    await waitFor(() => expect(pending()).toBe(false));
    expect(screen.getByText('$150')).toBeInTheDocument();
  });

  it('are shown at once with US dollars picked', async () => {
    render(withCurrency(<ItemPrice {...itemPriceProps} />));
    await waitFor(() => expect(pending()).toBe(false));
    expect(fetchExchangeRates).not.toHaveBeenCalled();
  });
});
