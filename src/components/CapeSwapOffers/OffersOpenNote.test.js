import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { types as sdkTypes } from '../../util/sdkLoader';
import messages from '../../translations/en.json';

import OffersOpenNote from './OffersOpenNote';

const { screen } = testingLibrary;
const { UUID, Money } = sdkTypes;

// A made-up listing for the test only
const listingWith = ({ publicData = {}, stock = 1, state = 'published' } = {}) => ({
  id: new UUID('listing-1'),
  type: 'listing',
  attributes: {
    state,
    price: new Money(10000, 'USD'),
    publicData: { unitType: 'item', listingType: 'sell-new-products', ...publicData },
  },
  currentStock: { attributes: { quantity: stock } },
});

const launchState = (mode, offers = false) => ({
  capeswapLaunchMode: { launch: { mode, buyingOpens: '2027-01-20' } },
  capeswapBuying: { switches: { offers } },
});

const note = (listing, initialState, isOwn = false) =>
  render(<OffersOpenNote listing={listing} isOwn={isOwn} />, { messages, initialState });

describe('OffersOpenNote ("Offers open January 20")', () => {
  it('shows while buying is closed, on a listing that takes offers', () => {
    note(listingWith(), launchState('sellers_only'));
    expect(screen.getByTestId('capeswap-offers-open-note')).toHaveTextContent(
      'Offers open January 20'
    );
  });

  it('goes away once LAUNCH_MODE is open', () => {
    note(listingWith(), launchState('open'));
    expect(screen.queryByTestId('capeswap-offers-open-note')).not.toBeInTheDocument();
  });

  it('is not shown while offers are on (the usual "Offers welcome" label shows then)', () => {
    note(listingWith(), launchState('open', true));
    expect(screen.queryByTestId('capeswap-offers-open-note')).not.toBeInTheDocument();
  });

  it("is not shown on the seller's own listing", () => {
    note(listingWith(), launchState('sellers_only'), true);
    expect(screen.queryByTestId('capeswap-offers-open-note')).not.toBeInTheDocument();
  });

  it('is not shown when the seller turned offers off, the item is sold out or closed', () => {
    const { unmount } = note(
      listingWith({ publicData: { capeswapOffersOff: true } }),
      launchState('sellers_only')
    );
    expect(screen.queryByTestId('capeswap-offers-open-note')).not.toBeInTheDocument();
    unmount();
    const second = note(listingWith({ stock: 0 }), launchState('sellers_only'));
    expect(screen.queryByTestId('capeswap-offers-open-note')).not.toBeInTheDocument();
    second.unmount();
    note(listingWith({ state: 'closed' }), launchState('sellers_only'));
    expect(screen.queryByTestId('capeswap-offers-open-note')).not.toBeInTheDocument();
  });

  it('uses the day from LAUNCH_BUYING_OPENS', () => {
    note(listingWith(), {
      capeswapLaunchMode: { launch: { mode: 'sellers_only', buyingOpens: '2027-02-03' } },
      capeswapBuying: { switches: { offers: false } },
    });
    expect(screen.getByTestId('capeswap-offers-open-note')).toHaveTextContent(
      'Offers open February 3'
    );
  });
});
