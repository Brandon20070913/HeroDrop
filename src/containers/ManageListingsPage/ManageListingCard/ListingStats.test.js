import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';

import ListingStats, { photoRequestTotal, viewsLast30Days } from './ListingStats';

const { screen } = testingLibrary;

const today = new Date().toISOString().slice(0, 10);

const listingOf = (state, metadata = {}) => ({
  id: { uuid: 'listing-1' },
  type: 'ownListing',
  attributes: { state, title: 'Storm figure', publicData: {}, metadata },
});

describe('ListingStats (fix #33)', () => {
  it('adds up views of the last 30 days and photo requests', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');
    expect(viewsLast30Days({ views: { '2026-12-08': 2, '2026-10-01': 9 } }, now)).toBe(2);
    expect(photoRequestTotal({ photoRequests: [{ count: 2 }, { count: 0 }, {}] })).toBe(4);
    expect(photoRequestTotal({})).toBe(0);
  });

  it('shows only numbers that are really counted', () => {
    const listing = listingOf('published', {
      capeswapStats: { views: { [today]: 12 }, aiQuestions: 1 },
    });
    const { unmount } = render(
      <ListingStats listing={listing} counting={true} hearts={3} showQuestions={true} />
    );
    const list = screen.getByRole('list', { name: 'HeroDrop.listingStats.label' });
    expect(list.querySelectorAll('li')).toHaveLength(4);
    unmount();

    // Not counting: no views, no hearts. The AI question already saved still shows.
    render(<ListingStats listing={listing} counting={false} hearts={null} />);
    const items = screen.getByRole('list').querySelectorAll('li');
    expect([...items].map(li => li.textContent)).toEqual([
      'HeroDrop.listingStats.photoRequests',
      'HeroDrop.listingStats.aiQuestions',
    ]);
  });

  it('shows nothing on a draft', () => {
    render(<ListingStats listing={listingOf('draft')} counting={true} hearts={1} />);
    expect(screen.queryByRole('list')).toBeNull();
  });
});
