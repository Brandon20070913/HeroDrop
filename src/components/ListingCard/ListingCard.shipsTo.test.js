import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render } from '../../util/testHelpers';
import { createUser, createListing } from '../../util/testData';
import messages from '../../translations/en.json';

import { ListingCard } from './ListingCard';

// CapeSwap launch basics, Build 1: "Ships to: United States only" on listing cards

const cardOf = publicData =>
  createListing('listing1', { publicData }, { author: createUser('user1') });

const withSwitches = (launch, features22 = { shipsTo: true }) => ({
  capeswapLaunchBasics: { switches: launch },
  capeswapFeatures22: { switches: features22, buyerCountry: null },
});

describe('ListingCard, Ships to line (launch basics, Build 1)', () => {
  it('shows nothing while Build 1 is off', () => {
    const { queryByText } = render(<ListingCard listing={cardOf({ shippingEnabled: true })} />, {
      messages,
      initialState: withSwitches({ usOnly: false }),
    });
    expect(queryByText(/Ships to:/)).not.toBeInTheDocument();
  });

  it('says United States only for a listing without a choice, and in the card label', () => {
    const { getByText, getByRole } = render(
      <ListingCard listing={cardOf({ shippingEnabled: true })} />,
      { messages, initialState: withSwitches({ usOnly: true }) }
    );
    expect(getByText('Ships to: United States only')).toBeInTheDocument();
    expect(getByRole('link').getAttribute('aria-label')).toContain(
      'listing1 title, Ships to: United States only'
    );
  });

  it('shows United States only for a listing that picked Canada earlier (US-only launch rule)', () => {
    const { getByText } = render(
      <ListingCard listing={cardOf({ shippingEnabled: true, shipsTo: 'us-canada' })} />,
      { messages, initialState: withSwitches({ usOnly: true }) }
    );
    expect(getByText('Ships to: United States only')).toBeInTheDocument();
  });

  it('sits above the price, with the shipping cost under the price (user friction #24)', () => {
    const { getByText, getByRole } = render(
      <ListingCard
        listing={cardOf({ shippingEnabled: true, shippingPriceInSubunitsOneItem: 800 })}
      />,
      { messages, initialState: withSwitches({ usOnly: true }) }
    );
    const shipsTo = getByText('Ships to: United States only');
    const shipping = getByText('+ $8 shipping');
    // Ships to, then the price, then the shipping cost: in the card and in its label
    expect(
      shipsTo.compareDocumentPosition(shipping) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(getByRole('link').getAttribute('aria-label')).toMatch(
      /Ships to: United States only, \$\d+.*, \+ \$8 shipping/
    );
  });

  it('shows nothing for a pickup-only listing, or while Ships to my country is off', () => {
    const pickupOnly = render(
      <ListingCard listing={cardOf({ shippingEnabled: false, pickupEnabled: true })} />,
      { messages, initialState: withSwitches({ usOnly: true }) }
    );
    expect(pickupOnly.queryByText(/Ships to:/)).not.toBeInTheDocument();
    pickupOnly.unmount();

    const featureOff = render(<ListingCard listing={cardOf({ shippingEnabled: true })} />, {
      messages,
      initialState: withSwitches({ usOnly: true }, { shipsTo: false }),
    });
    expect(featureOff.queryByText(/Ships to:/)).not.toBeInTheDocument();
  });
});
