import React from 'react';
import '@testing-library/jest-dom';
import Decimal from 'decimal.js';

import { types as sdkTypes } from '../../util/sdkLoader';
import { renderWithProviders as render } from '../../util/testHelpers';
import { fakeIntl } from '../../util/testData';

import OrderBreakdown from './OrderBreakdown';

const { UUID, Money } = sdkTypes;

const ID_B = '6b18d244-0000-4000-8000-000000000002';

const line = (code, amount, includeFor = ['customer', 'provider'], extra = {}) => ({
  code,
  includeFor,
  quantity: new Decimal(amount < 0 ? -1 : 1),
  unitPrice: new Money(Math.abs(amount), 'USD'),
  lineTotal: new Money(amount, 'USD'),
  reversal: false,
  ...extra,
});

const tx = (lineItems, protectedData = {}) => ({
  id: new UUID('00000000-0000-4000-8000-0000000000aa'),
  type: 'transaction',
  attributes: {
    createdAt: new Date(Date.UTC(2026, 11, 9)),
    lastTransitionedAt: new Date(Date.UTC(2026, 11, 9)),
    lastTransition: 'transition/confirm-payment',
    processName: 'default-purchase',
    processVersion: 1,
    payinTotal: new Money(
      lineItems
        .filter(l => l.includeFor.includes('customer'))
        .reduce((s, l) => s + l.lineTotal.amount, 0),
      'USD'
    ),
    payoutTotal: new Money(
      lineItems
        .filter(l => l.includeFor.includes('provider'))
        .reduce((s, l) => s + l.lineTotal.amount, 0),
      'USD'
    ),
    lineItems,
    protectedData,
    transitions: [],
  },
});

const show = (transaction, userRole) =>
  render(
    <OrderBreakdown
      userRole={userRole}
      transaction={transaction}
      currency="USD"
      marketplaceName="CapeSwap"
      intl={fakeIntl}
    />
  );

describe('OrderBreakdown: CapeSwap deals (22 features, Batch 3)', () => {
  const commission = line('line-item/provider-commission', -1620, ['provider'], {
    quantity: undefined,
    percentage: new Decimal(-10),
    unitPrice: new Money(16200, 'USD'),
  });
  const bundle = tx(
    [
      line('line-item/item', 10000),
      line(`line-item/bundle-item-${ID_B}`, 8000),
      line('line-item/bundle-discount', -1800),
      line('line-item/shipping-fee', 1600),
      commission,
    ],
    {
      capeswapDeal: { kind: 'bundle', percent: 10, amountCents: 1800 },
      capeswapBundleItems: { items: [{ id: ID_B, title: 'Wolverine statue', priceCents: 8000 }] },
    }
  );

  it('shows a bundle’s other item by its title and the bundle discount to the buyer', () => {
    const { getByText, queryByText } = show(bundle, 'customer');
    expect(getByText('Wolverine statue')).toBeInTheDocument();
    expect(getByText('HeroDrop.deals.breakdown.bundleDiscount')).toBeInTheDocument();
    // Never as an unknown line with the listing's ID in it
    expect(queryByText(/Bundle item 6b18/i)).toBeNull();
  });

  it('shows the seller the same discount, since the seller pays for it', () => {
    const { getByText } = show(bundle, 'provider');
    expect(getByText('HeroDrop.deals.breakdown.bundleDiscount')).toBeInTheDocument();
    expect(getByText('Wolverine statue')).toBeInTheDocument();
  });

  it('names a bundle item without a note by its place', () => {
    const { getByText } = show(tx(bundle.attributes.lineItems), 'customer');
    expect(getByText('HeroDrop.deals.breakdown.bundleItem')).toBeInTheDocument();
  });

  it('shows a creator code to the buyer only', () => {
    const order = tx([
      line('line-item/item', 10000),
      line('line-item/creator-code', -500, ['customer']),
      commission,
    ]);
    const buyerView = show(order, 'customer');
    expect(buyerView.getByText('HeroDrop.deals.breakdown.creatorCode')).toBeInTheDocument();
    buyerView.unmount();
    expect(show(order, 'provider').queryByText('HeroDrop.deals.breakdown.creatorCode')).toBeNull();
  });

  it('shows a sale and a seller’s code', () => {
    const sale = tx([line('line-item/item', 10000), line('line-item/shop-sale', -2000)]);
    expect(show(sale, 'customer').getByText('HeroDrop.deals.breakdown.sale')).toBeInTheDocument();
    const code = tx([line('line-item/item', 10000), line('line-item/shop-code', -1000)]);
    expect(
      show(code, 'provider').getByText('HeroDrop.deals.breakdown.shopCode')
    ).toBeInTheDocument();
  });
});
