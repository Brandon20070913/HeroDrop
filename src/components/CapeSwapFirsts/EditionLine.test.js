import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import EditionLine from './EditionLine';

const listingWith = (publicData, metadata = {}) => ({
  id: { uuid: 'l1' },
  attributes: { publicData, metadata },
});
const numbered = { editionNumber: 123, editionSize: 1000 };
const uniqueCheck = { editionCheck: { key: '123/1000', unique: true, at: 'x' } };

describe('EditionLine', () => {
  it('shows "#123 of 1,000 · Unique on CapeSwap" after a check found no other', () => {
    const { container } = render(<EditionLine listing={listingWith(numbered, uniqueCheck)} />, {
      messages,
    });
    expect(container.textContent).toBe('#123 of 1,000 · Unique on CapeSwap');
  });

  it('shows only the numbers before a check, after a match or for other numbers', () => {
    const { container, rerender } = render(<EditionLine listing={listingWith(numbered)} />, {
      messages,
    });
    expect(container.textContent).toBe('#123 of 1,000');
    rerender(
      <EditionLine
        listing={listingWith(numbered, {
          editionCheck: { key: '123/1000', unique: false, at: 'x' },
        })}
      />
    );
    expect(container.textContent).toBe('#123 of 1,000');
    rerender(
      <EditionLine listing={listingWith({ editionNumber: 12, editionSize: 1000 }, uniqueCheck)} />
    );
    expect(container.textContent).toBe('#12 of 1,000');
  });

  it('tells the seller why a held listing is closed', () => {
    const pending = { editionReview: { status: 'pending', otherListingId: 'l2' } };
    const { container, rerender } = render(
      <EditionLine listing={listingWith(numbered, pending)} isOwnListing />,
      { messages }
    );
    expect(container.textContent).toContain('Under review');

    const rejected = {
      editionReview: { status: 'rejected', otherListingId: 'l2', reason: 'Same photos as l2.' },
    };
    rerender(<EditionLine listing={listingWith(numbered, rejected)} isOwnListing />);
    expect(container.textContent).toBe(
      'This listing stays closed after review: Same photos as l2.'
    );

    // The reason is in the listing's private data now, which only the seller gets
    const kept = listingWith(numbered, { editionReview: { status: 'rejected' } });
    kept.attributes.privateData = { editionReviewReason: 'Same photos.' };
    rerender(<EditionLine listing={kept} isOwnListing />);
    expect(container.textContent).toBe('This listing stays closed after review: Same photos.');

    // Buyers never see the review
    rerender(<EditionLine listing={listingWith(numbered, rejected)} />);
    expect(container.textContent).toBe('#123 of 1,000');
  });

  it('CapeSwap History (17): a changed edition number waiting for the team keeps the line', () => {
    const waiting = { editionReview: { status: 'pending', kind: 'history', key: '123' } };
    const { container } = render(
      <EditionLine listing={listingWith(numbered, waiting)} isOwnListing />,
      { messages }
    );
    expect(container.textContent).toBe('#123 of 1,000');
  });

  it('is hidden without numbers, and while switched off', () => {
    const { container } = render(<EditionLine listing={listingWith({})} />, { messages });
    expect(container).toBeEmptyDOMElement();
    const off = render(<EditionLine listing={listingWith(numbered, uniqueCheck)} />, {
      messages,
      initialState: { capeswapFirsts: { switches: { editionGuard: false }, familyMode: false } },
    });
    expect(off.container).toBeEmptyDOMElement();
  });
});
