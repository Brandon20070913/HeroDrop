import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import { ItemTotalLine, totalFromLineItems } from './ItemParts';

const { screen, fireEvent } = testingLibrary;
const { Money } = sdkTypes;

// The lines the server sends for a $5,000 item with $50 shipping: buyers pay no CapeSwap fee,
// sellers pay 10%
const line = (code, cents, includeFor) => ({
  code,
  unitPrice: new Money(cents, 'USD'),
  lineTotal: new Money(cents, 'USD'),
  quantity: 1,
  includeFor,
  reversal: false,
});
const serverLines = [
  line('line-item/item', 500000, ['customer', 'provider']),
  line('line-item/shipping-fee', 5000, ['customer', 'provider']),
  line('line-item/provider-commission', -50000, ['provider']),
];

describe('totalFromLineItems (trust rebuild 1-3)', () => {
  it('adds up only the lines the buyer pays', () => {
    const sum = totalFromLineItems(serverLines, 'USD');
    expect(sum.total.amount).toEqual(505000);
    expect(sum.total.currency).toEqual('USD');
    expect(sum.hasShipping).toEqual(true);
    expect(sum.hasBuyerFee).toEqual(false);
  });

  it('notices a buyer fee line', () => {
    const lines = [...serverLines, line('line-item/customer-commission', 2500, ['customer'])];
    const sum = totalFromLineItems(lines, 'USD');
    expect(sum.total.amount).toEqual(507500);
    expect(sum.hasBuyerFee).toEqual(true);
  });

  it('gives nothing without lines or in another currency', () => {
    expect(totalFromLineItems(null, 'USD')).toBeNull();
    expect(totalFromLineItems([], 'USD')).toBeNull();
    expect(totalFromLineItems(serverLines, 'EUR')).toBeNull();
  });
});

describe('ItemTotalLine (trust rebuild 1-3)', () => {
  const price = new Money(500000, 'USD');
  const publicData = { shippingEnabled: true, shippingPriceInSubunitsOneItem: 5000 };

  it('shows the total with the breakdown closed, and opens it on click', () => {
    render(
      <ItemTotalLine
        price={price}
        publicData={publicData}
        lineItems={serverLines}
        lineItemsReady
        marketplaceName="CapeSwap"
      />
    );
    expect(screen.getByText('HeroDrop.priceTotal.withShipping')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.money.item.allFeesIncluded')).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'HeroDrop.priceTotal.see' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('HeroDrop.money.breakdown.total')).toBeNull();

    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'HeroDrop.priceTotal.hide' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(screen.getByText('HeroDrop.money.breakdown.total')).toBeInTheDocument();
  });

  it('shows the plain line while the server lines load', () => {
    render(
      <ItemTotalLine
        price={price}
        publicData={publicData}
        lineItems={serverLines}
        lineItemsReady={false}
      />
    );
    expect(screen.queryByText('HeroDrop.priceTotal.withShipping')).toBeNull();
    expect(screen.queryByRole('button', { name: 'HeroDrop.priceTotal.see' })).toBeNull();
    expect(screen.getByText('HeroDrop.money.item.allFeesIncluded')).toBeInTheDocument();
  });

  it('leaves out "All fees included" when the buyer pays a fee', () => {
    const lines = [...serverLines, line('line-item/customer-commission', 2500, ['customer'])];
    render(
      <ItemTotalLine price={price} publicData={publicData} lineItems={lines} lineItemsReady />
    );
    expect(screen.getByText('HeroDrop.priceTotal.withShipping')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.money.item.allFeesIncluded')).toBeNull();
  });
});
