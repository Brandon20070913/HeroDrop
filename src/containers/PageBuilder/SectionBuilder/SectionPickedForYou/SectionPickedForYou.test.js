import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { createListing, createUser } from '../../../../util/testData';
import { updatedEntities } from '../../../../util/data';

import { loadPicks } from './pickedForYou';
import SectionPickedForYou from './SectionPickedForYou';

// The search itself is tested in pickedForYou.test.js. Here it answers what each test needs.
jest.mock('./pickedForYou', () => ({
  ...jest.requireActual('./pickedForYou'),
  loadPicks: jest.fn(),
}));

const { screen, within, waitFor } = testingLibrary;

const listings = [...Array(5).keys()].map(i => ({
  ...createListing(`pick-${i}`, { title: `Pick ${i}`, publicData: {} }),
  relationships: { author: { data: { id: { uuid: 'seller' }, type: 'user' } } },
}));
const seller = createUser('seller', { profile: { displayName: 'vaultkid', abbreviatedName: 'V' } });

const signedOutState = () => ({
  auth: { isAuthenticated: false },
  marketplaceData: {
    entities: updatedEntities({}, { data: listings, included: [seller] }),
  },
});

const answer = result => () => () => Promise.resolve(result);

describe('SectionPickedForYou', () => {
  afterEach(() => {
    loadPicks.mockReset();
    window.localStorage.clear();
  });

  it('shows gray cards while it looks, then the picks with the reason', async () => {
    let resolve;
    loadPicks.mockImplementation(() => () => new Promise(r => (resolve = r)));
    render(<SectionPickedForYou sectionId="picked-for-you" />, {
      initialState: signedOutState(),
    });

    const section = screen.getByRole('region', {
      name: 'HeroDrop.homeSections.pickedForYou.title',
    });
    expect(section).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('status')).toHaveTextContent(
      'HeroDrop.homeSections.pickedForYou.loading'
    );

    resolve({ kind: 'hearts', title: 'Iron statue', ids: listings.map(l => l.id) });
    await waitFor(() => {
      expect(within(section).getAllByRole('listitem')).toHaveLength(5);
    });
    expect(section).toHaveAttribute('aria-busy', 'false');
    expect(screen.getByText('HeroDrop.homeSections.pickedForYou.because')).toBeInTheDocument();

    const card = within(section).getAllByRole('listitem')[0];
    expect(within(card).getByText('Pick 0')).toBeInTheDocument();
    // A listing without a photo gets the "No image" tile (round 2, fix 3)
    expect(within(card).getByText('ResponsiveImage.noImage')).toBeInTheDocument();
    expect(within(card).getByText('@vaultkid')).toBeInTheDocument();
    expect(within(card).getByRole('link')).toHaveAttribute('href', '/l/pick-0/pick-0');
    expect(within(card).getByRole('button', { name: 'HeroDrop.hearts.save' })).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'HeroDrop.homeSections.pickedForYou.seeAllLabel' })
    ).toHaveAttribute('href', '/s?sort=createdAt');
  });

  it('says which kind of picks it shows', async () => {
    loadPicks.mockImplementation(
      answer({ kind: 'trending', title: '', ids: listings.map(l => l.id) })
    );
    render(<SectionPickedForYou />, { initialState: signedOutState() });
    await waitFor(() => {
      expect(screen.getByText('HeroDrop.homeSections.pickedForYou.trending')).toBeInTheDocument();
    });
  });

  it('hides itself with fewer than 4 picks', async () => {
    loadPicks.mockImplementation(
      answer({ kind: 'trending', title: '', ids: listings.slice(0, 3).map(l => l.id) })
    );
    const { container } = render(<SectionPickedForYou />, { initialState: signedOutState() });
    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });

  it('hides itself when nothing was found', async () => {
    loadPicks.mockImplementation(answer({ kind: null, title: '', ids: [] }));
    const { container } = render(<SectionPickedForYou />, { initialState: signedOutState() });
    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });

  it('passes what this browser looked at, and no hearts for a signed-out visitor', async () => {
    const viewed = '00000000-0000-0000-0000-00000000000a';
    window.localStorage.setItem('capeswap.recentlyViewed', JSON.stringify([viewed]));
    loadPicks.mockImplementation(answer({ kind: null, title: '', ids: [] }));
    render(<SectionPickedForYou />, { initialState: signedOutState() });
    await waitFor(() => expect(loadPicks).toHaveBeenCalledTimes(1));
    expect(loadPicks.mock.calls[0][0]).toMatchObject({
      ownUserId: null,
      heartedIds: [],
      viewedIds: [viewed],
    });
  });
});
