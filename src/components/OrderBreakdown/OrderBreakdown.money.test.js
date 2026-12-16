import React from 'react';
import '@testing-library/jest-dom';
import Decimal from 'decimal.js';

import { types as sdkTypes } from '../../util/sdkLoader';
import { fakeIntl } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { getProcess, TX_TRANSITION_ACTOR_CUSTOMER } from '../../transactions/transaction';

import { OrderBreakdownComponent } from './OrderBreakdown';

// The money settings these tests use, whatever the real file says
jest.mock('../../config/configMoney', () => ({
  sellerFeePercent: 10,
  minimumSellerFeeInCents: 0,
  buyerFeePercent: 0,
  goldDiscountPercent: 3,
  goldYearlyPriceUsd: 300,
  premiumRewardsPercent: 2,
  freeAccountRewardsPercent: 0,
  grandOpeningPercentOff: 10,
  grandOpeningMaxDiscountInCents: 4000,
  grandOpeningEndDate: '2027-07-31',
}));

const { UUID, Money } = sdkTypes;
const { screen } = testingLibrary;

const line = (code, amount, includeFor, extra = {}) => ({
  code,
  includeFor,
  quantity: new Decimal(1),
  unitPrice: new Money(amount, 'USD'),
  lineTotal: new Money(amount, 'USD'),
  reversal: false,
  ...extra,
});
const itemLine = cents => line('line-item/item', cents, ['customer', 'provider']);
const shippingLine = cents => line('line-item/shipping-fee', cents, ['customer', 'provider']);
const sellerFeeLine = cents => ({
  ...line('line-item/provider-commission', -Math.round(cents * 0.1), ['provider']),
  quantity: undefined,
  unitPrice: new Money(cents, 'USD'),
  percentage: new Decimal(-10),
});
const goldLine = cents => ({
  ...line('line-item/gold-member-savings', -cents, ['customer']),
  quantity: new Decimal(-1),
  unitPrice: new Money(cents, 'USD'),
});
const openingLine = cents => ({
  ...line('line-item/grand-opening-discount', -cents, ['customer']),
  quantity: new Decimal(-1),
  unitPrice: new Money(cents, 'USD'),
});
// An order placed before money v2 still has a buyer fee
const oldBuyerFeeLine = cents => line('line-item/customer-commission', cents, ['customer']);

