import React from 'react';
import '@testing-library/jest-dom';
import Decimal from 'decimal.js';

import { types as sdkTypes } from '../../util/sdkLoader';
import { fakeIntl } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { getProcess, TX_TRANSITION_ACTOR_CUSTOMER } from '../../transactions/transaction';

import { OrderBreakdownComponent } from './OrderBreakdown';

const { UUID, Money } = sdkTypes;
const { screen } = testingLibrary;

// User friction X5: an order whose payment lapsed before it was paid showed "Refund −$5,050",
// as if money had been taken and given back. Nothing was taken, so the line says "Not charged".

const transitions = getProcess('default-purchase').transitions;

const itemLine = reversal => ({
  code: 'line-item/item',
  includeFor: ['customer', 'provider'],
  quantity: new Decimal(reversal ? -1 : 1),
  unitPrice: new Money(505000, 'USD'),
  lineTotal: new Money(reversal ? -505000 : 505000, 'USD'),
  reversal,
});

const orderEndedBy = lastTransition => {
  const created = new Date(Date.UTC(2026, 11, 14));
  return {
    id: new UUID('lapsed-order'),
    type: 'transaction',
    attributes: {
      processName: 'default-purchase',
      processVersion: 1,
      createdAt: created,
      lastTransitionedAt: created,
      lastTransition,
      transitions: [
        { createdAt: created, by: TX_TRANSITION_ACTOR_CUSTOMER, transition: lastTransition },
      ],
      payinTotal: new Money(0, 'USD'),
      payoutTotal: new Money(0, 'USD'),
      lineItems: [itemLine(false), itemLine(true)],
    },
  };
};

const renderFor = (userRole, lastTransition) =>
  render(
    <OrderBreakdownComponent
      userRole={userRole}
      currency="USD"
      marketplaceName="CapeSwap"
      transaction={orderEndedBy(lastTransition)}
      intl={fakeIntl}
    />
  );

describe('OrderBreakdown on an order that was never paid (X5)', () => {
  it('says "Not charged", not "Refund", to the buyer when the payment lapsed', () => {
    renderFor('customer', transitions.EXPIRE_PAYMENT);
    expect(screen.getByText('HeroDrop.money.breakdown.notCharged')).toBeInTheDocument();
    expect(screen.queryByText('OrderBreakdown.refund')).not.toBeInTheDocument();
  });

  it('says "Not charged" to the seller too', () => {
    renderFor('provider', transitions.EXPIRE_PAYMENT);
    expect(screen.getByText('HeroDrop.money.breakdown.notCharged')).toBeInTheDocument();
    expect(screen.queryByText('OrderBreakdown.refund')).not.toBeInTheDocument();
  });

  it('still says "Refund" when a paid order is canceled', () => {
    renderFor('customer', transitions.AUTO_CANCEL);
    expect(screen.getByText('OrderBreakdown.refund')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.money.breakdown.notCharged')).not.toBeInTheDocument();
  });
});
