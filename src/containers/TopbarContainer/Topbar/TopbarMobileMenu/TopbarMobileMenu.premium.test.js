import React from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser, fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import TopbarMobileMenu from './TopbarMobileMenu';

// The phone menu with Premium switched on, whichever way the real switch stands.
// TopbarMobileMenu.test.js has the menu with Premium off.
jest.mock('../../../../config/configHeroDropPremium', () => ({
  __esModule: true,
  default: {
    premiumOn: true,
    monthlyJoinUrl: '',
    yearlyJoinUrl: '',
    manageUrl: '',
    monthlyPriceUsd: 10,
    yearlyPriceUsd: 100,
    showJoinButtons: true,
    rewardsOn: false,
    rewardsRatePercent: { premium: 5, free: 0 },
    rewardsMonthlyCapUsd: 25,
    pagePath: '/premium',
    welcomePath: '/premium/welcome',
    memberMetadataKey: 'premium',
  },
}));

const { screen } = testingLibrary;

const props = {
  customLinks: [],
  showCreateListingsLink: true,
  marketplaceName: 'HeroDrop',
  inboxTab: 'orders',
  intl: fakeIntl,
  onLogout: () => {},
};

// In tests every text is shown as its own key
describe('TopbarMobileMenu with Premium switched on', () => {
  it('links a signed-out visitor to the Premium page', () => {
    render(<TopbarMobileMenu {...props} isAuthenticated={false} currentUser={null} />);

    expect(screen.getByRole('link', { name: 'HeroDrop.premium.link' })).toHaveAttribute(
      'href',
      '/premium'
    );
  });

  it('links a signed-in user to the Premium page, and marks it when they are on it', () => {
    const currentUser = createCurrentUser('some-user');
    render(
      <TopbarMobileMenu
        {...props}
        isAuthenticated
        currentUser={currentUser}
        currentPage="PremiumPage"
      />
    );

    const link = screen.getByRole('link', { name: 'HeroDrop.premium.link' });
    expect(link).toHaveAttribute('href', '/premium');
    expect(link.closest('li').className).toMatch(/currentPage/);
  });
});
