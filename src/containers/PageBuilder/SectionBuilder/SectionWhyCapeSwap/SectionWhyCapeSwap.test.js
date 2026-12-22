import React from 'react';
import '@testing-library/jest-dom';

import messages from '../../../../translations/en.json';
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

  // Rival Radar, finding 11: the card leads with what a buyer gets, not with what is denied
  it('says in the Guarantee card what a buyer gets, with links to the claim and seller rules', () => {
    render(<SectionWhyCapeSwap />, {
      messages,
      initialState: {
        capeswapSealed: { sealed: { on: true, fromVersion: 5, alias: 'claims-1' } },
        capeswapLaunchBasics: { switches: { usOnly: true, sellerProtection: true } },
      },
    });
    const card = screen.getByRole('heading', { name: 'CapeSwap Guarantee' }).closest('li');
    expect(card).toHaveTextContent(
      'Get what you ordered or your money back. Sellers are protected too. We check every claim before a refund.'
    );
    expect(card).not.toHaveTextContent('denied');
    const links = within(card).getAllByRole('link');
    expect(links.map(link => [link.textContent, link.getAttribute('href')])).toEqual([
      ['What a claim needs', '/p/returns-and-refunds'],
      ['Seller Protection', '/seller-protection'],
    ]);
  });

  it('leaves the Seller Protection link out while that page is off', () => {
    render(<SectionWhyCapeSwap />, {
      messages,
      initialState: { capeswapLaunchBasics: { switches: { sellerProtection: false } } },
    });
    expect(screen.queryByRole('link', { name: 'Seller Protection' })).toBeNull();
    expect(screen.getByRole('link', { name: 'What a claim needs' })).toBeInTheDocument();
  });

  it('says "US shipping only" in the Tracked shipping card only while US-only shipping is on', () => {
    const shippingCard = () =>
      screen.getByRole('heading', { name: 'Tracked shipping' }).closest('li');
    const { unmount } = render(<SectionWhyCapeSwap />, {
      messages,
      initialState: { capeswapLaunchBasics: { switches: { usOnly: true } } },
    });
    expect(shippingCard()).toHaveTextContent(
      'Sellers ship within 3 business days, always with tracking. US shipping only.'
    );
    unmount();
    render(<SectionWhyCapeSwap />, {
      messages,
      initialState: { capeswapLaunchBasics: { switches: { usOnly: false } } },
    });
    expect(shippingCard()).not.toHaveTextContent('US shipping only');
  });

  it('the icons are pictures only', () => {
    const { container } = render(<SectionWhyCapeSwap />);
    const icons = container.querySelectorAll('svg');
    expect(icons).toHaveLength(4);
    icons.forEach(icon => expect(icon).toHaveAttribute('aria-hidden', 'true'));
  });
});
