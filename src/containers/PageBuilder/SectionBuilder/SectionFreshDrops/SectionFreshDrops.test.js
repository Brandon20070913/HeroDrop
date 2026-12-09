import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { createListing } from '../../../../util/testData';
import { updatedEntities } from '../../../../util/data';
import { types as sdkTypes } from '../../../../util/sdkLoader';

import { loadPicks } from '../SectionPickedForYou/pickedForYou';
import SectionFreshDrops from './SectionFreshDrops';

// The "Picked for you" search is tested in pickedForYou.test.js. Here it answers what each test
// needs: by default the picks a new visitor gets (new listings, which would repeat this row).
jest.mock('../SectionPickedForYou/pickedForYou', () => ({
  ...jest.requireActual('../SectionPickedForYou/pickedForYou'),
  loadPicks: jest.fn(),
}));

const { UUID } = sdkTypes;
const { screen, within, waitFor, userEvent } = testingLibrary;
const answer = result => () => () => Promise.resolve(result);

const NOW = Date.parse('2026-12-07T20:00:00Z');
const HOUR = 60 * 60 * 1000;

const image = id => ({
  id: new UUID(id),
  type: 'image',
  attributes: {
    variants: {
      'listing-card': { name: 'listing-card', width: 400, height: 400, url: `https://x/${id}` },
      'listing-card-2x': {
        name: 'listing-card-2x',
        width: 800,
        height: 800,
        url: `https://x/${id}2`,
      },
    },
  },
});

const listingWithPhoto = (id, hoursAgo) => ({
  ...createListing(id, {
    title: `Listing ${id}`,
    createdAt: new Date(NOW - hoursAgo * HOUR),
  }),
  relationships: { images: { data: [{ id: new UUID(`img-${id}`), type: 'image' }] } },
});

// The store as the page has it once the Fresh Drops listings are loaded
const stateWith = listings => ({
  LandingPage: {
    freshDropIds: listings.map(l => l.id),
    freshDropsFetched: true,
    freshDropsInProgress: false,
    freshDropsError: null,
    freshDropsAt: NOW,
  },
  marketplaceData: {
    entities: updatedEntities(
      {},
      { data: listings, included: listings.map(l => image(`img-${l.id.uuid}`)) }
    ),
  },
});

