/**
 * Trust rebuild (6-1): the badge guide page, and badge names that follow the name set the
 * config picks on every page at once.
 */
import React, { act } from 'react';
import '@testing-library/jest-dom';

import { createUser } from '../../util/testData';
import {
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
  withTrustSwitches,
} from '../../util/testHelpers';
import en from '../../translations/en.json';
import configCapeSwapTrust from '../../config/configCapeSwapTrust';
import { ItemSellerCard } from '../ListingPage/ItemParts';
import ProfileHeader from '../ProfilePage/ProfileHeader';

import BadgeGuidePage from './BadgeGuidePage';

const { screen, within } = testingLibrary;

const config = getHostedConfiguration();

const renderGuide = async (messages = en, initialState) => {
  await act(async () => {
    render(<BadgeGuidePage />, { config, messages, initialState });
  });
};
const OFFERS_ON = { capeswapBuying: { switches: { offers: true } } };

const ON = {
  badgeGuide: true,
  sellerBadges: true,
  buyerBadges: true,
  ranks: true,
  sellerProfileLayout: true,
  sellerCard: true,
};

describe('Badge guide page', () => {
  withTrustSwitches(ON);

  it('lists the six seller badges and "New seller", each with its name, meaning and rule', async () => {
    await renderGuide();
    const section = screen.getByRole('region', { name: 'Seller badges' });
    const items = within(section).getAllByRole('listitem');
    expect(items).toHaveLength(7);
    expect(items[0]).toHaveTextContent('Truth Teller');
    expect(items[0]).toHaveTextContent('Accurate descriptions');
    expect(items[0]).toHaveTextContent('No "not as described" claims in the last 20 paid orders.');
    // Fix round 2, fix 4: On Patrol counts completed sales, not paid orders
    expect(items[3]).toHaveTextContent('5 or more completed sales in the last 30 days.');
    expect(items[6]).toHaveTextContent('Until the first 5 sales. A label, not a trust badge.');
  });

  it('lists the five buyer badges apart from the seller badges, never naming an amount saved', async () => {
    await renderGuide();
    const section = screen.getByRole('region', { name: 'Buyer badges' });
    const items = within(section).getAllByRole('listitem');
    expect(
      items.map(
        i => within(i).getByText(/Good|Lightning|Completionist|Billionaire|Eye/).textContent
      )
    ).toEqual([
      'Good Citizen',
      'Lightning Hands',
      'Completionist',
      'Billionaire by Day',
      'Eyewitness',
    ]);
    expect(items[0]).toHaveTextContent('Clean record');
    // Pre-launch fix 1: a checkout that was started and never paid does not count against a
    // buyer, so the rule no longer names "unpaid orders"
    expect(items[0]).toHaveTextContent(
      '10 or more orders, with no denied claims in the last 12 months.'
    );
    expect(section).not.toHaveTextContent(/unpaid orders/i);
    expect(section).not.toHaveTextContent(/failed deal/i);
    expect(items[1]).toHaveTextContent('within 7 days of the seller shipping it');
    expect(items[3]).toHaveTextContent(
      '$2,000 or more spent in the last 90 days. The amount is never shown.'
    );
  });

  it('names an accepted offer left unpaid in the clean record rule while offers are on', async () => {
    await renderGuide(en, OFFERS_ON);
    const badges = screen.getByRole('region', { name: 'Buyer badges' });
    expect(within(badges).getAllByRole('listitem')[0]).toHaveTextContent(
      '10 or more orders, with no accepted offers left unpaid and no denied claims in the last 12 months.'
    );
    const ranks = screen.getByRole('region', { name: 'Ranks' });
    expect(ranks).toHaveTextContent(
      'A clean record means no accepted offers left unpaid and no denied claims. A checkout you started and did not finish never counts against you.'
    );
  });

  it('shows the three ranks with their rules and perks', async () => {
    await renderGuide();
    const section = screen.getByRole('region', { name: 'Ranks' });
    expect(within(section).getByRole('heading', { name: 'Rookie' })).toBeInTheDocument();
    expect(section).toHaveTextContent('Sellers: 10 or more sales, 95% or more positive');
    expect(section).toHaveTextContent(
      'Sellers: 100 or more sales, 98% or more positive, no confirmed fakes'
    );
    expect(section).toHaveTextContent('Buyers: 50 or more orders, clean record');
    expect(section).toHaveTextContent(
      'A clean record means no denied claims. A checkout you started and did not finish never counts against you.'
    );
    expect(section).not.toHaveTextContent(/unpaid orders/i);
    expect(section).not.toHaveTextContent(/failed deal/i);
    expect(section).toHaveTextContent(
      'Legend frame · Priority support · Your name in the Hall of Fame'
    );
    expect(within(section).getByRole('link', { name: 'See the Hall of Fame' })).toHaveAttribute(
      'href',
      '/hall-of-fame'
    );
  });

  describe('with the leaderboards off', () => {
    withTrustSwitches({ ...ON, leaderboards: false });

    it("doesn't link to this month's leaderboards (6-4)", async () => {
      await renderGuide();
      expect(screen.queryByRole('link', { name: "See this month's leaderboards" })).toBeNull();
    });
  });

  describe('with the leaderboards on', () => {
    withTrustSwitches({ ...ON, leaderboards: true });

    it("links to this month's leaderboards on the Hall of Fame page (6-4)", async () => {
      await renderGuide();
      const section = screen.getByRole('region', { name: 'Ranks' });
      expect(
        within(section).getByRole('link', { name: "See this month's leaderboards" })
      ).toHaveAttribute('href', '/hall-of-fame#leaderboards');
    });
  });

  it('every number in a rule comes from the trust config', async () => {
    const saved = configCapeSwapTrust.buyerBadges.completionistOrders;
    const savedHero = configCapeSwapTrust.ranks.hero.sellerSales;
    configCapeSwapTrust.buyerBadges.completionistOrders = 7;
    configCapeSwapTrust.ranks.hero.sellerSales = 12;
    try {
      await renderGuide();
      expect(screen.getByText('7 or more orders in the last 30 days.')).toBeInTheDocument();
      expect(
        screen.getByText('Sellers: 12 or more sales, 95% or more positive')
      ).toBeInTheDocument();
      expect(screen.getByText('Sellers: under 12 sales')).toBeInTheDocument();
    } finally {
      configCapeSwapTrust.buyerBadges.completionistOrders = saved;
      configCapeSwapTrust.ranks.hero.sellerSales = savedHero;
    }
  });
});

