import React from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser, fakeIntl } from '../../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { useAiFeatures } from '../../../../util/capeswapAi';

import TopbarMobileMenu from './TopbarMobileMenu';

// The phone menu's "Set up your shop" link, the way back to Shop set up after its banner is
// gone. It shows only while the switch is on.
jest.mock('../../../../util/capeswapAi', () => ({
  ...jest.requireActual('../../../../util/capeswapAi'),
  useAiFeatures: jest.fn(),
}));

const { screen } = testingLibrary;

const props = {
  customLinks: [],
  marketplaceName: 'CapeSwap',
  inboxTab: 'orders',
  intl: fakeIntl,
  onLogout: () => {},
  isAuthenticated: true,
};

// In tests every text is shown as its own key
describe('TopbarMobileMenu: Set up your shop', () => {
  it('links a seller to the shop set up page while the switch is on', () => {
    useAiFeatures.mockReturnValue({ shopSetup: true });
    render(
      <TopbarMobileMenu
        {...props}
        showCreateListingsLink
        currentUser={createCurrentUser('some-user')}
      />
    );

    expect(screen.getByRole('link', { name: 'HeroDrop.shopSetup.menuLink' })).toHaveAttribute(
      'href',
      '/shop-setup'
    );
  });

  it('leaves the link out while the switch is off', () => {
    useAiFeatures.mockReturnValue({ shopSetup: false });
    render(
      <TopbarMobileMenu
        {...props}
        showCreateListingsLink
        currentUser={createCurrentUser('some-user')}
      />
    );

    expect(screen.queryByRole('link', { name: 'HeroDrop.shopSetup.menuLink' })).toBe(null);
  });

  it('leaves the link out for someone who cannot list items', () => {
    useAiFeatures.mockReturnValue({ shopSetup: true });
    render(
      <TopbarMobileMenu
        {...props}
        showCreateListingsLink={false}
        currentUser={createCurrentUser('some-user')}
      />
    );

    expect(screen.queryByRole('link', { name: 'HeroDrop.shopSetup.menuLink' })).toBe(null);
  });
});
