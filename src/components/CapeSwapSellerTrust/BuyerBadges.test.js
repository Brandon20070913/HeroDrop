/**
 * Trust rebuild (6-2): a buyer's badges, read only from what the server job saved in their
 * metadata ("buyerBadges": true or false per badge).
 */
import React from 'react';
import '@testing-library/jest-dom';

import { createUser } from '../../util/testData';
import {
  renderWithProviders as render,
  testingLibrary,
  withTrustSwitches,
} from '../../util/testHelpers';
import en from '../../translations/en.json';
import configCapeSwapTrust from '../../config/configCapeSwapTrust';
import { heldBuyerBadgesOf } from '../../util/capeswapBuyerTrust';

import { BuyerBadgeCard, BuyerBadgeRow } from './BuyerBadges';

const { screen, within } = testingLibrary;

const buyerWith = buyerBadges =>
  createUser('buyer-1', {
    profile: { displayName: 'mintoncard', metadata: buyerBadges ? { buyerBadges } : {} },
  });

// Sharetribe sends keys sorted: the page uses the config's order
const SAVED = {
  'billionaire-by-day': true,
  completionist: false,
  eyewitness: true,
  'good-citizen': true,
  'lightning-hands': false,
};

describe('Buyer badges', () => {
  withTrustSwitches({ buyerBadges: true });

  it('reads only the badges saved as held, in the config order', () => {
    expect(heldBuyerBadgesOf(buyerWith(SAVED))).toEqual([
      'good-citizen',
      'billionaire-by-day',
      'eyewitness',
    ]);
    // Anything but true is not held
    expect(heldBuyerBadgesOf(buyerWith({ 'good-citizen': 'yes', eyewitness: 1 }))).toEqual([]);
    expect(heldBuyerBadgesOf(buyerWith(null))).toEqual([]);
  });

  it('shows each held badge with its name and plain meaning, and never an amount', () => {
    render(<BuyerBadgeRow user={buyerWith(SAVED)} withTitle />, { messages: en });
    const list = screen.getByRole('list', { name: 'Buyer badges' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Good Citizen');
    expect(items[0]).toHaveTextContent('Clean record');
    expect(items[1]).toHaveTextContent('Billionaire by Day');
    expect(items[1]).toHaveTextContent('Big spender');
    expect(items[2]).toHaveTextContent('Eyewitness');
    expect(list.textContent).not.toMatch(/\$|\d/);
    expect(screen.queryByText('Lightning Hands')).toBeNull();
  });

  it('shows nothing for a buyer who holds none', () => {
    const { container } = render(
      <BuyerBadgeRow user={buyerWith({ 'good-citizen': false })} withTitle />,
      { messages: en }
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('names come from the name set the config picks', () => {
    const before = configCapeSwapTrust.badgeNameSet;
    configCapeSwapTrust.badgeNameSet = 'original';
    try {
      render(<BuyerBadgeRow user={buyerWith({ eyewitness: true })} />, { messages: en });
      expect(screen.getByText('Eyewitness')).toBeInTheDocument();
    } finally {
      configCapeSwapTrust.badgeNameSet = before;
    }
  });

  it('the order card: "This buyer\'s badges" with the badges', () => {
    render(<BuyerBadgeCard user={buyerWith(SAVED)} />, { messages: en });
    expect(screen.getByRole('heading', { name: "This buyer's badges" })).toBeInTheDocument();
    expect(screen.getByText('Good Citizen')).toBeInTheDocument();
  });

  it('a short row keeps the meaning for screen readers and the tooltip', () => {
    render(<BuyerBadgeRow user={buyerWith({ 'good-citizen': true })} compact />, {
      messages: en,
    });
    const item = screen.getByRole('listitem');
    expect(item).toHaveAttribute('title', 'Clean record');
    expect(item).toHaveTextContent('Clean record');
  });
});

describe('Buyer badges with the switch off', () => {
  withTrustSwitches({ buyerBadges: false });

  it('shows nothing, even with badges saved', () => {
    const { container } = render(
      <>
        <BuyerBadgeRow user={buyerWith(SAVED)} withTitle />
        <BuyerBadgeCard user={buyerWith(SAVED)} />
      </>,
      { messages: en }
    );
    expect(container).toBeEmptyDOMElement();
  });
});
