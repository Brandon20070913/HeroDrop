import React from 'react';
import '@testing-library/jest-dom';
import { MemoryRouter, useLocation } from 'react-router-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';

import BottomBar, { showsBottomBar } from './BottomBar';

const { screen, within, fireEvent } = testingLibrary;

// Shows the page's address, to see what the Account tab does
const Address = () => {
  const location = useLocation();
  return <p data-testid="address">{`${location.pathname}${location.search}`}</p>;
};

describe('BottomBar', () => {
  it('has Home, Search, Sell, Hearts and Account, in that order', () => {
    render(<BottomBar routeName="LandingPage" />, { messages });
    const bar = screen.getByRole('navigation', { name: 'Main' });
    const tabs = within(bar).getAllByRole('listitem');
    expect(tabs.map(t => t.textContent)).toEqual(['Home', 'Search', 'Sell', 'Hearts', 'Account']);
    const links = within(bar).getAllByRole('link');
    expect(links.map(l => l.getAttribute('href'))).toEqual(['/', '/s', '/l/new', '/favorites']);
    expect(links[0]).toHaveAttribute('aria-current', 'page');
    expect(links[1]).not.toHaveAttribute('aria-current');
  });

  // User friction X4: Account used to open Contact details, with no orders and no sign-out
  it('opens the phone menu from Account, keeping the search', () => {
    render(
      <MemoryRouter initialEntries={['/s?keywords=batman&pub_universe=dc']}>
        <BottomBar routeName="SearchPage" />
        <Address />
      </MemoryRouter>,
      { messages }
    );
    const account = screen.getByRole('button', { name: 'Account' });
    expect(account).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.click(account);
    const address = screen.getByTestId('address').textContent;
    expect(address.startsWith('/s?')).toBe(true);
    expect(address).toContain('mobilemenu=open');
    expect(address).toContain('keywords=batman');
    expect(address).toContain('pub_universe=dc');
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
