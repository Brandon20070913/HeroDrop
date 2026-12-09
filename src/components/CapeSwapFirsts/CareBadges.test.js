import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import CareBadges from './CareBadges';

const { screen } = testingLibrary;

const listingWith = (publicData, images = []) => ({
  id: { uuid: 'listing-1' },
  attributes: { publicData },
  images,
});

describe('CareBadges', () => {
  it('shows only what the seller ticked, each with its tip', () => {
    render(
      <CareBadges
        listing={listingWith({ smokeFree: true, petFree: false, sunSafe: true, lightsUp: false })}
      />,
      { messages }
    );
    expect(screen.getByRole('list', { name: 'How it has been kept' })).toBeInTheDocument();
    expect(screen.getByText('Smoke-free home')).toBeInTheDocument();
    expect(screen.getByText('Kept out of direct sun')).toBeInTheDocument();
    expect(screen.queryByText('Pet-free home')).not.toBeInTheDocument();
    const tip = screen.getByText('Kept in a home where nobody smokes.').closest('[role="tooltip"]');
    expect(tip).not.toBeNull();
    expect(screen.getByText('Smoke-free home').closest('[tabindex="0"]')).toHaveAttribute(
      'aria-describedby',
      tip.id
    );
  });

  it('says "Lights tested" with the photo of it lit up, and nothing when off', () => {
    const listing = listingWith({ lightsUp: true, imageLabels: { p1: 'lights-tested' } }, [
      { id: { uuid: 'p1' } },
    ]);
    const { container } = render(<CareBadges listing={listing} />, { messages });
    expect(screen.getByText('Lights tested')).toBeInTheDocument();

    const off = render(<CareBadges listing={listing} />, {
      messages,
      initialState: { capeswapFirsts: { switches: { careBadges: false }, familyMode: false } },
    });
    expect(off.container).toBeEmptyDOMElement();
    expect(container).not.toBeEmptyDOMElement();
  });

  it('says "Has lights or sound" without the photo', () => {
    render(<CareBadges listing={listingWith({ lightsUp: true })} />, { messages });
    expect(screen.getByText('Has lights or sound')).toBeInTheDocument();
  });
});