const transaction = (lineItems, payin, payout) => {
  const transitions = getProcess('default-purchase')?.transitions;
  const created = new Date(Date.UTC(2026, 11, 1));
  return {
    id: new UUID('money-transaction'),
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

const renderBreakdown = (userRole, lineItems, payin, payout, extra = {}) =>
  render(
    <OrderBreakdownComponent
      userRole={userRole}
      currency="USD"
      marketplaceName="CapeSwap"
      transaction={transaction(lineItems, payin, payout)}
      intl={fakeIntl}
      timeZone="Etc/UTC"
      {...extra}
    />
  );

// The labels and amounts of the breakdown, top to bottom. In tests every text is its own key,
// and fakeIntl writes an amount as a plain number of dollars.
const rowsOf = container =>
  [...container.querySelectorAll('.lineItem, .lineItemTotal, .subTotalLineItem')].map(row => [
    row.querySelector('.itemLabel, .totalLabel').textContent,
    row.querySelector('.itemValue, .totalPrice').textContent,
  ]);

// Case a: a $105 item with $8 shipping
const caseA = [itemLine(10500), shippingLine(800), sellerFeeLine(10500)];

describe('OrderBreakdown, CapeSwap money', () => {
  describe('what the buyer sees', () => {
    it('a regular order: Item price, Shipping, Total, and "Price includes all CapeSwap fees."', () => {
      const { container } = renderBreakdown('customer', caseA, 11300, 10250);
      expect(rowsOf(container)).toEqual([
        ['HeroDrop.money.breakdown.itemPrice', '105'],
        ['OrderBreakdown.shippingFee', '8'],
        ['HeroDrop.money.breakdown.total', '113'],
      ]);
      expect(screen.getByText('HeroDrop.money.breakdown.feesIncluded')).toBeInTheDocument();
    });

    it('a Gold order: the "Gold member savings" line under shipping', () => {
      const { container } = renderBreakdown('customer', [...caseA, goldLine(315)], 10985, 10250);
      expect(rowsOf(container)).toEqual([
        ['HeroDrop.money.breakdown.itemPrice', '105'],
        ['OrderBreakdown.shippingFee', '8'],
        ['HeroDrop.money.breakdown.goldSavings', '-3.15'],
        ['HeroDrop.money.breakdown.total', '109.85'],
      ]);
    });

    it('a first purchase: the grand opening discount line', () => {
      const { container } = renderBreakdown(
        'customer',
        [...caseA, openingLine(1050)],
        10250,
        10250
      );
      expect(rowsOf(container)).toEqual([
        ['HeroDrop.money.breakdown.itemPrice', '105'],
        ['OrderBreakdown.shippingFee', '8'],
        ['HeroDrop.promo.breakdown.discount', '-10.5'],
        ['HeroDrop.money.breakdown.total', '102.5'],
      ]);
    });

    it('never shows the seller fee or a fee note to the buyer', () => {
      renderBreakdown('customer', caseA, 11300, 10250);
      expect(screen.queryByText('HeroDrop.money.breakdown.sellerFee')).toBeNull();
      expect(screen.queryByText('HeroDrop.money.breakdown.oldBuyerFee')).toBeNull();
      expect(screen.queryByText('OrderBreakdown.commissionFeeNote')).toBeNull();
      expect(screen.queryByText('-10.5')).toBeNull();
    });

    it('an order from before money v2 keeps its fee line, named "CapeSwap fee", without the note', () => {
      renderBreakdown('customer', [...caseA, oldBuyerFeeLine(525)], 11825, 10250);
      expect(screen.getByText('HeroDrop.money.breakdown.oldBuyerFee')).toBeInTheDocument();
      expect(screen.getByText('5.25')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.money.breakdown.feesIncluded')).toBeNull();
    });

    it('shows "You\'ll earn $X back" only when the page hands it the rewards', () => {
      renderBreakdown('customer', caseA, 11300, 10250, { buyerRewards: new Money(210, 'USD') });
      expect(screen.getByText('HeroDrop.money.breakdown.rewards')).toBeInTheDocument();
    });

    it('shows no rewards line without rewards', () => {
      renderBreakdown('customer', caseA, 11300, 10250);
      expect(screen.queryByText('HeroDrop.money.breakdown.rewards')).toBeNull();
    });
  });

  describe('what the seller sees', () => {
    it('Item price, CapeSwap fee (10%), Shipping, You get', () => {
      const { container } = renderBreakdown('provider', caseA, 11300, 10250);
      expect(rowsOf(container)).toEqual([
        ['HeroDrop.money.breakdown.itemPrice', '105'],
        ['HeroDrop.money.breakdown.sellerFee', '-10.5'],
        ['OrderBreakdown.shippingFee', '8'],
        ['HeroDrop.money.breakdown.youGet', '102.5'],
      ]);
      expect(screen.queryByText('OrderBreakdown.subTotal')).toBeNull();
      expect(screen.queryByText('OrderBreakdown.commissionFeeNote')).toBeNull();
      expect(screen.queryByText('HeroDrop.money.breakdown.feesIncluded')).toBeNull();
    });

    it('is the same on a Gold order and a first purchase: discounts never come out of the seller', () => {
      const gold = renderBreakdown('provider', [...caseA, goldLine(315)], 10985, 10250);
      const goldRows = rowsOf(gold.container);
      gold.unmount();
      const opening = renderBreakdown('provider', [...caseA, openingLine(1050)], 10250, 10250);
      const openingRows = rowsOf(opening.container);
      expect(goldRows).toEqual(openingRows);
      expect(goldRows[goldRows.length - 1]).toEqual(['HeroDrop.money.breakdown.youGet', '102.5']);
      expect(screen.queryByText('HeroDrop.money.breakdown.goldSavings')).toBeNull();
      expect(screen.queryByText('HeroDrop.promo.breakdown.discount')).toBeNull();
    });

    it('never shows the seller a rewards line', () => {
      renderBreakdown('provider', caseA, 11300, 10250, { buyerRewards: new Money(210, 'USD') });
      expect(screen.queryByText('HeroDrop.money.breakdown.rewards')).toBeNull();
    });
  });
});

describe('OrderBreakdown, CapeSwap labels from earlier orders (seller pays)', () => {
  const labelsLine = cents => ({
    ...line('line-item/capeswap-labels', -cents, ['provider']),
    quantity: new Decimal(-1),
    unitPrice: new Money(cents, 'USD'),
  });

  it('the seller sees the line above You get, and the total adds up', () => {
    const { container } = renderBreakdown('provider', [...caseA, labelsLine(969)], 11300, 9281);
    expect(rowsOf(container)).toEqual([
      ['HeroDrop.money.breakdown.itemPrice', '105'],
      ['HeroDrop.money.breakdown.sellerFee', '-10.5'],
      ['OrderBreakdown.shippingFee', '8'],
      ['HeroDrop.labels.breakdownLine', '-9.69'],
      ['HeroDrop.money.breakdown.youGet', '92.81'],
    ]);
  });

  it('the buyer never sees it', () => {
    const { container } = renderBreakdown('customer', [...caseA, labelsLine(969)], 11300, 9281);
    expect(rowsOf(container)).toEqual([
      ['HeroDrop.money.breakdown.itemPrice', '105'],
      ['OrderBreakdown.shippingFee', '8'],
      ['HeroDrop.money.breakdown.total', '113'],
    ]);
  });
});
