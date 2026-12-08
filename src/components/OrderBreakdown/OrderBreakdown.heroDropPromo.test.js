import React from 'react';
import '@testing-library/jest-dom';
import Decimal from 'decimal.js';

import { types as sdkTypes } from '../../util/sdkLoader';
import { fakeIntl } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { getProcess, TX_TRANSITION_ACTOR_CUSTOMER } from '../../transactions/transaction';

import { OrderBreakdownComponent } from './OrderBreakdown';
import { heroDropOwedToSeller } from './LineItemHeroDropOwedMaybe';

const { UUID, Money } = sdkTypes;
const { screen, within } = testingLibrary;

// These orders follow the rules from before money v2 (a 5% seller fee, and a "HeroDrop owes
// seller" line when the discount was bigger than the fee). New orders never get that line, but
// orders placed back then must still show correctly. New orders: OrderBreakdown.money.test.js.

const transitions = getProcess('default-purchase').transitions;
const both = ['customer', 'provider'];

// A product order as the Marketplace API returns it. fakeIntl prints 13500 cents as "135".
const order = ({ payin, payout, lineItems, lastTransition = transitions.CONFIRM_PAYMENT }) => ({
  id: new UUID('coupon-order'),
  type: 'transaction',
  attributes: {
    processName: 'default-purchase',
    processVersion: 1,
    createdAt: new Date(Date.UTC(2027, 6, 1)),
    lastTransitionedAt: new Date(Date.UTC(2027, 6, 1)),
    lastTransition,
    transitions: [
      {
        createdAt: new Date(Date.UTC(2027, 6, 1)),
        by: TX_TRANSITION_ACTOR_CUSTOMER,
        transition: transitions.REQUEST_PAYMENT,
      },
    ],
    payinTotal: new Money(payin, 'USD'),
    payoutTotal: new Money(payout, 'USD'),
    lineItems,
  },
});

const line = (code, includeFor, unitPrice, quantity, reversal = false) => ({
  code,
  includeFor,
  quantity: new Decimal(quantity),
  unitPrice: new Money(unitPrice, 'USD'),
  lineTotal: new Money(unitPrice * quantity, 'USD'),
  reversal,
});
const fee = (itemPrice, reversal = false) => ({
  code: 'line-item/provider-commission',
  includeFor: ['provider'],
  percentage: new Decimal(reversal ? 5 : -5),
  unitPrice: new Money(itemPrice, 'USD'),
  lineTotal: new Money((reversal ? 1 : -1) * Math.round(itemPrice * 0.05), 'USD'),
  reversal,
});

// $150 item with the code: $15 off, the seller gets $135 in the payment and $7.50 from HeroDrop
const order150 = order({
  payin: 13500,
  payout: 13500,
  lineItems: [
    line('line-item/item', both, 15000, 1),
    fee(15000),
    line('line-item/grand-opening-discount', ['customer'], 1500, -1),
    line('line-item/herodrop-owes-seller', ['provider'], 750, -1),
  ],
});

// $500 item with the code: $25 off, and HeroDrop's fee covers all of it
const order500 = order({
  payin: 47500,
  payout: 47500,
  lineItems: [
    line('line-item/item', both, 50000, 1),
    fee(50000),
    line('line-item/grand-opening-discount', ['customer'], 2500, -1),
  ],
});

const renderFor = (userRole, transaction) =>
  render(
    <OrderBreakdownComponent
      userRole={userRole}
      currency="USD"
      marketplaceName="HeroDrop"
      transaction={transaction}
      intl={fakeIntl}
    />
  );
const amountNextTo = labelId => {
  const row = screen.getByText(labelId).parentNode.parentNode;
  return row.textContent.replace(labelId, '');
};

