import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { createListing } from '../../../../util/testData';
import { updatedEntities } from '../../../../util/data';
import { types as sdkTypes } from '../../../../util/sdkLoader';

import { useSoldItems } from '../../../../util/capeswapPriceCheck';
import { soldPageOf } from '../../../../util/capeswapPriceCheckCore';
import { freshDropsOf } from '../../../LandingPage/LandingPage.duck';
import { getPlaceholderTintIndex } from '../../../../util/heroDropListing';
import { loadPicks } from '../SectionPickedForYou/pickedForYou';
import SectionFreshDrops from './SectionFreshDrops';

// The sold items come from this site's server (tested in capeswapPriceCheck.test.js). Here
// each test says what the server answered.
jest.mock('../../../../util/capeswapPriceCheck', () => ({
  ...jest.requireActual('../../../../util/capeswapPriceCheck'),
  useSoldItems: jest.fn(),
}));

// The "Picked for you" search is tested in pickedForYou.test.js. Here it answers what each test
// needs: by default the picks a new visitor gets (new listings, which would repeat this row).
jest.mock('../SectionPickedForYou/pickedForYou', () => ({
  ...jest.requireActual('../SectionPickedForYou/pickedForYou'),
  loadPicks: jest.fn(),
}));

const { UUID } = sdkTypes;
const { screen, within, waitFor, userEvent, fireEvent } = testingLibrary;

