import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { createListing, createUser } from '../../../util/testData';

import SectionBuilder from './SectionBuilder';

// The grand opening offer as it is on the site, with a last day far away so these tests
// do not expire.
jest.mock('../../../config/heroDropPromo', () => ({
  on: true,
  code: 'GRANDOPENING',
  percentOff: 10,
  maxDiscountInCents: 2500,
  endDate: '2999-12-31',
  timeZone: 'America/Los_Angeles',
}));

const { screen, within, fireEvent, waitFor } = testingLibrary;

const heroSection = sectionId => ({
  sectionType: 'hero',
  sectionId,
  sectionName: 'Marketplace introduction',
  title: { fieldType: 'heading1', content: 'Console hero title' },
  description: { fieldType: 'paragraph', content: 'Console hero description.' },
  callToAction: { fieldType: 'internalButtonLink', content: 'Shop all', href: '/s' },
  // The owner's picture and white text color are not used by the cream panel
  appearance: { fieldType: 'customAppearance', textColor: 'white', backgroundColor: '#000000' },
});

const bannerSection = extra => ({
  sectionType: 'columns',
  sectionId: 'grand-opening',
  sectionName: 'Banner',
  title: { fieldType: 'heading2', content: 'Console banner title' },
  description: { fieldType: 'paragraph', content: 'Console banner text.' },
  callToAction: { fieldType: 'internalButtonLink', content: 'Shop the opening', href: '/s' },
  appearance: { fieldType: 'defaultAppearance' },
  ...extra,
});

const columnsSection = {
  sectionType: 'columns',
  sectionId: 'why',
  sectionName: 'Why',
  numColumns: 2,
  title: { fieldType: 'heading2', content: 'Console section title.' },
  description: { fieldType: 'paragraph', content: 'Console section description.' },
  callToAction: { fieldType: 'internalButtonLink', content: 'Start selling', href: '/l/new' },
  appearance: { fieldType: 'defaultAppearance' },
  blocks: [
    {
      blockType: 'defaultBlock',
      blockId: 'one',
      title: { fieldType: 'heading3', content: 'Block one' },
      text: { fieldType: 'markdown', content: 'Text of block one.' },
      callToAction: { fieldType: 'internalButtonLink', content: 'Read more', href: '/p/about' },
    },
    {
      blockType: 'defaultBlock',
      blockId: 'two',
      title: { fieldType: 'heading3', content: 'Block two' },
      text: { fieldType: 'markdown', content: 'Text of block two.' },
    },
  ],
};

const tileBlock = (blockId, title, href) => ({
  blockType: 'defaultBlock',
  blockId,
  title: { fieldType: 'heading3', content: title },
  ...(href ? { callToAction: { fieldType: 'internalButtonLink', content: 'Shop', href } } : {}),
});

const tilesSection = blocks => ({
  sectionType: 'columns',
  sectionId: 'tiles',
  sectionName: 'Shop by universe',
  numColumns: 4,
  title: { fieldType: 'heading2', content: 'Shop by universe.' },
  appearance: { fieldType: 'defaultAppearance' },
  blocks,
});

const listingsSection = {
  sectionType: 'listings',
  sectionId: 'new-listings',
  sectionName: 'New listings',
  numColumns: 4,
  listingSelection: 'newest',
  title: { fieldType: 'heading2', content: 'New listings.' },
  description: { fieldType: 'paragraph', content: 'Fresh finds.' },
  callToAction: { fieldType: 'internalButtonLink', content: 'See all', href: '/s' },
  appearance: { fieldType: 'defaultAppearance' },
};

// What the page hands to a listings section: the listings it has loaded for it
const shelfOptions = listings => ({
  // Inside a container the shelf is not lazy loaded, so the test sees it right away
  isInsideContainer: true,
  featuredListings: {
    onFetchFeaturedListings: jest.fn(),
    getListingEntitiesById: () => listings,
    parentPage: 'landingPage',
    featuredListingData: {
      'new-listings': { listingIds: listings.map(l => l.id), fetched: true, inProgress: false },
    },
  },
});

