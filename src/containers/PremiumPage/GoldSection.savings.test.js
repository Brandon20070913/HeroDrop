import React from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import {
  getGoldBreakEvenInCents,
  goldSavingsFromOrders,
  loadGoldOrders,
} from '../../util/heroDropGold';
import GoldSection from './GoldSection';

jest.mock('../../util/heroDropGold', () => ({
  ...jest.requireActual('../../util/heroDropGold'),
  loadGoldOrders: jest.fn(),
}));

const { screen, act } = testingLibrary;

const gold = {
  goldOn: true,
  goldDiscountPercent: 3,
  joinUrl: '',
  manageUrl: '',
  yearlyPriceUsd: 300,
  itemNoteFromPriceUsd: 1000,
  examplePriceUsd: 5000,
  memberMetadataKey: 'gold',
  lockEmailAtStripe: true,
};

const NOW = new Date('2026-12-08T12:00:00Z');
const daysAgo = n => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000);
const usd = amount => ({ amount, currency: 'USD' });
const order = (createdAt, lastTransition, itemCents, shippingCents = 800) => ({
  attributes: {
    createdAt,
    lastTransition,
    lineItems: [
      { code: 'line-item/item', includeFor: ['customer', 'provider'], lineTotal: usd(itemCents) },
      {
        code: 'line-item/shipping-fee',
        includeFor: ['customer', 'provider'],
        lineTotal: usd(shippingCents),
      },
    ],
  },
});

describe('Gold math (fix #27)', () => {
  it('pays for itself above $10,000 a year: $300 at 3% off', () => {
    expect(getGoldBreakEvenInCents(gold)).toBe(1000000);
    expect(getGoldBreakEvenInCents({ ...gold, goldOn: false })).toBe(null);
  });

  it('adds up the Gold saving of the paid orders of the last 12 months', () => {
    const orders = [
      order(daysAgo(10), 'transition/mark-received', 50000), // $15 saved
      order(daysAgo(200), 'transition/review-1-by-customer', 20000), // $6 saved
      order(daysAgo(30), 'transition/cancel', 90000), // cancelled: no
      order(daysAgo(20), 'transition/dispute', 90000), // disputed: no
      order(daysAgo(400), 'transition/auto-complete', 90000), // too old: no
    ];
    expect(goldSavingsFromOrders(orders, { now: NOW, settings: gold })).toEqual({
      orderCount: 2,
      savingInCents: 2100,
    });
    expect(goldSavingsFromOrders([], { now: NOW, settings: gold })).toEqual({
      orderCount: 0,
      savingInCents: 0,
    });
  });
});

const messages = {
  'HeroDrop.gold.page.breakEven':
    'Gold pays for itself when you spend more than {amount} a year on CapeSwap.',
  'HeroDrop.gold.page.pastSaving':
    'Based on your last 12 months, Gold would have saved you {amount}.',
};

const userWith = metadata =>
  createCurrentUser('buyer-1', { profile: { firstName: 'Fan', lastName: 'E', metadata } });

const renderCard = async (currentUser, isAuthenticated = true) => {
  let result;
  await act(async () => {
    result = render(
      <GoldSection
        goldConfig={gold}
        isAuthenticated={isAuthenticated}
        currentUser={currentUser}
        mounted
        pagePath="/premium"
        showJoin
        rewardsOn={false}
      />,
      { messages }
    );
  });
  return result;
};

describe('GoldSection savings lines (fix #27)', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
    loadGoldOrders.mockReset();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows the break-even line and, for a buyer with orders, what Gold would have saved', async () => {
    loadGoldOrders.mockReturnValue(() =>
      Promise.resolve([order(daysAgo(10), 'transition/mark-received', 50000)])
    );
    await renderCard(userWith({}));
    expect(
      screen.getByText('Gold pays for itself when you spend more than $10,000 a year on CapeSwap.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Based on your last 12 months, Gold would have saved you $15.')
    ).toBeInTheDocument();
  });

  it('has no savings line without orders, for a Gold member, or for a visitor', async () => {
    loadGoldOrders.mockReturnValue(() => Promise.resolve([]));
    const { unmount } = await renderCard(userWith({}));
    expect(screen.queryByText(/Based on your last 12 months/)).not.toBeInTheDocument();
    unmount();

    // A Gold member: their orders are never read, and no line shows
    loadGoldOrders.mockClear();
    loadGoldOrders.mockReturnValue(() =>
      Promise.resolve([order(daysAgo(10), 'transition/mark-received', 50000)])
    );
    const member = await renderCard(userWith({ gold: true }));
    expect(loadGoldOrders).not.toHaveBeenCalled();
    expect(screen.queryByText(/Based on your last 12 months/)).not.toBeInTheDocument();
    member.unmount();

    loadGoldOrders.mockClear();
    await renderCard(null, false);
    expect(loadGoldOrders).not.toHaveBeenCalled();
    expect(screen.getAllByText(/pays for itself/).length).toBeGreaterThan(0);
  });
});
