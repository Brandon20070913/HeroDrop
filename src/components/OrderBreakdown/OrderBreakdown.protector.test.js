import React from 'react';
import '@testing-library/jest-dom';
import Decimal from 'decimal.js';

import { types as sdkTypes } from '../../util/sdkLoader';
import { renderWithProviders as render } from '../../util/testHelpers';
import { getProcess, TX_TRANSITION_ACTOR_CUSTOMER } from '../../transactions/transaction';
import messages from '../../translations/en.json';

import OrderBreakdown from './OrderBreakdown';

const { UUID, Money } = sdkTypes;

const line = (code, amount, includeFor, extra = {}) => ({
  code,
  includeFor,
  quantity: new Decimal(1),
  unitPrice: new Money(amount, 'USD'),
  lineTotal: new Money(amount, 'USD'),
  reversal: false,
  ...extra,
});
const both = ['customer', 'provider'];
const sellerFee = {
  ...line('line-item/provider-commission', -1050, ['provider']),
  quantity: undefined,
  unitPrice: new Money(10500, 'USD'),
  percentage: new Decimal(-10),
};
// The spec's order: a $105 item, $8 shipping and a $4 protector
const lineItems = [
  line('line-item/item', 10500, both),
  line('line-item/shipping-fee', 800, both),
  line('line-item/protector', 400, both),
  sellerFee,
];

const transaction = (protectedData = {}, listing) => {
  const transitions = getProcess('default-purchase')?.transitions;
  const created = new Date(Date.UTC(2026, 11, 1));
  return {
    id: new UUID('protector-transaction'),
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
      payinTotal: new Money(11700, 'USD'),
      payoutTotal: new Money(10650, 'USD'),
      lineItems,
      protectedData,
    },
    ...(listing ? { listing } : {}),
  };
};

const rowsOf = container =>
  [...container.querySelectorAll('.lineItem, .lineItemTotal')].map(row =>
    [...row.children].map(c => c.textContent)
  );

const renderAs = (userRole, tx, extra = {}) =>
  render(
    <OrderBreakdown
      userRole={userRole}
      currency="USD"
      marketplaceName="CapeSwap"
      transaction={tx}
      timeZone="Etc/UTC"
      {...extra}
    />,
    { messages }
  );

describe('OrderBreakdown, Add a Protector (13)', () => {
  it('the buyer sees "Pop protector $4.00" and pays $117.00', () => {
    const { container } = renderAs('customer', transaction({ protectorType: 'pop-protector' }));
    const rows = rowsOf(container);
    expect(rows).toContainEqual(['Pop protector', '$4.00']);
    expect(rows[rows.length - 1][1]).toBe('$117.00');
  });

  it('the seller gets it in full: "You get" $106.50', () => {
    const { container } = renderAs('provider', transaction({ protectorType: 'pop-protector' }));
    const rows = rowsOf(container);
    expect(rows).toContainEqual(['Pop protector', '$4.00']);
    expect(rows[rows.length - 1][1]).toBe('$106.50');
  });

  it("takes the type from the order, the listing, or the page's preview", () => {
    const fromListing = renderAs(
      'customer',
      transaction({}, { attributes: { publicData: { protectorType: 'top-loader' } } })
    );
    expect(rowsOf(fromListing.container)).toContainEqual(['Top loader', '$4.00']);
    const fromPage = renderAs('customer', transaction(), { protectorType: 'bag-and-board' });
    expect(rowsOf(fromPage.container)).toContainEqual(['Bag and board', '$4.00']);
    const unknown = renderAs('customer', transaction());
    expect(rowsOf(unknown.container)).toContainEqual(['Protector', '$4.00']);
  });
});