describe('Badge guide page switched off', () => {
  withTrustSwitches({ ...ON, badgeGuide: false });

  it('is not found', async () => {
    await renderGuide();
    expect(screen.queryByRole('heading', { name: 'How badges and ranks are earned' })).toBeNull();
  });
});

describe('Badge names follow the name set in the config, on every page together', () => {
  withTrustSwitches(ON);

  // A second name set, as one would be added with a studio's written permission
  const messages = {
    ...en,
    ...Object.keys(en)
      .filter(id => /^HeroDrop\.(seller|buyer)Badges\.names\.original\./.test(id))
      .reduce(
        (acc, id) => ({
          ...acc,
          [id.replace('.names.original.', '.names.second.')]: `Second ${en[id]}`,
        }),
        {}
      ),
  };

  const member = createUser('member-1', {
    createdAt: new Date(Date.UTC(2025, 0, 1)),
    profile: {
      displayName: 'vaultkid',
      abbreviatedName: 'VK',
      metadata: {
        sellerTrust: {
          sales: 30,
          positivePercent: 98,
          positiveOf: 20,
          reviewCount: 25,
          shipDays: 1,
          claims90: 0,
          newSeller: false,
          badges: { 'truth-teller': { earned: true } },
        },
        buyerBadges: { 'good-citizen': true },
      },
    },
  });

  let before;
  beforeAll(() => {
    before = configCapeSwapTrust.badgeNameSet;
    configCapeSwapTrust.badgeNameSet = 'second';
  });
  afterAll(() => {
    configCapeSwapTrust.badgeNameSet = before;
  });

  it('the seller card on the listing page', () => {
    render(<ItemSellerCard author={member} />, { messages });
    expect(screen.getByText('Second Truth Teller')).toBeInTheDocument();
  });

  it('the profile', () => {
    render(
      <ProfileHeader
        user={member}
        view={{ showEditShop: false, showShareCollection: false }}
        reviews={[]}
        forSaleCount={0}
        collectionCount={0}
        rootUrl="http://localhost:3000"
        marketplaceName="CapeSwap"
      />,
      { messages }
    );
    expect(screen.getByText('Second Truth Teller')).toBeInTheDocument();
    expect(screen.getByText('Second Good Citizen')).toBeInTheDocument();
  });

  it('the badge guide', async () => {
    await renderGuide(messages);
    expect(screen.getByText('Second Truth Teller')).toBeInTheDocument();
    expect(screen.getByText('Second Good Citizen')).toBeInTheDocument();
    expect(screen.queryByText('Truth Teller')).toBeNull();
  });
});
