import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { createListing, createStock, createUser } from '../../util/testData';
import messages from '../../translations/en.json';
import { announceInterestChange } from '../../util/capeswapInterest';
import InterestCounts from './InterestCounts';

const { act, screen, waitFor } = testingLibrary;

const listingOf = ({ state = 'published', quantity = 1 } = {}) => ({
  ...createListing(
    'listing',
    {
      state,
      publicData: {
        listingType: 'sell-new-products',
        transactionProcessAlias: 'default-purchase/release-1',
        unitType: 'item',
      },
    },
    { author: createUser('seller') }
  ),
  currentStock: createStock('stock', { quantity }),
});

let answer;
const calls = () => window.fetch.mock.calls.map(([url]) => url);
const draw = listing => render(<InterestCounts listing={listing} />, { messages });

describe('InterestCounts', () => {
  const realFetch = window.fetch;
  beforeEach(() => {
    answer = { ok: true, hearts: 0, carts: 0 };
    window.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(answer) })
    );
  });
  afterEach(() => {
    window.fetch = realFetch;
  });

  it('shows the totals above 0', async () => {
    answer = { ok: true, hearts: 3, carts: 2 };
    draw(listingOf());
    expect(await screen.findByText('3 hearts')).toBeInTheDocument();
    expect(screen.getByText('2 people have this in their cart')).toBeInTheDocument();
  });

  it('says "1 heart" and "1 person", and leaves out a 0', async () => {
    answer = { ok: true, hearts: 1, carts: 1 };
    const { unmount } = draw(listingOf());
    expect(await screen.findByText('1 heart')).toBeInTheDocument();
    expect(screen.getByText('1 person has this in their cart')).toBeInTheDocument();
    unmount();

    answer = { ok: true, hearts: 1, carts: 0 };
    draw(listingOf());
    expect(await screen.findByText('1 heart')).toBeInTheDocument();
    expect(screen.queryByText(/in their cart/)).toBeNull();
  });

  it('shows nothing at 0, or while the totals aren’t known', async () => {
    answer = { ok: true, hearts: null, carts: null };
    draw(listingOf());
    await waitFor(() => expect(calls()).toHaveLength(1));
    expect(screen.queryByTestId('interest-counts')).toBeNull();
  });

  it('no cart line on a sold item, and nothing at all on a closed one', async () => {
    answer = { ok: true, hearts: 3, carts: 2 };
    const { unmount } = draw(listingOf({ quantity: 0 }));
    expect(await screen.findByText('3 hearts')).toBeInTheDocument();
    expect(screen.queryByText(/in their cart/)).toBeNull();
    unmount();

    window.fetch.mockClear();
    draw(listingOf({ state: 'closed' }));
    expect(calls()).toHaveLength(0);
  });

  it('follows the visitor’s own heart, both ways', async () => {
    answer = { ok: true, hearts: 1, carts: 0 };
    draw(listingOf());
    expect(await screen.findByText('1 heart')).toBeInTheDocument();
    answer = { ok: true, hearts: 2, carts: 0 };
    await act(() => announceInterestChange());
    expect(await screen.findByText('2 hearts')).toBeInTheDocument();
    answer = { ok: true, hearts: 0, carts: 0 };
    await act(() => announceInterestChange());
    await waitFor(() => expect(screen.queryByTestId('interest-counts')).toBeNull());
  });
});