describe('OrderBreakdown with the grand opening code', () => {
  describe('what the buyer sees', () => {
    it('shows the discount line and the new total', () => {
      renderFor('customer', order150);

      expect(amountNextTo('HeroDrop.promo.breakdown.discount')).toEqual('-15');
      expect(amountNextTo('HeroDrop.money.breakdown.total')).toEqual('135');
    });

    it('shows nothing about the seller side', () => {
      const { container } = renderFor('customer', order150);

      expect(screen.queryByText('HeroDrop.promo.breakdown.paidWithOrder')).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.promo.breakdown.sentByHeroDrop')).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.promo.breakdown.sellerNote')).not.toBeInTheDocument();
      expect(container.textContent).not.toMatch(/owes/i);
    });

    it('shows no discount line on an order without the code', () => {
      renderFor(
        'customer',
        order({
          payin: 15000,
          payout: 14250,
          lineItems: [line('line-item/item', both, 15000, 1), fee(15000)],
        })
      );

      expect(screen.queryByText('HeroDrop.promo.breakdown.discount')).not.toBeInTheDocument();
      expect(amountNextTo('HeroDrop.money.breakdown.total')).toEqual('150');
    });
  });

  describe('what the seller sees', () => {
    it('$150 item: the same total as a normal sale, split into the two ways it arrives', () => {
      renderFor('provider', order150);

      // The usual lines: the item, the subtotal and the 5% fee
      // CapeSwap money: the seller's breakdown has no subtotal (unless refunded)
      expect(screen.queryByText('OrderBreakdown.subTotal')).not.toBeInTheDocument();
      expect(amountNextTo('HeroDrop.money.breakdown.sellerFee')).toEqual('-7.5');
      // $150.00 - $7.50, as on a sale without the code
      expect(amountNextTo('HeroDrop.money.breakdown.youGet')).toEqual('142.5');
      // How it reaches the seller
      expect(amountNextTo('HeroDrop.promo.breakdown.paidWithOrder')).toEqual('135');
      expect(amountNextTo('HeroDrop.promo.breakdown.sentByHeroDrop')).toEqual('7.5');
      expect(screen.getByText('HeroDrop.promo.breakdown.sellerNote')).toBeInTheDocument();
    });

    it('never shows the buyer discount or a raw "owes seller" line', () => {
      const { container } = renderFor('provider', order150);

      expect(screen.queryByText('HeroDrop.promo.breakdown.discount')).not.toBeInTheDocument();
      expect(container.textContent).not.toMatch(/owes seller/i);
    });

    it('$500 item: nothing is sent separately, so the order looks like any other', () => {
      renderFor('provider', order500);

      expect(amountNextTo('HeroDrop.money.breakdown.youGet')).toEqual('475');
      expect(screen.queryByText('HeroDrop.promo.breakdown.paidWithOrder')).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.promo.breakdown.sentByHeroDrop')).not.toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.promo.breakdown.sellerNote')).not.toBeInTheDocument();
    });

    it('says "You got" with the full amount once the order is complete', () => {
      renderFor('provider', {
        ...order150,
        attributes: { ...order150.attributes, lastTransition: transitions.AUTO_COMPLETE },
      });

      expect(amountNextTo('HeroDrop.money.breakdown.youGot')).toEqual('142.5');
      expect(amountNextTo('HeroDrop.promo.breakdown.sentByHeroDrop')).toEqual('7.5');
    });

    it('shows no separate payment on an order that was cancelled and refunded', () => {
      const cancelled = order({
        payin: 0,
        payout: 0,
        lastTransition: transitions.CANCEL,
        lineItems: [
          line('line-item/item', both, 15000, 1),
          fee(15000),
          line('line-item/grand-opening-discount', ['customer'], 1500, -1),
          line('line-item/herodrop-owes-seller', ['provider'], 750, -1),
          // The refund turns every line around
          line('line-item/item', both, 15000, -1, true),
          fee(15000, true),
          line('line-item/grand-opening-discount', ['customer'], 1500, 1, true),
          line('line-item/herodrop-owes-seller', ['provider'], 750, 1, true),
        ],
      });
      renderFor('provider', cancelled);

      expect(amountNextTo('OrderBreakdown.subTotal')).toEqual('150');
      expect(amountNextTo('OrderBreakdown.refund')).toEqual('-150');
      expect(amountNextTo('OrderBreakdown.providerTotalRefunded')).toEqual('0');
      expect(screen.queryByText('HeroDrop.promo.breakdown.sentByHeroDrop')).not.toBeInTheDocument();
      expect(heroDropOwedToSeller(cancelled)).toBe(null);
    });
  });

  describe('heroDropOwedToSeller()', () => {
    it('gives the amount HeroDrop sends separately, as a positive amount', () => {
      expect(heroDropOwedToSeller(order150)).toEqual(new Money(750, 'USD'));
    });

    it('gives null when nothing is owed', () => {
      expect(heroDropOwedToSeller(order500)).toBe(null);
      expect(heroDropOwedToSeller(null)).toBe(null);
      expect(heroDropOwedToSeller({ attributes: {} })).toBe(null);
    });
  });

  describe('refund to the buyer', () => {
    it('is what the buyer really paid, not the price before the discount', () => {
      const cancelled = order({
        payin: 0,
        payout: 0,
        lastTransition: transitions.CANCEL,
        lineItems: [
          line('line-item/item', both, 15000, 1),
          line('line-item/grand-opening-discount', ['customer'], 1500, -1),
          line('line-item/item', both, 15000, -1, true),
          line('line-item/grand-opening-discount', ['customer'], 1500, 1, true),
        ],
      });
      renderFor('customer', cancelled);

      expect(amountNextTo('OrderBreakdown.subTotal')).toEqual('135');
      expect(amountNextTo('OrderBreakdown.refund')).toEqual('-135');
      // within() keeps this to the breakdown that was just rendered
      expect(
        within(document.body).getByText('HeroDrop.promo.breakdown.discount')
      ).toBeInTheDocument();
    });
  });
});
