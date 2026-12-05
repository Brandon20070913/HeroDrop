import React from 'react';
import '@testing-library/jest-dom';
import Decimal from 'decimal.js';

import { types as sdkTypes } from '../../util/sdkLoader';
import { fakeIntl } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { getProcess, TX_TRANSITION_ACTOR_CUSTOMER } from '../../transactions/transaction';
import configHeroDropPolicy from '../../config/configHeroDropPolicy';

import { OrderBreakdownComponent } from './OrderBreakdown';

// The price list with the policy links switched on, whichever way the real switch stands.
jest.mock('../../config/configHeroDropPolicy', () => ({
  __esModule: true,
  default: {
    linksOn: true,
    pages: { fees: 'fees', shipping: 'shipping', returns: 'returns-and-refunds' },
  },
}));

const { UUID, Money } = sdkTypes;
const { screen, within } = testingLibrary;

const FEE_LINK = 'HeroDrop.fees.whatIsThisFee';

const itemLine = {
  code: 'line-item/item',
  includeFor: ['customer', 'provider'],
  quantity: new Decimal(1),
  lineTotal: new Money(2000, 'USD'),
  unitPrice: new Money(2000, 'USD'),
  reversal: false,
};
const shippingLine = {
  code: 'line-item/shipping-fee',
  includeFor: ['customer', 'provider'],
  quantity: new Decimal(1),
  lineTotal: new Money(500, 'USD'),
  unitPrice: new Money(500, 'USD'),
  reversal: false,
};
const buyerFeeLine = {
  code: 'line-item/customer-commission',
  includeFor: ['customer'],
  quantity: new Decimal(1),
  lineTotal: new Money(200, 'USD'),
  unitPrice: new Money(200, 'USD'),
  reversal: false,
};
const sellerFeeLine = {
  code: 'line-item/provider-commission',
  includeFor: ['provider'],
  percentage: new Decimal(-5),
  lineTotal: new Money(-100, 'USD'),
  unitPrice: new Money(2000, 'USD'),
  reversal: false,
};

const transaction = lineItems => {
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
      payinTotal: new Money(2700, 'USD'),
      payoutTotal: new Money(2400, 'USD'),
      lineItems,
    },
  };
};

const renderBreakdown = (userRole, lineItems) =>
  render(
    <OrderBreakdownComponent
      userRole={userRole}
      currency="USD"
      marketplaceName="HeroDrop"
      transaction={transaction(lineItems)}
      intl={fakeIntl}
      timeZone="Etc/UTC"
    />
  );

// In tests every text is shown as its own key
describe('OrderBreakdown and the Fees page', () => {
  afterEach(() => {
    configHeroDropPolicy.linksOn = true;
  });

  it('shows "What is this fee?" beside the buyer\'s fee, opening the Fees page in a new tab', () => {
    renderBreakdown('customer', [itemLine, shippingLine, buyerFeeLine, sellerFeeLine]);

    const link = screen.getByRole('link', { name: 'HeroDrop.fees.whatIsThisFeeLabel' });
    expect(link).toHaveTextContent(FEE_LINK);
    expect(link).toHaveAttribute('href', '/p/fees');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');

    // It sits in the fee's own row, and the fee's amount is still there
    const row = link.closest('div');
    expect(within(row).getByText('OrderBreakdown.commission')).toBeInTheDocument();
    expect(within(row).getByText('2')).toBeInTheDocument();
  });

  it('shows no such link to the seller', () => {
    renderBreakdown('provider', [itemLine, shippingLine, buyerFeeLine, sellerFeeLine]);
    expect(screen.queryByText(FEE_LINK)).toBeNull();
  });

  it('shows no such link on an order without a buyer fee', () => {
    renderBreakdown('customer', [itemLine, shippingLine, sellerFeeLine]);
    expect(screen.queryByText(FEE_LINK)).toBeNull();
  });

  it('shows no such link while the policy links are switched off', () => {
    configHeroDropPolicy.linksOn = false;
    renderBreakdown('customer', [itemLine, shippingLine, buyerFeeLine, sellerFeeLine]);
    expect(screen.queryByText(FEE_LINK)).toBeNull();
    // The fee row itself is unchanged
    expect(screen.getByText('OrderBreakdown.commission')).toBeInTheDocument();
  });
});
