import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { createListing } from '../../../util/testData';
import { types as sdkTypes } from '../../../util/sdkLoader';
import { useAiFeatures } from '../../../util/capeswapAi';
import { getJson } from '../../../util/capeswapOneTap';
import { fetchMatchListings } from '../../../util/capeswapClosestMatches';

import ClosestMatches, { ClosestMatchesLink } from './ClosestMatches';

jest.mock('../../../util/capeswapAi', () => ({
  ...jest.requireActual('../../../util/capeswapAi'),
  useAiFeatures: jest.fn(),
}));
jest.mock('../../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../../util/capeswapOneTap'),
  getJson: jest.fn(),
}));
jest.mock('../../../util/capeswapClosestMatches', () => ({
  ...jest.requireActual('../../../util/capeswapClosestMatches'),
  fetchMatchListings: jest.fn(),
}));

const { screen, waitFor } = testingLibrary;
const { UUID } = sdkTypes;

const sold = {
  id: new UUID('sold-1'),
  attributes: {
    state: 'published',
    title: 'Hot Toys Iron Man Mark 85',
    publicData: { categoryLevel1: 'action-figures', universe: 'marvel' },
  },
  currentStock: { attributes: { quantity: 0 } },
};
const match = createListing('match-1', { title: 'Hot Toys Iron Man Mark 50' });
const initialState = {
  marketplaceData: { entities: { listing: { 'match-1': match } } },
};

describe('Sold out? Closest matches', () => {
  it('shows the closest live listings, with why each one is there', async () => {
    useAiFeatures.mockReturnValue({ closestMatches: true });
    getJson.mockResolvedValue({ ok: true, matches: [{ id: 'match-1', why: 'itemNumber' }] });
    fetchMatchListings.mockImplementation(ids => () => Promise.resolve(ids));
    render(<ClosestMatches listing={sold} isOwnListing={false} config={{}} />, { initialState });
    expect(screen.getByText('HeroDrop.closestMatches.intro.sold')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText('HeroDrop.closestMatches.why.itemNumber')).toBeInTheDocument()
    );
    expect(getJson).toHaveBeenCalledWith('/api/ai/closest-matches', { listingId: 'sold-1' });
  });

  it('still offers more of the same kind when nothing matched or the server is away', async () => {
    useAiFeatures.mockReturnValue({ closestMatches: true });
    getJson.mockResolvedValue({ ok: false, error: 'failed' });
    fetchMatchListings.mockImplementation(() => () => Promise.resolve([]));
    render(<ClosestMatches listing={sold} isOwnListing={false} config={{}} />);
    const more = screen.getByText('HeroDrop.closestMatches.more');
    expect(more.closest('a').getAttribute('href')).toContain('pub_universe=marvel');
    expect(more.closest('a').getAttribute('href')).toContain('pub_categoryLevel1=action-figures');
  });

  it('shows nothing on a listing still for sale, on your own listing, or with the switch off', () => {
    useAiFeatures.mockReturnValue({ closestMatches: true });
    const live = { ...sold, currentStock: { attributes: { quantity: 1 } } };
    render(<ClosestMatches listing={live} isOwnListing={false} config={{}} />);
    render(<ClosestMatches listing={sold} isOwnListing config={{}} />);
    render(<ClosestMatchesLink listing={live} isOwnListing={false} />);
    useAiFeatures.mockReturnValue({ closestMatches: false });
    render(<ClosestMatches listing={sold} isOwnListing={false} config={{}} />);
    expect(screen.queryByText('HeroDrop.closestMatches.title')).toBe(null);
    expect(screen.queryByText('HeroDrop.closestMatches.jump')).toBe(null);
    expect(getJson).not.toHaveBeenCalled();
  });

  // User friction #22: with the switch off, a sold item's page still has a way on
  it('with the switch off, links a sold listing to more of the same kind', () => {
    useAiFeatures.mockReturnValue({ closestMatches: false });
    render(<ClosestMatchesLink listing={sold} isOwnListing={false} />);
    const more = screen.getByText('HeroDrop.closestMatches.more');
    expect(more.closest('a').getAttribute('href')).toContain('pub_universe=marvel');
    expect(screen.queryByText('HeroDrop.closestMatches.jump')).toBe(null);

    // Not on a listing still for sale, nor on your own
    const live = { ...sold, currentStock: { attributes: { quantity: 1 } } };
    render(<ClosestMatchesLink listing={live} isOwnListing={false} />);
    render(<ClosestMatchesLink listing={sold} isOwnListing />);
    expect(screen.getAllByText('HeroDrop.closestMatches.more')).toHaveLength(1);
  });
});
