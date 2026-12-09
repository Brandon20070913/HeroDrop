import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import messages from '../../../translations/en.json';
import { TrustChips, TrustDetails } from './TrustChips';

const { screen, fireEvent } = testingLibrary;

const listing = {
  id: { uuid: 'listing-1' },
  attributes: {
    state: 'published',
    price: { amount: 24000, currency: 'USD' },
    publicData: { inHand: true, boxNoFlaws: true, retailPrice: 23500 },
    metadata: { receipt: { status: 'approved', store: 'Sideshow', month: '2024-03' } },
  },
  images: [],
  currentStock: { attributes: { quantity: 1 } },
};
const trusted = { attributes: { profile: { metadata: { sellerStatus: 'trusted-seller' } } } };

describe('TrustChips (fix #18)', () => {
  it('shows at most 3 chips, in the owner’s order', () => {
    render(<TrustChips listing={listing} author={trusted} />, { messages });
    const list = screen.getByRole('list', { name: 'Trust highlights' });
    expect([...list.querySelectorAll('li')].map(li => li.textContent)).toEqual([
      'Trusted Seller',
      'In hand',
      'Box: no flaws',
    ]);
  });

  it('shows nothing when no chip applies', () => {
    const plain = {
      ...listing,
      attributes: { ...listing.attributes, publicData: {}, metadata: {} },
    };
    const { container } = render(<TrustChips listing={plain} />, { messages });
    expect(container).toBeEmptyDOMElement();
  });
});

describe('TrustDetails (fix #18)', () => {
  it('opens and closes with its button', () => {
    render(
      <TrustDetails>
        <p>Smoke-free home</p>
      </TrustDetails>,
      { messages }
    );
    const button = screen.getByRole('button', { name: 'Trust details' });
    // No wide screen in the test: closed until opened, like on a phone
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('trust-details-body').className).toMatch(/bodyOpen/);
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById('trust-details-body').className).toMatch(/bodyClosed/);
  });

  it('starts open on the seller’s own listing', () => {
    render(
      <TrustDetails openForSeller>
        <p>In hand is paused</p>
      </TrustDetails>,
      { messages }
    );
    expect(screen.getByRole('button', { name: 'Trust details' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
  });

  it('opens once the page knows it is the seller’s own listing', () => {
    // The page first draws like the server (nobody's listing), then learns it's the seller's
    const { rerender } = render(
      <TrustDetails openForSeller={false}>
        <p>In hand is paused</p>
      </TrustDetails>,
      { messages }
    );
    const button = screen.getByRole('button', { name: 'Trust details' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    rerender(
      <TrustDetails openForSeller>
        <p>In hand is paused</p>
      </TrustDetails>
    );
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });
});