describe('SectionBuilder, HeroDrop looks', () => {
  it('shows the section with the ID "hero" as the cream panel with the Sell card', () => {
    render(<SectionBuilder sections={[heroSection('hero')]} />);

    // The words on the panel are the ones from Console
    expect(
      screen.getByRole('heading', { level: 1, name: 'Console hero title' })
    ).toBeInTheDocument();
    expect(screen.getByText('Console hero description.')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.home.eyebrow')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shop all' })).toHaveAttribute('href', '/s');

    // The yellow card opens the Sell page (signed out; a member's goes to the sell form)
    const sellCard = screen.getByText('HeroDrop.home.sellCard.title').closest('a');
    expect(sellCard).toHaveAttribute('href', '/sell');
    expect(within(sellCard).getByText('HeroDrop.home.sellCard.label')).toBeInTheDocument();
    expect(within(sellCard).getByText('HeroDrop.home.sellCard.text')).toBeInTheDocument();

    // Beside the red pill, the blue link to the new listing page
    expect(screen.getByRole('link', { name: 'HeroDrop.home.startSelling' })).toHaveAttribute(
      'href',
      '/sell'
    );
  });

  it('leaves the blue "Start selling" link out when the hero button is the search form', () => {
    const searchHero = {
      ...heroSection('hero'),
      callToAction: { fieldType: 'search', searchFields: { keywordSearch: true }, content: null },
    };
    render(<SectionBuilder sections={[searchHero]} />);

    expect(screen.getByText('HeroDrop.home.sellCard.title')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.home.startSelling')).not.toBeInTheDocument();
  });

  it('gives a hero section without that ID the shared look, with no Sell card', () => {
    render(<SectionBuilder sections={[heroSection('')]} />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Console hero title' })
    ).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.home.eyebrow')).not.toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.home.sellCard.title')).not.toBeInTheDocument();
  });

  describe('the grand opening block (the section with the ID "grand-opening")', () => {
    const promoSettings = require('../../../config/heroDropPromo');
    const realWords = {
      'HeroDrop.promo.home.title': '{percent}% off your first order.',
      'HeroDrop.promo.home.terms': 'First order only. Max {maxOff} off. Ends {endDate}.',
    };

    beforeEach(() => {
      window.localStorage.clear();
    });

    it('shows the sticker, the headline, the code with a Copy button, "Shop now" and the terms', () => {
      render(<SectionBuilder sections={[bannerSection()]} />);

      expect(screen.getByText('HeroDrop.announcement.label')).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { level: 2, name: 'HeroDrop.promo.home.title' })
      ).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.promo.home.terms')).toBeInTheDocument();
      expect(screen.getByText('GRANDOPENING')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'HeroDrop.promo.home.copy' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'HeroDrop.promo.shopNow' })).toHaveAttribute(
        'href',
        '/s'
      );
    });

    it('writes the percent, the most that comes off and the real last day', () => {
      render(<SectionBuilder sections={[bannerSection()]} />, { messages: realWords });

      expect(
        screen.getByRole('heading', { level: 2, name: '10% off your first order.' })
      ).toBeInTheDocument();
      expect(
        screen.getByText('First order only. Max $25 off. Ends December 31, 2999.')
      ).toBeInTheDocument();
    });

    it('writes its own words: what Console has for that section is not shown', () => {
      render(<SectionBuilder sections={[bannerSection()]} />);

      expect(screen.queryByText('Console banner title')).not.toBeInTheDocument();
      expect(screen.queryByText('Console banner text.')).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Shop the opening' })).not.toBeInTheDocument();
    });

    it('needs nothing from Console: the place alone is enough', () => {
      render(
        <SectionBuilder
          sections={[{ sectionType: 'heroDropGrandOpening', sectionId: 'grand-opening' }]}
        />
      );

      expect(screen.getByText('GRANDOPENING')).toBeInTheDocument();
    });

    it('Copy puts the code on the clipboard, says so, and remembers it for checkout', async () => {
      const writeText = jest.fn(() => Promise.resolve());
      Object.defineProperty(window.navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      });
      render(<SectionBuilder sections={[bannerSection()]} />);

      fireEvent.click(screen.getByRole('button', { name: 'HeroDrop.promo.home.copy' }));

      expect(writeText).toHaveBeenCalledWith('GRANDOPENING');
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'HeroDrop.promo.home.copied' })
        ).toBeInTheDocument()
      );
      expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.promo.home.copiedLong');
      expect(window.localStorage.getItem('heroDropPromoCode')).toEqual('GRANDOPENING|2999-12-31');

      delete window.navigator.clipboard;
    });

    it('still remembers the code when the browser will not let the site copy', () => {
      render(<SectionBuilder sections={[bannerSection()]} />);

      fireEvent.click(screen.getByRole('button', { name: 'HeroDrop.promo.home.copy' }));

      expect(window.localStorage.getItem('heroDropPromoCode')).toEqual('GRANDOPENING|2999-12-31');
      expect(screen.getByRole('button', { name: 'HeroDrop.promo.home.copy' })).toBeInTheDocument();
    });

    it('"Shop now" remembers the code for checkout', () => {
      render(<SectionBuilder sections={[bannerSection()]} />);

      fireEvent.click(screen.getByRole('link', { name: 'HeroDrop.promo.shopNow' }));

      expect(window.localStorage.getItem('heroDropPromoCode')).toEqual('GRANDOPENING|2999-12-31');
    });

    it('draws nothing after the last day', () => {
      const endDate = promoSettings.endDate;
      promoSettings.endDate = '2020-01-31';
      const { container } = render(<SectionBuilder sections={[bannerSection()]} />);
      promoSettings.endDate = endDate;

      expect(container.querySelector('section')).toBeNull();
      expect(container.textContent).not.toMatch(/GRANDOPENING/);
    });

    it('draws nothing while the switch is off', () => {
      promoSettings.on = false;
      const { container } = render(<SectionBuilder sections={[bannerSection()]} />);
      promoSettings.on = true;

      expect(container.querySelector('section')).toBeNull();
    });
  });

  describe('the news slider (the section with the ID "news")', () => {
    const newsSection = blocks => ({
      sectionType: 'carousel',
      sectionId: 'news',
      sectionName: 'News',
      numColumns: 1,
      title: { fieldType: 'heading2', content: 'Console news title' },
      appearance: { fieldType: 'defaultAppearance' },
      blocks,
    });
    const slides = () => [...document.querySelectorAll('[aria-roledescription="slide"]')];

    it('shows each block of the section as one slide', () => {
      const blocks = [
        {
          blockType: 'defaultBlock',
          blockId: 'drop',
          title: { fieldType: 'heading3', content: 'Friday drop.' },
          text: { fieldType: 'markdown', content: 'Fifty new listings at noon.' },
          callToAction: { fieldType: 'internalButtonLink', content: 'See the drop', href: '/s' },
        },
        {
          blockType: 'defaultBlock',
          blockId: 'guide',
          title: { fieldType: 'heading3', content: 'Packing guide.' },
        },
      ];
      render(<SectionBuilder sections={[newsSection(blocks)]} />);

      const slider = screen.getByRole('region', { name: 'HeroDrop.news.label' });
      expect(slider).toHaveAttribute('id', 'news');
      // The site's own first slide (what CapeSwap is), then the two blocks
      expect(slides()).toHaveLength(3);
      const drop = slides()[1];
      expect(within(drop).getByText('Friday drop.')).toBeInTheDocument();
      expect(within(drop).getByText('Fifty new listings at noon.')).toBeInTheDocument();
      expect(within(drop).getByRole('link', { hidden: true })).toHaveAttribute('href', '/s');
      // The section's own title is not shown: the slides are the content
      expect(screen.queryByText('Console news title')).not.toBeInTheDocument();
    });

    it('needs nothing from Console: the place alone shows the starter slides', () => {
      const place = { sectionType: 'heroDropNews', sectionId: 'news', sectionName: 'News slider' };
      render(<SectionBuilder sections={[place]} />);

      // What CapeSwap is, the grand opening offer and the Guarantee ("List it free." was taken
      // off in December 2026)
      expect(slides()).toHaveLength(3);
      expect(screen.getByText('HeroDrop.capeswapHero.title')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.promo.home.title')).toBeInTheDocument();
      expect(screen.queryByText('HeroDrop.home.sellCard.title')).not.toBeInTheDocument();
      expect(screen.getByText('HeroDrop.news.guarantee.title')).toBeInTheDocument();
    });
  });

  it('gives any other section the heading row and its blocks as cards', () => {
    render(<SectionBuilder sections={[columnsSection]} />);

    // The title and the description share the heading row, with the section button
    const header = screen.getByRole('heading', { level: 2 }).closest('header');
    expect(within(header).getByText('Console section title.')).toBeInTheDocument();
    expect(within(header).getByText('Console section description.')).toBeInTheDocument();
    expect(within(header).getByRole('link', { name: 'Start selling' })).toHaveAttribute(
      'href',
      '/sell'
    );

    // Each block is a card
    const cards = document.querySelectorAll('.blockCard');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByRole('heading', { level: 3, name: 'Block one' })).toBeVisible();
    expect(within(cards[0]).getByRole('link', { name: 'Read more' })).toHaveAttribute(
      'href',
      '/p/about'
    );
  });

  it('shows the section with the ID "tiles" as one tile for each block, all in one look', () => {
    render(
      <SectionBuilder
        sections={[
          tilesSection([
            tileBlock('a', 'Marvel', '/s?pub_universe=marvel'),
            tileBlock('b', 'Harry Potter', '/s?pub_universe=harry-potter'),
            tileBlock('c', 'Something else', '/s'),
            // A block without a button address would be a tile that leads nowhere: it is left out
            tileBlock('d', 'No address'),
          ]),
        ]}
      />
    );

    const row = screen.getByRole('navigation', { name: 'Shop by universe.' });
    const tiles = within(row).getAllByRole('link');
    expect(tiles).toHaveLength(3);

    // The label is the block title, and the tile goes where the block's button goes
    expect(tiles[0]).toHaveTextContent('Marvel');
    expect(tiles[0]).toHaveAttribute('href', '/s?pub_universe=marvel');
    expect(tiles[1]).toHaveAttribute('href', '/s?pub_universe=harry-potter');
    // Every tile has the same CapeSwap look: no studio colors (fix #4)
    tiles.forEach(tile => expect(tile.className).toBe('tile'));

    expect(screen.queryByText('No address')).not.toBeInTheDocument();
    expect(document.querySelectorAll('.blockCard')).toHaveLength(0);
  });

  it('keeps the cards when the "tiles" section has no block that can be a tile', () => {
    render(<SectionBuilder sections={[tilesSection([tileBlock('a', 'No address')])]} />);

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(document.querySelectorAll('.blockCard')).toHaveLength(1);
  });

  it("draws the tile row's own place as tiles, with nothing from Console", () => {
    // The home page adds this place when Console has no "tiles" section. The test settings
    // have no "Universe" field, so there is nothing to show, and no cards either.
    const place = { sectionType: 'heroDropTiles', sectionId: 'tiles', sectionName: 'Universe' };
    render(<SectionBuilder sections={[place]} />);

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(document.querySelectorAll('.blockCard')).toHaveLength(0);
    expect(document.querySelector('section')).not.toBeInTheDocument();
  });

  it('shows the section with the ID "how-it-works" as numbered cards', () => {
    render(<SectionBuilder sections={[{ ...columnsSection, sectionId: 'how-it-works' }]} />);

    // The section button is in the heading row
    const header = screen.getByRole('heading', { level: 2 }).closest('header');
    expect(within(header).getByRole('link', { name: 'Start selling' })).toHaveAttribute(
      'href',
      '/sell'
    );

    // One numbered card for each block, in block order
    const steps = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(steps).toHaveLength(2);
    expect(steps[0]).toHaveClass('blockCard');
    expect(steps[0].querySelector('.number')).toHaveTextContent('1');
    expect(within(steps[0]).getByRole('heading', { level: 3, name: 'Block one' })).toBeVisible();
    expect(within(steps[0]).getByText('Text of block one.')).toBeInTheDocument();
    expect(steps[1].querySelector('.number')).toHaveTextContent('2');
    expect(within(steps[1]).getByRole('heading', { level: 3, name: 'Block two' })).toBeVisible();
  });

  it('shows the section with the ID "trust" as cards, with no numbers', () => {
    render(<SectionBuilder sections={[{ ...columnsSection, sectionId: 'trust' }]} />);

    const cards = document.querySelectorAll('.trustCards > .blockCard');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByRole('heading', { level: 3, name: 'Block one' })).toBeVisible();
    expect(within(cards[0]).getByRole('link', { name: 'Read more' })).toHaveAttribute(
      'href',
      '/p/about'
    );
    expect(document.querySelector('.number')).toBeNull();
  });

  it('shows a listings section as a shelf of cards with a "See all" link', () => {
    const listings = [
      createListing('listing1', {}, { author: createUser('user1') }),
      createListing('listing2', {}, { author: createUser('user2') }),
    ];
    render(<SectionBuilder sections={[listingsSection]} options={shelfOptions(listings)} />);

    const header = screen
      .getByRole('heading', { level: 2, name: 'New listings.' })
      .closest('header');
    expect(within(header).getByText('Fresh finds.')).toBeInTheDocument();
    const seeAll = within(header).getByRole('link', { name: 'See all' });
    expect(seeAll).toHaveAttribute('href', '/s');
    expect(seeAll).toHaveClass('seeAllLink');

    // 2 cards, then ONE "Be the first to list one" card (fix #3, round 2 fix 3): no copies
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(document.querySelectorAll('ul[role="list"] > li')).toHaveLength(3);
    expect(screen.getByText('listing1 title')).toBeInTheDocument();
    // Listings without a photo get the "No image" tile (round 2, fix 3)
    expect(screen.getAllByText('ResponsiveImage.noImage')).toHaveLength(2);
    const first = screen.getByRole('link', { name: /HeroDrop.emptyStates.firstToList/ });
    expect(first).toHaveAttribute('href', '/sell');
    expect(screen.getAllByText('HeroDrop.emptyStates.firstToList')).toHaveLength(1);
    expect(document.querySelectorAll('li[aria-hidden="true"]')).toHaveLength(0);
  });

  // Round 2, fix 3: at most one card on every home shelf, and only with fewer than 4 listings
  it('gives a shelf at most one "Be the first to list one" card, and none from 4 listings', () => {
    const shelfOf = count =>
      Array.from({ length: count }, (_, i) =>
        createListing(`listing${i + 1}`, {}, { author: createUser(`user${i + 1}`) })
      );
    [[1, 1], [3, 1], [4, 0], [6, 0]].forEach(([count, cards]) => {
      const view = render(
        <SectionBuilder sections={[listingsSection]} options={shelfOptions(shelfOf(count))} />
      );
      expect(document.querySelectorAll('ul[role="list"] > li')).toHaveLength(count + cards);
      expect(screen.queryAllByText('HeroDrop.emptyStates.firstToList')).toHaveLength(cards);
      // The card is last
      if (cards) {
        const items = document.querySelectorAll('ul[role="list"] > li');
        expect(items[items.length - 1]).toHaveTextContent('HeroDrop.emptyStates.firstToList');
      }
      view.unmount();
    });
  });

  // Round 2, fix 3: a new listing shows within about a minute
  it('asks again for listings loaded more than a minute ago, and keeps the cards meanwhile', () => {
    const NOW = Date.parse('2026-12-18T12:00:00Z');
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    try {
      const listings = [createListing('listing1', {}, { author: createUser('user1') })];
      const shelfAt = (fetchedAt, extra = {}) => {
        const options = shelfOptions(listings);
        Object.assign(options.featuredListings.featuredListingData['new-listings'], {
          fetchedAt,
          ...extra,
        });
        return options;
      };

      const fresh = shelfAt(NOW - 30 * 1000);
      const first = render(<SectionBuilder sections={[listingsSection]} options={fresh} />);
      expect(fresh.featuredListings.onFetchFeaturedListings).not.toHaveBeenCalled();
      first.unmount();

      const old = shelfAt(NOW - 61 * 1000);
      const second = render(<SectionBuilder sections={[listingsSection]} options={old} />);
      expect(old.featuredListings.onFetchFeaturedListings).toHaveBeenCalledTimes(1);
      expect(old.featuredListings.onFetchFeaturedListings.mock.calls[0][0]).toBe('new-listings');
      second.unmount();

      // While it asks again, and when asking again fails, the cards stay
      [{ fetched: false, inProgress: true }, { fetched: false, error: { status: 500 } }].forEach(
        extra => {
          const asking = shelfAt(NOW - 61 * 1000, extra);
          const view = render(<SectionBuilder sections={[listingsSection]} options={asking} />);
          expect(screen.getByText('listing1 title')).toBeInTheDocument();
          expect(screen.queryByRole('alert')).toBeNull();
          view.unmount();
        }
      );
    } finally {
      jest.restoreAllMocks();
    }
  });

  it('leaves a listings section out of the page when it has no listings', () => {
    const { container } = render(
      <SectionBuilder sections={[listingsSection]} options={shelfOptions([])} />
    );

    expect(container.querySelector('section')).toBeNull();
    expect(screen.queryByText('New listings.')).not.toBeInTheDocument();
  });
});
