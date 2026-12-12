import React from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser, fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import TopbarMobileMenu from './TopbarMobileMenu';

// Premium is switched off for these tests, whichever way the real switch stands.
// TopbarMobileMenu.premium.test.js has the menu with Premium switched on.
jest.mock('../../../../config/configHeroDropPremium', () => ({
  __esModule: true,
  default: { premiumOn: false },
}));

const { screen } = testingLibrary;

// In tests every text is shown as its own key
const TRANSLATE_TEXT = 'HeroDrop.topbar.translate';
const SELL_TEXT = 'TopbarMobileMenu.newListingLink';

const customLinks = [
  {
    group: 'primary',
    type: 'internal',
    text: 'About',
    href: '/p/about',
    route: { name: 'CMSPage', params: { pageId: 'about' }, to: {} },
  },
  { group: 'secondary', type: 'external', text: 'Blog', href: 'https://blog.example.com' },
];

const signedOutProps = {
  isAuthenticated: false,
  currentUser: null,
  customLinks,
  showCreateListingsLink: true,
  marketplaceName: 'HeroDrop',
  intl: fakeIntl,
  onLogout: () => {},
};

describe('TopbarMobileMenu', () => {
  it('lists the Console links and the link for posting a new listing', () => {
    render(<TopbarMobileMenu {...signedOutProps} />);

    expect(screen.getByRole('link', { name: 'About' })).toHaveAttribute('href', '/p/about');
    expect(screen.getByRole('link', { name: 'Blog' })).toHaveAttribute(
      'href',
      'https://blog.example.com'
    );
    expect(screen.getByText(SELL_TEXT).closest('a')).toHaveAttribute('href', '/l/new');
  });

  it('has no Premium link while Premium is switched off', () => {
    render(<TopbarMobileMenu {...signedOutProps} />);

    expect(screen.queryByText('HeroDrop.premium.link')).not.toBeInTheDocument();
  });

  it('leaves "Translate" out when its page does not exist yet', () => {
    render(<TopbarMobileMenu {...signedOutProps} translateLink={null} />);

    expect(screen.queryByText(TRANSLATE_TEXT)).not.toBeInTheDocument();
  });

  it('shows "Translate" when it has a page to go to', () => {
    const translateLink = {
      type: 'internal',
      href: '/p/about',
      route: { name: 'CMSPage', params: { pageId: 'about' }, to: {} },
    };
    render(<TopbarMobileMenu {...signedOutProps} translateLink={translateLink} />);

    expect(screen.getByText(TRANSLATE_TEXT).closest('a')).toHaveAttribute('href', '/p/about');
  });

  it('opens "Translate" as an outside link when it is on another site', () => {
    const translateLink = { type: 'external', href: 'https://translate.example.com' };
    render(<TopbarMobileMenu {...signedOutProps} translateLink={translateLink} />);

    expect(screen.getByText(TRANSLATE_TEXT).closest('a')).toHaveAttribute(
      'href',
      'https://translate.example.com'
    );
  });

  it('has "Help", which opens the Customer Service page, for a signed-out visitor', () => {
    render(<TopbarMobileMenu {...signedOutProps} />);

    const link = screen.getByRole('link', { name: 'HeroDrop.topbar.help' });
    expect(link).toHaveAttribute('href', '/customer-service');
    expect(link.closest('li').className).not.toMatch(/currentPage/);
  });

  it('has "Help" for a signed-in user too, and marks it on the Customer Service page', () => {
    render(
      <TopbarMobileMenu
        {...signedOutProps}
        isAuthenticated
        currentUser={createCurrentUser('some-user')}
        inboxTab="orders"
        currentPage="CustomerServicePage"
      />
    );

    const link = screen.getByRole('link', { name: 'HeroDrop.topbar.help' });
    expect(link).toHaveAttribute('href', '/customer-service');
    expect(link.closest('li').className).toMatch(/currentPage/);
  });
  it('has "View profile" first among a signed-in member\'s links, going to their own profile', () => {
    render(
      <TopbarMobileMenu
        {...signedOutProps}
        isAuthenticated
        currentUser={createCurrentUser('some-user')}
        inboxTab="orders"
      />
    );

    const link = screen.getByRole('link', { name: 'HeroDrop.topbar.viewProfile' });
    expect(link).toHaveAttribute('href', '/u/some-user');
    expect(link.closest('li')).toBe(link.closest('ul').firstElementChild);
  });

  it('has no "View profile" for a signed-out visitor', () => {
    render(<TopbarMobileMenu {...signedOutProps} />);

    expect(screen.queryByRole('link', { name: 'HeroDrop.topbar.viewProfile' })).toBe(null);
  });
});
