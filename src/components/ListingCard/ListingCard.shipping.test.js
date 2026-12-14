import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { createUser, createListing } from '../../util/testData';

import { ListingCard } from './ListingCard';

const { Money } = sdkTypes;
const { screen } = testingLibrary;

const messages = {
  'ListingCard.price': '{priceValue} {pricePerUnit}',
  'HeroDrop.money.item.shipping': '+ {price} shipping',
  'HeroDrop.money.item.freeShipping': 'Free shipping',
  'HeroDrop.card.pickupOnly': 'Local pickup only',
};

const card = publicData =>
  render(
    <ListingCard
      listing={createListing(
        'item',
        { price: new Money(5500, 'USD'), publicData },
        { author: createUser('seller') }
      )}
    />,
    { messages }
  );

// User friction #24: the shipping cost shows on the card, not first at checkout
describe('the shipping line of a listing card', () => {
  it('says what shipping costs, and the label says it right after the price', () => {
    const { container } = card({ shippingEnabled: true, shippingPriceInSubunitsOneItem: 800 });
    expect(screen.getByText('+ $8 shipping')).toBeInTheDocument();
    expect(screen.getByRole('link').getAttribute('aria-label')).toMatch(/\$55.*, \+ \$8 shipping/);
    // The heart moves up one line with it, so it stays on the price row
    expect(container.querySelector('.heartAboveShipping')).not.toBeNull();
  });

  it('says free shipping, or local pickup only', () => {
    card({ shippingEnabled: true, shippingPriceInSubunitsOneItem: 0 });
    expect(screen.getByText('Free shipping')).toBeInTheDocument();
    card({ shippingEnabled: false, pickupEnabled: true });
    expect(screen.getByText('Local pickup only')).toBeInTheDocument();
  });

  it('adds nothing when the listing says nothing about delivery', () => {
    const { container } = card({});
    expect(screen.queryByText(/shipping|pickup/i)).toBeNull();
    expect(container.querySelector('.heartAboveShipping')).toBeNull();
  });
});
