import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';

import BottomBar, { showsBottomBar } from './BottomBar';

const { screen, within } = testingLibrary;

describe('BottomBar', () => {
  it('has Home, Search, Sell, Hearts and Account, in that order', () => {
    render(<BottomBar routeName="LandingPage" />, { messages });
    const bar = screen.getByRole('navigation', { name: 'Main' });
    const links = within(bar).getAllByRole('link');
    expect(links.map(l => l.textContent)).toEqual(['Home', 'Search', 'Sell', 'Hearts', 'Account']);
    expect(links.map(l => l.getAttribute('href'))).toEqual([
      '/',
      '/s',
      '/l/new',
      '/favorites',
      '/account',
    ]);
    expect(links[0]).toHaveAttribute('aria-current', 'page');
    expect(links[1]).not.toHaveAttribute('aria-current');
  });

  it('marks Search on the search page', () => {
    render(<BottomBar routeName="SearchPage" />, { messages });
    expect(screen.getByRole('link', { name: 'Search' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('BottomBar with pages missing from the route list', () => {
  it('leaves out a tab whose page is missing instead of breaking the page', () => {
    const routeConfiguration = [
      { path: '/', name: 'LandingPage', component: () => null },
      { path: '/favorites', name: 'FavoriteListingsPage', component: () => null },
    ];
    render(<BottomBar routeName="LandingPage" />, { messages, routeConfiguration });
    expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual(['Home', 'Hearts']);
  });
});

describe('showsBottomBar()', () => {
  it('shows on browsing pages', () => {
    ['LandingPage', 'SearchPage', 'ProfilePage', 'FavoriteListingsPage', 'CMSPage'].forEach(name =>
      expect(showsBottomBar(name)).toBe(true)
    );
  });

  it('never shows where it could cover a Buy button, checkout or a form', () => {
    [
      'ListingPage',
      'ListingPageVariant',
      'ListingPageCanonical',
      'CheckoutPage',
      'CheckoutDetailsPage',
      'CartPage',
      'OrderDetailsPage',
      'SaleDetailsPage',
      'NewListingPage',
      'EditListingPage',
      'LoginPage',
      'SignupPage',
      undefined,
    ].forEach(name => expect(showsBottomBar(name)).toBe(false));
  });
});
