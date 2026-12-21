import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { types as sdkTypes } from '../../util/sdkLoader';
import messages from '../../translations/en.json';

import SellerBadgeProgressNote, { badgeProgressOf } from './SellerBadgeProgressNote';

const { screen } = testingLibrary;
const { UUID } = sdkTypes;

// A made-up seller for the test only, with what the daily seller job saves
const sellerWith = sellerTrust => ({
  id: new UUID('seller-1'),
  type: 'currentUser',
  attributes: { profile: { displayName: 'Test seller', metadata: { sellerTrust } } },
});
const badgesOf = earnedIds =>
  ['truth-teller', 'id-verified', 'speedster', 'on-patrol', 'fan-favorite', 'team-up'].reduce(
    (all, id) => ({ ...all, [id]: { earned: earnedIds.includes(id) } }),
    {}
  );

describe("SellerBadgeProgressNote (the seller's own badge progress)", () => {
  it('says how many completed sales are still needed, and how many badges are held', () => {
    render(
      <SellerBadgeProgressNote
        user={sellerWith({ sales: 3, badges: badgesOf(['id-verified']) })}
      />,
      {
        messages,
      }
    );
    const note = screen.getByTestId('seller-badge-progress-note');
    expect(note).toHaveTextContent('Your badge progress');
    expect(note).toHaveTextContent('3 of 5 completed sales for Truth Teller and Speedster.');
    expect(note).toHaveTextContent('You have 1 of 6 seller badges.');
    expect(note).toHaveTextContent('Only you see this.');
    expect(note).not.toHaveTextContent('Trusted Seller');
  });

  it('drops the sales line once the seller has enough completed sales', () => {
    render(
      <SellerBadgeProgressNote
        user={sellerWith({ sales: 7, badges: badgesOf(['truth-teller', 'id-verified']) })}
      />,
      { messages }
    );
    const note = screen.getByTestId('seller-badge-progress-note');
    expect(note).not.toHaveTextContent('completed sales for Truth Teller');
    expect(note).toHaveTextContent('You have 2 of 6 seller badges.');
  });

  it('says sales are counted once a day before the job has counted this seller', () => {
    render(<SellerBadgeProgressNote user={sellerWith(undefined)} />, { messages });
    expect(screen.getByTestId('seller-badge-progress-note')).toHaveTextContent(
      'Your sales are counted once a day. Truth Teller and Speedster need 5 completed sales.'
    );
  });

  it('works out the numbers from the saved values', () => {
    expect(badgeProgressOf(sellerWith({ sales: 2, badges: badgesOf([]) }))).toEqual({
      counted: true,
      sales: 2,
      need: 5,
      earned: 0,
      total: 6,
    });
    expect(badgeProgressOf(sellerWith(undefined)).counted).toBe(false);
  });
});
