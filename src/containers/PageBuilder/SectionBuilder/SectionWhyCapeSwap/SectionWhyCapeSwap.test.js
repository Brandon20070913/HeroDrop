import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import SectionWhyCapeSwap from './SectionWhyCapeSwap';

const { screen, within } = testingLibrary;

describe('SectionWhyCapeSwap', () => {
  it('shows four perks and the button to the perks page', () => {
    render(<SectionWhyCapeSwap sectionId="why-capeswap" />);

    const section = screen.getByRole('region', {
      name: 'HeroDrop.homeSections.whyCapeSwap.title',
    });
    expect(within(section).getByText('HeroDrop.homeSections.whyCapeSwap.subtitle')).toBeVisible();

    const perkTitles = within(section)
      .getAllByRole('heading', { level: 3 })
      .map(h => h.textContent);
    // Rewards is switched off in configHeroDropPremium.js, so "Free to list" takes its place
    expect(perkTitles).toEqual([
      'HeroDrop.perks.guarantee.title',
      'HeroDrop.perks.freeToList.title',
      // Trust rebuild 3-1: the seller badges in place of the Trusted Seller badge
      'HeroDrop.perks.sellerBadges.title',
      'HeroDrop.perks.shipping.title',
    ]);

    expect(
      within(section).getByRole('link', { name: 'HeroDrop.homeSections.whyCapeSwap.buttonLabel' })
    ).toHaveAttribute('href', '/why-capeswap');
  });

  it('the icons are pictures only', () => {
    const { container } = render(<SectionWhyCapeSwap />);
    const icons = container.querySelectorAll('svg');
    expect(icons).toHaveLength(4);
    icons.forEach(icon => expect(icon).toHaveAttribute('aria-hidden', 'true'));
  });
});
