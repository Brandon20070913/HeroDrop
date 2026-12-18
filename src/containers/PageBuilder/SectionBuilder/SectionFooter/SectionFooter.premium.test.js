import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import SectionFooter from './SectionFooter';

// The footer with Premium switched on, whichever way the real switch stands.
// SectionFooter.test.js has the footer with Premium off.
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

const { screen, within } = testingLibrary;

// In tests every text is shown as its own key
describe('SectionFooter with Premium switched on', () => {
  it('has a link to the Premium page at the end of the About group', () => {
    render(
      <SectionFooter
        sectionId="footer"
        sectionType="footer"
        numberOfColumns={3}
        socialMediaLinks={[]}
        blocks={[]}
        newsletterUrl=""
        socialUrls={{}}
      />
    );

    const nav = screen.getByRole('navigation', { name: 'HeroDrop.footer.linksLabel' });
    const about = within(nav)
      .getByRole('button', { name: 'HeroDrop.footer.group.about' })
      .closest('h3').parentElement;
    const links = within(about)
      .getAllByRole('link')
      .map(link => [link.textContent, link.getAttribute('href')]);

    expect(links[links.length - 1]).toEqual(['HeroDrop.footer.link.premium', '/premium']);
  });
});