const PRICE_CHECK_ON = { capeswapBuying: { switches: { buyerPriceCheck: true } } };
// What the server answers when nothing has sold
const SOLD_NONE = { loading: false, failed: false, items: [], page: 1, pages: 1, total: 0 };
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
// A live listing made without a photo (as through the Integration API)
const listingWithoutPhoto = (id, hoursAgo) => ({
  ...createListing(id, {
    title: `Listing ${id}`,
    createdAt: new Date(NOW - hoursAgo * HOUR),
  }),
  relationships: { images: { data: [] } },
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
    useSoldItems.mockReturnValue(SOLD_NONE);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    loadPicks.mockReset();
    useSoldItems.mockReset();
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
    expect(within(first).getByRole('button', { name: 'HeroDrop.hearts.save' })).toBeInTheDocument();

    // No "Be the first to list one" card with 4 listings or more
    expect(
      screen.queryByText('HeroDrop.homeSections.freshDrops.sellTitle')
    ).not.toBeInTheDocument();

    // SEE ALL opens the search page, newest first
    expect(
      screen.getByRole('link', { name: 'HeroDrop.homeSections.freshDrops.seeAllLabel' })
    ).toHaveAttribute('href', '/s?sort=createdAt');
  });

  it('adds ONE "Be the first to list one" card to a short row, never more (pre-launch fix 2)', () => {
    const listings = [listingWithPhoto('a', 1), listingWithPhoto('b', 2)];
    const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
      initialState: stateWith(listings),
    });

    // 2 listings and 1 card. Price Check is off here, so no sold items are asked for.
    expect(container.querySelectorAll('#fresh-drops-row > li')).toHaveLength(3);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    const cards = screen.getAllByText('HeroDrop.homeSections.freshDrops.sellTitle', {
      ignore: false,
    });
    expect(cards).toHaveLength(1);
    expect(cards[0].closest('a')).toHaveAttribute('href', '/l/new');
    expect(cards[0].closest('a')).not.toHaveAttribute('tabindex');
    expect(cards[0].closest('a')).not.toHaveAttribute('aria-hidden');
    expect(screen.getAllByRole('link', { name: /sellTitle/ })).toHaveLength(1);
    expect(useSoldItems).toHaveBeenLastCalledWith(null);
    expect(screen.queryByTestId('fresh-drops-sold-tile')).not.toBeInTheDocument();
    expect(screen.queryByTestId('fresh-drops-sold-waiting')).not.toBeInTheDocument();
  });

  it('with no listings at all, still offers to list one, once', () => {
    const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
      initialState: stateWith([]),
    });
    expect(container.querySelectorAll('#fresh-drops-row > li')).toHaveLength(1);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: /sellTitle/ })).toHaveLength(1);
  });

  it('a full row gets no card and asks for no sold items', () => {
    const listings = ['a', 'b', 'c', 'd'].map((id, i) => listingWithPhoto(id, i + 1));
    const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
      initialState: { ...stateWith(listings), ...PRICE_CHECK_ON },
    });
    expect(container.querySelectorAll('#fresh-drops-row > li')).toHaveLength(4);
    expect(screen.queryByText('HeroDrop.homeSections.freshDrops.sellTitle')).toBeNull();
    expect(useSoldItems).toHaveBeenLastCalledWith(null);
  });

  // Pre-launch fix 2: the other empty spots are recently sold items, marked SOLD
  describe('recently sold items in the empty spots', () => {
    const SOLD = [
      {
        title: 'LEGO Icons Toothless 10375',
        category: 'lego-sets',
        universe: 'other',
        facts: { condition: 'new-sealed' },
        amount: 5500,
        soldOn: '2026-12-17',
        photoUrl: 'https://sharetribe.imgix.net/made-up/toothless.jpg',
      },
      {
        title: 'X-Men #1',
        category: 'comics',
        universe: 'marvel',
        facts: {},
        amount: 2000,
        soldOn: '2026-12-14',
        photoUrl: null,
      },
      {
        title: 'Batman cowl',
        category: 'cosplay',
        universe: 'dc',
        facts: {},
        amount: 12050,
        soldOn: '2026-12-10',
        photoUrl: 'https://sharetribe.imgix.net/made-up/cowl.jpg',
      },
    ];
    const answerSold = items =>
      useSoldItems.mockReturnValue({ ...SOLD_NONE, items, total: items.length });
    const rowOf = container => Array.from(container.querySelectorAll('#fresh-drops-row > li'));

    it('an empty store shows the three sold items there are, then one card, in that order', () => {
      answerSold(SOLD);
      const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: { ...stateWith([]), ...PRICE_CHECK_ON },
      });
      // All four spots are asked for (round 2, fix 3); three sold items leave the row short
      expect(useSoldItems).toHaveBeenLastCalledWith({
        limit: '4',
        skipListings: '',
        onePerListing: '1',
      });
      const row = rowOf(container);
      expect(row).toHaveLength(4);
      const tiles = screen.getAllByTestId('fresh-drops-sold-tile');
      expect(tiles).toHaveLength(3);
      expect(within(row[0]).getByText('LEGO Icons Toothless 10375')).toBeInTheDocument();
      expect(within(row[1]).getByText('X-Men #1')).toBeInTheDocument();
      expect(within(row[2]).getByText('Batman cowl')).toBeInTheDocument();
      expect(within(row[3]).getByRole('link', { name: /sellTitle/ })).toBeInTheDocument();
      expect(screen.getAllByText('HeroDrop.homeSections.freshDrops.sellTitle')).toHaveLength(1);
    });

    it('marks each one SOLD and says what it sold for', () => {
      answerSold(SOLD);
      render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: { ...stateWith([]), ...PRICE_CHECK_ON },
      });
      const [first] = screen.getAllByTestId('fresh-drops-sold-tile');
      expect(within(first).getByText('HeroDrop.priceCheck.sold.tag')).toBeInTheDocument();
      expect(within(first).getByText('HeroDrop.priceCheck.sold.cardPrice')).toBeInTheDocument();
      expect(
        within(first).getByRole('img', { name: 'LEGO Icons Toothless 10375' })
      ).toHaveAttribute('src', 'https://sharetribe.imgix.net/made-up/toothless.jpg');
    });

    it('a sold item is not for sale: no link, no heart, nothing to press', () => {
      answerSold(SOLD);
      render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: { ...stateWith([]), ...PRICE_CHECK_ON },
      });
      screen.getAllByTestId('fresh-drops-sold-tile').forEach(tile => {
        expect(within(tile).queryByRole('link')).toBeNull();
        expect(within(tile).queryByRole('button')).toBeNull();
      });
    });

    it('shows the "No image" tile for an item without a photo, or with one that does not load', () => {
      answerSold(SOLD);
      render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: { ...stateWith([]), ...PRICE_CHECK_ON },
      });
      const [first, second] = screen.getAllByTestId('fresh-drops-sold-tile');
      expect(within(second).queryByRole('img')).toBeNull();
      expect(within(second).getByText('ResponsiveImage.noImage')).toBeInTheDocument();
      expect(within(second).getByText('X-Men #1')).toBeInTheDocument();
      fireEvent.error(within(first).getByRole('img'));
      expect(within(first).queryByRole('img')).toBeNull();
      expect(within(first).getByText('ResponsiveImage.noImage')).toBeInTheDocument();
      expect(within(first).getByText('LEGO Icons Toothless 10375')).toBeInTheDocument();
    });

    it('comes after the listings and fills only the spots that are left', () => {
      answerSold(SOLD.slice(0, 1));
      const listings = [listingWithPhoto('a', 1), listingWithPhoto('b', 2)];
      const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: { ...stateWith(listings), ...PRICE_CHECK_ON },
      });
      // 2 listings leave 2 spots: the server has one sold item, so the card takes the other.
      // The listings on the row are never sent back as sold items.
      expect(useSoldItems).toHaveBeenLastCalledWith({
        limit: '2',
        skipListings: 'a,b',
        onePerListing: '1',
      });
      const row = rowOf(container);
      expect(row).toHaveLength(4);
      expect(within(row[0]).getByRole('link', { name: /Listing a/ })).toBeInTheDocument();
      expect(within(row[1]).getByRole('link', { name: /Listing b/ })).toBeInTheDocument();
      expect(within(row[2]).getByTestId('fresh-drops-sold-tile')).toBeInTheDocument();
      expect(within(row[3]).getByRole('link', { name: /sellTitle/ })).toBeInTheDocument();
    });

    it('never shows more sold items than spots, whatever the server sends', () => {
      answerSold(SOLD);
      const listings = [listingWithPhoto('a', 1), listingWithPhoto('b', 2)];
      const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: { ...stateWith(listings), ...PRICE_CHECK_ON },
      });
      // A full row: two sold items, and no card
      expect(rowOf(container)).toHaveLength(4);
      expect(screen.getAllByTestId('fresh-drops-sold-tile')).toHaveLength(2);
      expect(screen.queryByText('HeroDrop.homeSections.freshDrops.sellTitle')).toBeNull();
    });

    it('with four sold items an empty store is full, and gets no card', () => {
      answerSold([...SOLD, { ...SOLD[0], title: 'Fourth sold item' }]);
      const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: { ...stateWith([]), ...PRICE_CHECK_ON },
      });
      expect(rowOf(container)).toHaveLength(4);
      expect(screen.getAllByTestId('fresh-drops-sold-tile')).toHaveLength(4);
      expect(screen.queryByText('HeroDrop.homeSections.freshDrops.sellTitle')).toBeNull();
    });

    it('with fewer sold items than spots the row is shorter, with still one card', () => {
      answerSold(SOLD.slice(0, 2));
      const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: { ...stateWith([]), ...PRICE_CHECK_ON },
      });
      expect(rowOf(container)).toHaveLength(3);
      expect(screen.getAllByText('HeroDrop.homeSections.freshDrops.sellTitle')).toHaveLength(1);
    });

    it('holds the spots with gray tiles while the sold items load, unseen by a screen reader', () => {
      useSoldItems.mockReturnValue({ ...SOLD_NONE, loading: true });
      const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: { ...stateWith([]), ...PRICE_CHECK_ON },
      });
      const row = rowOf(container);
      expect(row).toHaveLength(4);
      const waiting = screen.getAllByTestId('fresh-drops-sold-waiting');
      expect(waiting).toHaveLength(4);
      waiting.forEach(spot => expect(spot).toHaveAttribute('aria-hidden', 'true'));
      // Whether the card is needed is known once they arrive (round 2, fix 3)
      expect(screen.queryByText('HeroDrop.homeSections.freshDrops.sellTitle')).toBeNull();
      expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    });

    it('shows just the card when no item has sold yet, or the sold items can not be read', () => {
      answerSold([]);
      const none = render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: { ...stateWith([]), ...PRICE_CHECK_ON },
      });
      expect(rowOf(none.container)).toHaveLength(1);
      none.unmount();

      useSoldItems.mockReturnValue({ ...SOLD_NONE, failed: true, items: SOLD });
      const failed = render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: { ...stateWith([]), ...PRICE_CHECK_ON },
      });
      expect(rowOf(failed.container)).toHaveLength(1);
      expect(screen.queryByTestId('fresh-drops-sold-tile')).toBeNull();
      expect(screen.getAllByRole('link', { name: /sellTitle/ })).toHaveLength(1);
    });

    it('asks for no sold items while Price Check is off', () => {
      answerSold(SOLD);
      const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: stateWith([]),
      });
      expect(useSoldItems).toHaveBeenLastCalledWith(null);
      expect(rowOf(container)).toHaveLength(1);
      expect(screen.queryByTestId('fresh-drops-sold-tile')).toBeNull();
    });

    it('asks for no sold items while the visitor has Family Mode on', () => {
      answerSold(SOLD);
      const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: {
          ...stateWith([]),
          ...PRICE_CHECK_ON,
          capeswapFirsts: { switches: { familyMode: true }, familyMode: true },
        },
      });
      expect(useSoldItems).toHaveBeenLastCalledWith(null);
      expect(rowOf(container)).toHaveLength(1);
      expect(screen.queryByTestId('fresh-drops-sold-tile')).toBeNull();
    });

    it('asks this site’s server for just the spots it has, and fills them when they arrive', async () => {
      const { useSoldItems: realUseSoldItems } = jest.requireActual(
        '../../../../util/capeswapPriceCheck'
      );
      useSoldItems.mockImplementation(realUseSoldItems);
      const realFetch = window.fetch;
      window.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              ok: true,
              available: true,
              items: SOLD,
              page: 1,
              pages: 1,
              total: 3,
            }),
        })
      );
      try {
        const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
          initialState: { ...stateWith([listingWithPhoto('a', 1)]), ...PRICE_CHECK_ON },
        });
        // One listing: three spots wait
        expect(screen.getAllByTestId('fresh-drops-sold-waiting')).toHaveLength(3);
        expect(await screen.findByText('LEGO Icons Toothless 10375')).toBeInTheDocument();
        expect(window.fetch).toHaveBeenCalledTimes(1);
        const asked = window.fetch.mock.calls[0][0];
        expect(asked).toContain(
          '/api/capeswap/price-check/sold?limit=3&skipListings=a&onePerListing=1'
        );
        expect(screen.queryByTestId('fresh-drops-sold-waiting')).toBeNull();
        expect(screen.getAllByTestId('fresh-drops-sold-tile')).toHaveLength(3);
        expect(rowOf(container)).toHaveLength(4);
        expect(screen.queryByText('HeroDrop.homeSections.freshDrops.sellTitle')).toBeNull();
      } finally {
        window.fetch = realFetch;
      }
    });

    it('asks for nothing before the listings have loaded', () => {
      answerSold(SOLD);
      const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: {
          LandingPage: { freshDropIds: [], freshDropsFetched: false },
          ...PRICE_CHECK_ON,
        },
      });
      expect(useSoldItems).toHaveBeenLastCalledWith(null);
      expect(container).toBeEmptyDOMElement();
    });
  });

  // Round 2, fix 3: every live listing shows first, also one without a photo; sold items only
  // fill a short row, never repeat a live listing, and the card comes last when still short
  describe('every live listing first (round 2, fix 3)', () => {
    // The owner's store on Dec 18: X-Men #1 with photos, two TEST comics made without one
    const XMEN = '6b17c842-2751-4ba1-bb8b-290b0a5f5a96';
    const COMIC_A = '6b24ec1e-cb92-49ec-abae-48020d0d8592';
    const COMIC_B = '6b24ec22-6d2c-4d5b-be1b-1be1d8880978';
    const FIGURE = '6b1f0000-0000-4000-8000-000000000001';
    const SOLD_FIGURE = {
      title: 'TEST OVERNIGHT FIGURE',
      category: 'figures',
      universe: 'marvel',
      facts: {},
      amount: 2600,
      soldOn: '2026-12-06',
      photoUrl: null,
    };
    const rowOf = container => Array.from(container.querySelectorAll('#fresh-drops-row > li'));
    const titled = (listing, title) => ({
      ...listing,
      attributes: { ...listing.attributes, title },
    });
    // The search answer, newest first, with the photos joined as LandingPage.duck.js gets it
    const searchAnswer = () => [
      titled(listingWithoutPhoto(COMIC_B, 1), 'TEST Offer check comic B'),
      titled(listingWithoutPhoto(COMIC_A, 2), 'TEST Offer check comic A'),
      titled(listingWithPhoto(XMEN, 72), 'X-Men #1'),
    ];
    // What the page keeps: the IDs freshDropsOf picks from the search answer
    const shelfOf = listings => {
      const joined = listings.map(l => ({ ...l, images: l.relationships.images.data }));
      const kept = freshDropsOf(joined, 12).map(l => l.id.uuid);
      return kept.map(id => listings.find(l => l.id.uuid === id));
    };

    it('keeps listings without a photo, and leaves out collection items only', () => {
      const collectionItem = createListing('collection-1', {
        publicData: { listingType: 'capeswap-collection' },
      });
      const joined = [...searchAnswer(), collectionItem].map(l => ({
        ...l,
        images: l.relationships?.images?.data || [],
      }));
      expect(freshDropsOf(joined, 12).map(l => l.id.uuid)).toEqual([COMIC_B, COMIC_A, XMEN]);
    });

    it('3 live listings, 2 without a photo, come first, newest first, then 1 sold item and no card', () => {
      useSoldItems.mockReturnValue({ ...SOLD_NONE, items: [SOLD_FIGURE, SOLD_FIGURE], total: 2 });
      const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: { ...stateWith(shelfOf(searchAnswer())), ...PRICE_CHECK_ON },
      });
      const row = rowOf(container);
      expect(row).toHaveLength(4);
      expect(within(row[0]).getByRole('link')).toHaveTextContent('TEST Offer check comic B');
      expect(within(row[1]).getByRole('link')).toHaveTextContent('TEST Offer check comic A');
      expect(within(row[2]).getByRole('link')).toHaveTextContent('X-Men #1');
      expect(within(row[3]).getByTestId('fresh-drops-sold-tile')).toBeInTheDocument();
      expect(screen.getAllByTestId('fresh-drops-sold-tile')).toHaveLength(1);
      expect(screen.queryByText('HeroDrop.homeSections.freshDrops.sellTitle')).toBeNull();
      // One spot is asked for, and the three live listings are left out of the answer
      expect(useSoldItems).toHaveBeenLastCalledWith({
        limit: '1',
        skipListings: `${COMIC_B},${COMIC_A},${XMEN}`,
        onePerListing: '1',
      });
    });

    it('1 live listing and 1 sold item: the listing, the sold item, then one card', () => {
      useSoldItems.mockReturnValue({ ...SOLD_NONE, items: [SOLD_FIGURE], total: 1 });
      const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: { ...stateWith([listingWithPhoto('a', 1)]), ...PRICE_CHECK_ON },
      });
      const row = rowOf(container);
      expect(row).toHaveLength(3);
      expect(within(row[0]).getByRole('link', { name: /Listing a/ })).toBeInTheDocument();
      expect(within(row[1]).getByTestId('fresh-drops-sold-tile')).toBeInTheDocument();
      expect(within(row[2]).getByRole('link', { name: /sellTitle/ })).toBeInTheDocument();
      expect(screen.getAllByText('HeroDrop.homeSections.freshDrops.sellTitle')).toHaveLength(1);
    });

    it('5 live listings: no sold item is asked for, and there is no card', () => {
      useSoldItems.mockReturnValue({ ...SOLD_NONE, items: [SOLD_FIGURE], total: 1 });
      const listings = ['a', 'b', 'c', 'd', 'e'].map((id, i) => listingWithoutPhoto(id, i + 1));
      const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
        initialState: { ...stateWith(listings), ...PRICE_CHECK_ON },
      });
      expect(useSoldItems).toHaveBeenLastCalledWith(null);
      expect(rowOf(container)).toHaveLength(5);
      expect(screen.queryByTestId('fresh-drops-sold-tile')).toBeNull();
      expect(screen.queryByText('HeroDrop.homeSections.freshDrops.sellTitle')).toBeNull();
    });

    it('a live listing that also sold once shows once, as the live listing', async () => {
      const { useSoldItems: realUseSoldItems } = jest.requireActual(
        '../../../../util/capeswapPriceCheck'
      );
      useSoldItems.mockImplementation(realUseSoldItems);
      // What this site's server holds: comic A was paid for once and still has 2 in stock
      const day = 24 * HOUR;
      const entry = (listingId, title, cents, daysAgo) => ({
        title,
        category: 'comics',
        universe: 'marvel',
        facts: {},
        priceCents: cents,
        soldAt: new Date(NOW - daysAgo * day).toISOString(),
        paidAt: new Date(NOW - daysAgo * day).toISOString(),
        photo: null,
        listingId,
      });
      const entries = [
        entry(COMIC_A, 'TEST OFFER CHECK COMIC A', 3600, 1),
        entry(FIGURE, 'TEST OVERNIGHT FIGURE', 2600, 2),
        entry(FIGURE, 'TEST OVERNIGHT FIGURE, sold before', 2500, 3),
      ];
      const realFetch = window.fetch;
      window.fetch = jest.fn(url => {
        const filters = Object.fromEntries(new URL(url, 'http://localhost').searchParams);
        const page = soldPageOf(entries, filters, NOW);
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ ok: true, available: true, ...page }),
        });
      });
      try {
        const live = [
          titled(listingWithoutPhoto(COMIC_A, 2), 'TEST Offer check comic A'),
          titled(listingWithPhoto(XMEN, 72), 'X-Men #1'),
        ];
        const { container } = render(<SectionFreshDrops sectionId="fresh-drops" />, {
          initialState: { ...stateWith(live), ...PRICE_CHECK_ON },
        });
        expect(await screen.findByText('TEST OVERNIGHT FIGURE')).toBeInTheDocument();
        const row = rowOf(container);
        // Comic A once, as a link to buy it; the figure once, though it sold twice; the card
        expect(row).toHaveLength(4);
        expect(within(row[0]).getByRole('link')).toHaveTextContent('TEST Offer check comic A');
        expect(within(row[1]).getByRole('link')).toHaveTextContent('X-Men #1');
        expect(within(row[2]).getByTestId('fresh-drops-sold-tile')).toHaveTextContent(
          'TEST OVERNIGHT FIGURE'
        );
        expect(within(row[3]).getByRole('link', { name: /sellTitle/ })).toBeInTheDocument();
        expect(screen.queryByText('TEST OFFER CHECK COMIC A')).toBeNull();
        expect(screen.queryByText('TEST OVERNIGHT FIGURE, sold before')).toBeNull();
        expect(screen.getAllByTestId('fresh-drops-sold-tile')).toHaveLength(1);
      } finally {
        window.fetch = realFetch;
      }
    });

    it('a listing without a photo shows the "No image" tile', () => {
      const listings = [
        listingWithoutPhoto(COMIC_A, 1),
        ...['b', 'c', 'd'].map((id, i) => listingWithPhoto(id, i + 2)),
      ];
      render(<SectionFreshDrops sectionId="fresh-drops" />, { initialState: stateWith(listings) });
      const link = screen.getByRole('link', { name: new RegExp(`Listing ${COMIC_A}`) });
      expect(link).toHaveAttribute('href', `/l/listing-${COMIC_A}/${COMIC_A}`);
      expect(link.querySelector('img')).toBeNull();
      // The "No image" tile, over the tint the search page's card picks for this listing
      const tints = ['tintBlue', 'tintRed', 'tintYellow', 'tintPurple'];
      const photo = link.querySelector('.photo');
      expect(photo).toHaveClass(tints[getPlaceholderTintIndex(COMIC_A)]);
      expect(within(photo).getByText('ResponsiveImage.noImage')).toBeInTheDocument();
      // Its age, price and heart are there as on any tile
      expect(
        within(link).getByText('HeroDrop.homeSections.freshDrops.listedAgo')
      ).toBeInTheDocument();
      expect(link.parentElement.querySelector('button')).toBeInTheDocument();
      // A listing with a photo still shows it
      expect(screen.getByRole('link', { name: /Listing b/ }).querySelector('img')).toHaveAttribute(
        'srcset',
        expect.stringContaining('https://x/img-b')
      );
    });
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
