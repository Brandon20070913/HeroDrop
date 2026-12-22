import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import { LandingPageComponent } from './LandingPage';

// The home page with Premium switched on, whichever way the real switch stands.
// LandingPage.test.js has the home page with Premium off.
jest.mock('../../config/configHeroDropPremium', () => ({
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
    memberMetadataKey: 'premium',
  },
}));

// The grand opening offer is over in these tests, so the page is only what Console has plus
// the places HeroDrop adds by itself.
jest.mock('../../config/heroDropPromo', () => ({
  on: false,
  code: 'GRANDOPENING',
  percentOff: 10,
  maxDiscountInCents: 2500,
  endDate: '2999-12-31',
  timeZone: 'America/Los_Angeles',
}));

// The CapeSwap home sections are off here: these tests are about the Premium panel
jest.mock('../../config/configHomeSections', () => ({
  __esModule: true,
  default: {
    sections: {
      freshDrops: false,
      pickedForYou: false,
      collectForLess: false,
      whyCapeSwap: false,
      buildYourCollection: false,
      freshOnShelves: false,
      foundingSellers: false,
      crew: false,
    },
  },
}));

const { screen, within, waitFor } = testingLibrary;

const columns = (sectionId, title) => ({
  sectionType: 'columns',
  sectionId,
  numColumns: 1,
  title: { fieldType: 'heading2', content: title },
  blocks: [],
});

describe('LandingPage with Premium switched on', () => {
  it('draws the Premium panel on the home page, with nothing set up in Console for it', async () => {
    const data = { sections: [columns('shop', 'Shop by category'), columns('why', 'Why us')] };

    const { container } = render(
      <LandingPageComponent
        pageAssetsData={{ landingPage: { data } }}
        inProgress={false}
        error={null}
      />
    );

    // The panel draws its button only once the page runs in the browser (see SectionPremium.js),
    // a moment after the rest of the page. So wait for the button too, not only for the page:
    // on a busy computer that moment came after the page was found, and the test failed.
    await waitFor(() => {
      expect(screen.getByText('Why us')).toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: 'HeroDrop.premium.panel.joinSignedOut' })
      ).toBeInTheDocument();
    });

    const panel = screen.getByRole('region', { name: 'HeroDrop.premium.panel.title' });
    expect(panel).toHaveAttribute('id', 'premium');

    // In tests every text is shown as its own key. A visitor who is signed out gets the
    // "Create account to join" button.
    expect(within(panel).getByText('HeroDrop.premium.panel.priceLine')).toBeInTheDocument();
    expect(
      within(panel).getByRole('link', { name: 'HeroDrop.premium.panel.joinSignedOut' })
    ).toHaveAttribute('href', '/signup');
    // The badge and the picks shelf (user friction Q8: no members' email until it is sent)
    expect(panel.querySelectorAll('.perk')).toHaveLength(2);
    // Beside it, the Gold card
    expect(within(panel).getByTestId('gold-home-card')).toBeInTheDocument();

    // This page has no shelf, so the panel goes first, right under the slider
    const sectionIds = [...container.querySelectorAll('section[id]')].map(s => s.id);
    expect(sectionIds).toEqual(['news', 'premium', 'shop', 'why']);
  });

  it('uses a section with the ID "premium" from Console, writes its own words, and keeps it at the top of the CapeSwap sections', async () => {
    const data = {
      sections: [
        columns('shop', 'Shop by category'),
        columns('premium', 'A Console title that is not shown'),
      ],
    };

    const { container } = render(
      <LandingPageComponent
        pageAssetsData={{ landingPage: { data } }}
        inProgress={false}
        error={null}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Shop by category')).toBeInTheDocument();
    });

    expect(
      screen.getByRole('region', { name: 'HeroDrop.premium.panel.title' })
    ).toBeInTheDocument();
    expect(screen.queryByText('A Console title that is not shown')).not.toBeInTheDocument();
    const sectionIds = [...container.querySelectorAll('section[id]')].map(s => s.id);
    // The panel always sits right under Fresh Drops (here switched off), above the other
    // Console sections
    expect(sectionIds).toEqual(['news', 'premium', 'shop']);
  });
});
