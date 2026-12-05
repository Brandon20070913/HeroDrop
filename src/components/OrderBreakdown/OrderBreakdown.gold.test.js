import React from 'react';
import '@testing-library/jest-dom';
import Decimal from 'decimal.js';

import { types as sdkTypes } from '../../util/sdkLoader';
import { fakeIntl } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { getProcess, TX_TRANSITION_ACTOR_CUSTOMER } from '../../transactions/transaction';
import configHeroDropGold from '../../config/configHeroDropGold';

import { OrderBreakdownComponent } from './OrderBreakdown';

// The price list with Gold switched on, whichever way the real switch stands.
jest.mock('../../config/configHeroDropGold', () => ({
  goldOn: true,
  goldBuyerFeePercent: 2,
  regularBuyerFeePercent: 5,
  minimumBuyerFeeInCents: 200,
  memberMetadataKey: 'gold',
}));
// The policy links are not what this file is about
jest.mock('../../config/configHeroDropPolicy', () => ({
  __esModule: true,
  default: { linksOn: false, pages: {} },
}));

const { UUID, Money } = sdkTypes;
const { screen } = testingLibrary;

const GOLD_LINE = 'HeroDrop.gold.feeLine';
const NORMAL_LINE = 'OrderBreakdown.commission';

const itemLine = priceInCents => ({
  code: 'line-item/item',
  includeFor: ['customer', 'provider'],
  quantity: new Decimal(1),
  lineTotal: new Money(priceInCents, 'USD'),
  unitPrice: new Money(priceInCents, 'USD'),
  reversal: false,
});
const sellerFeeLine = priceInCents => ({
  code: 'line-item/provider-commission',
  includeFor: ['provider'],
  percentage: new Decimal(-5),
  lineTotal: new Money(-priceInCents * 0.05, 'USD'),
  unitPrice: new Money(priceInCents, 'USD'),
  reversal: false,
});
// A buyer fee worked out as a percent of the item, as the server writes it
const percentFeeLine = (priceInCents, percent) => ({
  code: 'line-item/customer-commission',
  includeFor: ['customer'],
  percentage: new Decimal(percent),
  lineTotal: new Money((priceInCents * percent) / 100, 'USD'),
  unitPrice: new Money(priceInCents, 'USD'),
  reversal: false,
});
// The smallest fee: a fixed amount, with no percent on the line
const minimumFeeLine = {
  code: 'line-item/customer-commission',
  includeFor: ['customer'],
  quantity: new Decimal(1),
  lineTotal: new Money(200, 'USD'),
  unitPrice: new Money(200, 'USD'),
  reversal: false,
};

const transaction = (lineItems, payin, payout) => {
  const transitions = getProcess('default-purchase')?.transitions;
  const created = new Date(Date.UTC(2017, 1, 1));
  return {
    id: new UUID('example-transaction'),
    type: 'transaction',
    attributes: {
      processName: 'default-purchase',
      processVersion: 1,
      createdAt: created,
      lastTransitionedAt: created,
      lastTransition: transitions.REQUEST_PAYMENT,
      transitions: [
        {
          createdAt: created,
          by: TX_TRANSITION_ACTOR_CUSTOMER,
          transition: transitions.REQUEST_PAYMENT,
        },
      ],
      payinTotal: new Money(payin, 'USD'),
      payoutTotal: new Money(payout, 'USD'),
      lineItems,
    },
  };
};

const renderBreakdown = (userRole, lineItems, payin = 510000, payout = 475000) =>
  render(
    <OrderBreakdownComponent
      userRole={userRole}
      currency="USD"
      marketplaceName="HeroDrop"
      transaction={transaction(lineItems, payin, payout)}
      intl={fakeIntl}
      timeZone="Etc/UTC"
    />
  );

// In tests every text is shown as its own key
describe('OrderBreakdown and HeroDrop Gold', () => {
  afterEach(() => {
    configHeroDropGold.goldOn = true;
  });

  it('names the fee line "Gold" on an order worked out at the Gold percent', () => {
    renderBreakdown('customer', [
      itemLine(500000),
      percentFeeLine(500000, 2),
      sellerFeeLine(500000),
    ]);
    expect(screen.getByText(GOLD_LINE)).toBeInTheDocument();
    expect(screen.queryByText(NORMAL_LINE)).toBeNull();
    // The amount is the order's own: $100
    expect(screen.getByText('100')).toBeInTheDocument();
  });

  it('keeps the normal name on an order at the normal percent', () => {
    renderBreakdown('customer', [
      itemLine(500000),
      percentFeeLine(500000, 5),
      sellerFeeLine(500000),
    ]);
    expect(screen.getByText(NORMAL_LINE)).toBeInTheDocument();
    expect(screen.queryByText(GOLD_LINE)).toBeNull();
    expect(screen.getByText('250')).toBeInTheDocument();
  });

  it('keeps the normal name on an order at the smallest fee, which is not a percent', () => {
    renderBreakdown('customer', [itemLine(6000), minimumFeeLine, sellerFeeLine(6000)], 6200, 5700);
    expect(screen.getByText(NORMAL_LINE)).toBeInTheDocument();
    expect(screen.queryByText(GOLD_LINE)).toBeNull();
  });

  it('shows the seller no buyer fee line at all, Gold or not', () => {
    renderBreakdown('provider', [
      itemLine(500000),
      percentFeeLine(500000, 2),
      sellerFeeLine(500000),
    ]);
    expect(screen.queryByText(GOLD_LINE)).toBeNull();
  });

  it('keeps the normal name on every order while Gold is switched off', () => {
    configHeroDropGold.goldOn = false;
    renderBreakdown('customer', [
      itemLine(500000),
      percentFeeLine(500000, 2),
      sellerFeeLine(500000),
    ]);
    expect(screen.getByText(NORMAL_LINE)).toBeInTheDocument();
    expect(screen.queryByText(GOLD_LINE)).toBeNull();
  });
});