describe('SectionFreshDrops', () => {
  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    loadPicks.mockImplementation(answer({ kind: 'trending', ids: [] }));
  });
  afterEach(() => {
    jest.restoreAllMocks();
    loadPicks.mockReset();
  });

  it('shows a big tile for each listing, with its age, title, price and heart', () => {
    const listings = ['a', 'b', 'c', 'd', 'e'].map((id, i) => listingWithPhoto(id, i + 2));
    render(<SectionFreshDrops sectionId="fresh-drops" />, { initialState: stateWith(listings) });

    const section = screen.getByRole('region', { name: 'HeroDrop.homeSections.freshDrops.title' });
    const tiles = within(section).getAllByRole('listitem');
    expect(tiles).toHaveLength(5);

    const first = tiles[0];
    expect(within(first).getByText('Listing a')).toBeInTheDocument();
    expect(
      within(first).getByText('HeroDrop.homeSections.freshDrops.listedAgo')
    ).toBeInTheDocument();
    expect(within(first).getByRole('link')).toHaveAttribute('href', '/l/listing-a/a');
    expect(
      within(first).getByRole('button', { name: 'HeroDrop.favorites.save' })
    ).toBeInTheDocument();

    // No "Got something to sell?" tile with 4 listings or more
    expect(
      screen.queryByText('HeroDrop.homeSections.freshDrops.sellTitle')
    ).not.toBeInTheDocument();

    // SEE ALL opens the search page, newest first
    expect(
      screen.getByRole('link', { name: 'HeroDrop.homeSections.freshDrops.seeAllLabel' })
    ).toHaveAttribute('href', '/s?sort=createdAt');
  });

  it('adds a "Got something to sell?" tile when there are fewer than 4 listings', () => {
    const listings = [listingWithPhoto('a', 1), listingWithPhoto('b', 2)];
    render(<SectionFreshDrops sectionId="fresh-drops" />, { initialState: stateWith(listings) });

    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    const sell = screen.getByText('HeroDrop.homeSections.freshDrops.sellTitle').closest('a');
    expect(sell).toHaveAttribute('href', '/l/new');
  });

  it('with no listings at all, still offers to list one', () => {
    render(<SectionFreshDrops sectionId="fresh-drops" />, { initialState: stateWith([]) });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('HeroDrop.homeSections.freshDrops.sellTitle')).toBeInTheDocument();
  });

  it('draws nothing while the listings have not loaded', () => {
    const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
      initialState: { LandingPage: { freshDropIds: [], freshDropsFetched: false } },
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('has real buttons with names for the arrows', () => {
    // A row wider than the page column, as with 5 tiles on a computer
    jest.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(2000);
    jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
    const listings = ['a', 'b', 'c', 'd', 'e'].map((id, i) => listingWithPhoto(id, i));
    render(<SectionFreshDrops sectionId="fresh-drops" />, { initialState: stateWith(listings) });
    expect(
      screen.getByRole('button', { name: 'HeroDrop.homeSections.carousel.back' })
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'HeroDrop.homeSections.carousel.forward' })
    ).toHaveAttribute('aria-controls', 'fresh-drops-row');
  });

  it('a new visitor gets no tabs: their picks would be new listings, like this row', async () => {
    const listings = ['a', 'b', 'c', 'd', 'e'].map((id, i) => listingWithPhoto(id, i + 2));
    loadPicks.mockImplementation(answer({ kind: 'trending', ids: listings.map(l => l.id) }));
    render(<SectionFreshDrops sectionId="fresh-drops" />, { initialState: stateWith(listings) });

    await waitFor(() => expect(loadPicks).toHaveBeenCalled());
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it('a visitor with hearts gets a "Picked for you" tab that shows their picks', async () => {
    const fresh = ['a', 'b', 'c', 'd'].map((id, i) => listingWithPhoto(id, i + 2));
    const picks = ['p1', 'p2', 'p3', 'p4'].map((id, i) => listingWithPhoto(id, i + 30));
    const state = stateWith([...fresh, ...picks]);
    state.LandingPage.freshDropIds = fresh.map(l => l.id);
    loadPicks.mockImplementation(
      answer({ kind: 'hearts', title: 'Iron statue', ids: picks.map(l => l.id) })
    );
    render(<SectionFreshDrops sectionId="fresh-drops" />, { initialState: state });

    const pickedTab = await screen.findByRole('tab', {
      name: 'HeroDrop.homeSections.pickedForYou.title',
    });
    const freshTab = screen.getByRole('tab', { name: 'HeroDrop.homeSections.freshDrops.tab' });
    expect(freshTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Listing a')).toBeInTheDocument();

    await userEvent.click(pickedTab);
    expect(pickedTab).toHaveAttribute('aria-selected', 'true');
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('aria-labelledby', 'fresh-drops-tab-picked');
    expect(within(panel).getAllByRole('listitem')).toHaveLength(4);
    expect(within(panel).getByText('Listing p1')).toBeInTheDocument();
    expect(screen.queryByText('Listing a')).not.toBeInTheDocument();
    expect(screen.getByText('HeroDrop.homeSections.pickedForYou.because')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'HeroDrop.homeSections.pickedForYou.seeAllLabel' })
    ).toBeInTheDocument();

    // The arrow keys move between the tabs
    await userEvent.keyboard('{ArrowLeft}');
    expect(freshTab).toHaveAttribute('aria-selected', 'true');
    expect(freshTab).toHaveFocus();
  });

  it('gives no tab for fewer hearted picks than the minimum', async () => {
    const fresh = ['a', 'b', 'c', 'd'].map((id, i) => listingWithPhoto(id, i + 2));
    const picks = ['p1', 'p2'].map((id, i) => listingWithPhoto(id, i + 30));
    const state = stateWith([...fresh, ...picks]);
    state.LandingPage.freshDropIds = fresh.map(l => l.id);
    loadPicks.mockImplementation(answer({ kind: 'viewed', ids: picks.map(l => l.id) }));
    render(<SectionFreshDrops sectionId="fresh-drops" />, { initialState: state });

    await waitFor(() => expect(loadPicks).toHaveBeenCalled());
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });
});
