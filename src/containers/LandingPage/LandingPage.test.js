import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import configHomeSections from '../../config/configHomeSections';

import {
  LandingPageComponent,
  withGrandOpeningSection,
  withGrandOpeningUnderFreshDrops,
  withHomeSections,
  withNewsSection,
  withTilesSection,
  withoutOldHero,
} from './LandingPage';

// The grand opening offer as it is on the site, with a last day far away so these tests
// do not expire.
jest.mock('../../config/heroDropPromo', () => ({
  on: true,
  code: 'GRANDOPENING',
  percentOff: 10,
  maxDiscountInCents: 2500,
  endDate: '2999-12-31',
  timeZone: 'America/Los_Angeles',
}));

// Premium is switched off for these tests, whichever way the real switch stands.
// LandingPage.premium.test.js has the home page with Premium switched on.
jest.mock('../../config/configHeroDropPremium', () => ({
  __esModule: true,
  default: { premiumOn: false },
}));

// The CapeSwap home sections are switched off for these tests, so they check what Console and
// the older HeroDrop places make of the page. LandingPage.homeSections.test.js has them on.
jest.mock('../../config/configHomeSections', () => ({
  __esModule: true,
  default: {
    sections: {
      freshDrops: false,
      followedSellers: false,
      pickedForYou: false,
      collectForLess: false,
      whyCapeSwap: false,
      buildYourCollection: false,
      freshOnShelves: false,
      foundingSellers: false,
      crew: false,
    },
  },
}));

const { screen, waitFor } = testingLibrary;

describe('LandingPage', () => {
  it('renders the Fallback page on error', async () => {
    const errorMessage = 'LandingPage failed';
    let e = new Error(errorMessage);
    e.type = 'error';
    e.name = 'Test';

    const { getByText } = render(
      <LandingPageComponent pageAssetsData={null} inProgress={false} error={e} />
    );

    await waitFor(() => {
      expect(getByText('Oops, something went wrong!')).toBeInTheDocument();
      expect(getByText(errorMessage)).toBeInTheDocument();
    });
  });

  it('renders given pageAssetsData', async () => {
    const data = {
      sections: [
        {
          sectionType: 'columns',
          sectionId: 'test-section',
          numColumns: 1,
          title: { fieldType: 'heading2', content: 'Landing page' },
          description: {
            fieldType: 'paragraph',
            content: 'This is the description of the section',
          },
          blocks: [
            {
              blockType: 'defaultBlock',
              blockId: 'test-block',
              title: { fieldType: 'heading3', content: 'Block title here' },
              text: {
                fieldType: 'markdown',
                content: `**Lorem ipsum** dolor sit amet, consectetur adipiscing elit. Nulla orci nisi, lobortis sit amet posuere et, vulputate sit amet neque. Nam a est id lectus viverra sagittis. Proin sed imperdiet lorem. Duis aliquam fermentum purus, tincidunt venenatis felis gravida in. Sed imperdiet mi vitae consequat rhoncus. Sed velit leo, porta at lorem ac, iaculis fermentum leo. Morbi tellus orci, bibendum id ante vel, hendrerit efficitur lectus. Proin vitae condimentum justo. Phasellus finibus nisi quis neque feugiat, ac auctor ipsum suscipit.`,
              },
            },
          ],
        },
      ],
    };

    const { getByText } = render(
      <LandingPageComponent
        pageAssetsData={{ landingPage: { data } }}
        inProgress={false}
        error={null}
      />
    );

    await waitFor(() => {
      // Expect following texts to be found from rendered UI (inside <body>)
      expect(getByText('Landing page')).toBeInTheDocument();
      expect(getByText('This is the description of the section')).toBeInTheDocument();
      expect(getByText('Block title here')).toBeInTheDocument();
      expect(getByText('Lorem ipsum')).toBeInTheDocument();
    });
  });

  it('draws the news slider first, and leaves the old dark hero with its search box out', async () => {
    const data = {
      sections: [
        {
          sectionType: 'hero',
          sectionId: '',
          sectionName: 'Marketplace introduction',
          title: { fieldType: 'heading1', content: 'Find your next heroic haul' },
          callToAction: { fieldType: 'search' },
          appearance: { fieldType: 'customAppearance', textColor: 'white' },
        },
        {
          sectionType: 'columns',
          sectionId: 'why',
          numColumns: 1,
          title: { fieldType: 'heading2', content: 'Why choose HeroDrop?' },
          blocks: [],
        },
      ],
    };

    const { container } = render(
      <LandingPageComponent
        pageAssetsData={{ landingPage: { data } }}
        inProgress={false}
        error={null}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Why choose HeroDrop?')).toBeInTheDocument();
    });
    expect(screen.queryByText('Find your next heroic haul')).not.toBeInTheDocument();

    // The slider, the CapeSwap hero, the grand opening block, then the rest of the page from Console
    const slider = screen.getByRole('region', { name: 'HeroDrop.news.label' });
    expect(slider).toHaveAttribute('id', 'news');
    const sectionIds = [...container.querySelectorAll('section[id]')].map(s => s.id);
    expect(sectionIds).toEqual(['news', 'capeswap-hero', 'grand-opening', 'why']);
  });
});

describe('withoutOldHero(): the old dark hero is left out of the home page', () => {
  const section = (sectionType, sectionId) => ({ sectionType, sectionId, sectionName: sectionId });
  const ids = pageData => pageData.sections.map(s => s.sectionId);

  it('leaves out a "Hero" type section that does not have the ID "hero"', () => {
    const page = {
      meta: { pageTitle: 'Home' },
      sections: [section('hero', ''), section('columns', 'a'), section('hero', 'section-9')],
    };
    const result = withoutOldHero(page);

    expect(ids(result)).toEqual(['a']);
    // The rest of the page data is kept, and the page from Console is not changed itself
    expect(result.meta).toEqual({ pageTitle: 'Home' });
    expect(page.sections).toHaveLength(3);
  });

  it('keeps the section with the ID "hero": that one is the cream panel', () => {
    const page = { sections: [section('hero', 'hero'), section('columns', 'a')] };
    expect(withoutOldHero(page)).toBe(page);
  });

  it('keeps every section of another type, whatever its ID', () => {
    const page = { sections: [section('columns', ''), section('listings', 'new')] };
    expect(withoutOldHero(page)).toBe(page);
  });

  it('leaves a page without sections, or no page at all, as it is', () => {
    const empty = { sections: [] };
    expect(withoutOldHero(empty)).toBe(empty);
    expect(withoutOldHero(undefined)).toBe(undefined);
    expect(withoutOldHero(null)).toBe(null);
  });
});

describe('withNewsSection(): where the news slider goes on the home page', () => {
  const section = (sectionType, sectionId) => ({ sectionType, sectionId, sectionName: sectionId });
  const ids = pageData => pageData.sections.map(s => s.sectionId);

  it('puts the slider first on the page', () => {
    const page = {
      meta: { pageTitle: 'Home' },
      sections: [section('capeswapHero', 'capeswap-hero'), section('listings', 'b')],
    };
    const result = withNewsSection(page);

    expect(ids(result)).toEqual(['news', 'capeswap-hero', 'b']);
    expect(result.sections[0]).toEqual({
      sectionType: 'heroDropNews',
      sectionId: 'news',
      sectionName: 'News slider',
    });
    expect(result.meta).toEqual({ pageTitle: 'Home' });
    expect(ids(page)).toEqual(['capeswap-hero', 'b']);
  });

  it('adds nothing when Console already has a "news" section: that one is the place', () => {
    const page = { sections: [section('columns', 'a'), section('columns', 'news')] };
    expect(withNewsSection(page)).toBe(page);
  });

  it('adds nothing while its switch is off', () => {
    const page = { sections: [section('columns', 'a')] };
    expect(withNewsSection(page, false)).toBe(page);
  });

  it('still adds the slider to a page with no sections, so the home page is never blank', () => {
    expect(ids(withNewsSection({ sections: [] }))).toEqual(['news']);
  });

  it('leaves it alone when there is no page yet', () => {
    expect(withNewsSection(undefined)).toBe(undefined);
    expect(withNewsSection(null)).toBe(null);
    expect(withNewsSection({})).toEqual({});
  });
});

describe('withTilesSection(): where the universe tiles go on the home page', () => {
  const section = (sectionType, sectionId) => ({ sectionType, sectionId, sectionName: sectionId });
  const ids = pageData => pageData.sections.map(s => s.sectionId);

  it('puts the row right under the grand opening block', () => {
    const page = {
      meta: { pageTitle: 'Home' },
      sections: [
        section('heroDropNews', 'news'),
        section('hero', 'hero'),
        section('heroDropGrandOpening', 'grand-opening'),
        section('listings', 'new'),
      ],
    };
    const result = withTilesSection(page);

    expect(ids(result)).toEqual(['news', 'hero', 'grand-opening', 'tiles', 'new']);
    expect(result.sections[3]).toEqual({
      sectionType: 'heroDropTiles',
      sectionId: 'tiles',
      sectionName: 'Universe tiles',
    });
    // The rest of the page data is kept, and the page handed in is not changed itself
    expect(result.meta).toEqual({ pageTitle: 'Home' });
    expect(page.sections).toHaveLength(4);
  });

  it('while the offer is off, puts it after the cream panel', () => {
    const page = { sections: [section('heroDropNews', 'news'), section('hero', 'hero')] };
    expect(ids(withTilesSection(page))).toEqual(['news', 'hero', 'tiles']);
  });

  it('with neither, puts it after the slider', () => {
    const page = { sections: [section('heroDropNews', 'news'), section('listings', 'new')] };
    expect(ids(withTilesSection(page))).toEqual(['news', 'tiles', 'new']);
  });

  it('puts it first on a page that has none of them', () => {
    const page = { sections: [section('listings', 'new')] };
    expect(ids(withTilesSection(page))).toEqual(['tiles', 'new']);
  });

  it('adds nothing when Console already has a "tiles" section: that one is the row', () => {
    const page = { sections: [section('heroDropNews', 'news'), section('columns', 'tiles')] };
    expect(withTilesSection(page)).toBe(page);
  });

  it('leaves a page without sections, or no page at all, as it is', () => {
    const empty = { sections: [] };
    expect(withTilesSection(empty)).toBe(empty);
    expect(withTilesSection(undefined)).toBe(undefined);
    expect(withTilesSection(null)).toBe(null);
  });
});

describe('withHomeSections(): the home page as HeroDrop draws it', () => {
  const section = (sectionType, sectionId) => ({ sectionType, sectionId, sectionName: sectionId });
  const shelf = (sectionId, listingSelection) => ({
    ...section('listings', sectionId),
    listingSelection,
  });
  const ids = pageData => pageData.sections.map(s => s.sectionId);

  it('today: slider, hero, grand opening block, universe tiles, then Console without the dark hero', () => {
    const page = {
      sections: [section('hero', ''), section('columns', 'shop'), section('listings', 'new')],
    };
    expect(ids(withHomeSections(page, true))).toEqual([
      'news',
      'capeswap-hero',
      'grand-opening',
      'tiles',
      'shop',
      'new',
    ]);
  });

  it('with the cream panel set up in Console: the CapeSwap hero takes its place', () => {
    const page = { sections: [section('hero', 'hero'), section('listings', 'new')] };
    expect(ids(withHomeSections(page, true))).toEqual([
      'news',
      'capeswap-hero',
      'grand-opening',
      'tiles',
      'new',
    ]);
  });

  it('with a "tiles" section in Console, that one is the tile row and none is added', () => {
    const page = { sections: [section('hero', 'hero'), section('columns', 'tiles')] };
    const result = withHomeSections(page, true);

    expect(ids(result)).toEqual(['news', 'capeswap-hero', 'grand-opening', 'tiles']);
    expect(result.sections[3].sectionType).toBe('columns');
  });

  it('with a "news" section in Console, the slider stays where Console has it', () => {
    const page = {
      sections: [section('carousel', 'news'), section('hero', ''), section('columns', 'shop')],
    };
    expect(ids(withHomeSections(page, true))).toEqual([
      'capeswap-hero',
      'news',
      'grand-opening',
      'tiles',
      'shop',
    ]);
  });

  it('after the offer: no grand opening block, and the tiles come right after the hero', () => {
    const page = { sections: [section('hero', ''), section('columns', 'shop')] };
    expect(ids(withHomeSections(page, false))).toEqual(['news', 'capeswap-hero', 'tiles', 'shop']);
  });

  it('with the slider switched off, the hero is first again', () => {
    const page = { sections: [section('hero', ''), section('columns', 'shop')] };
    const switches = { ...configHomeSections.sections, news: false };
    expect(ids(withHomeSections(page, false, false, switches))).toEqual([
      'capeswap-hero',
      'tiles',
      'shop',
    ]);
  });

  it('leaves it alone when there is no page yet', () => {
    expect(withHomeSections(undefined, true)).toBe(undefined);
    expect(withHomeSections(null, true)).toBe(null);
    expect(withHomeSections(undefined, true, true)).toBe(undefined);
  });

  it('adds no Premium panel unless it is told that Premium is on', () => {
    const page = { sections: [section('hero', ''), shelf('new', 'newest')] };
    expect(ids(withHomeSections(page, true))).not.toContain('premium');
    expect(ids(withHomeSections(page, true, false))).not.toContain('premium');
  });

  it('with Premium on, today: the Premium panel sits right under the New listings shelf', () => {
    const page = {
      sections: [
        section('hero', ''),
        shelf('new', 'newest'),
        section('columns', 'shop'),
        section('columns', 'how'),
        section('columns', 'why'),
      ],
    };
    // The grand opening block moves right under the New listings shelf
    expect(ids(withHomeSections(page, true, true))).toEqual([
      'news',
      'capeswap-hero',
      'tiles',
      'new',
      'grand-opening',
      'premium',
      'shop',
      'how',
      'why',
    ]);
  });

  it('with Premium on and the offer over: the panel is still under the New listings shelf', () => {
    const page = {
      sections: [section('hero', ''), shelf('new', 'newest'), section('columns', 'x')],
    };
    expect(ids(withHomeSections(page, false, true))).toEqual([
      'news',
      'capeswap-hero',
      'tiles',
      'new',
      'premium',
      'x',
    ]);
  });
});

describe('withGrandOpeningSection(): where the grand opening block goes on the home page', () => {
  const section = (sectionType, sectionId) => ({ sectionType, sectionId, sectionName: sectionId });
  const ids = pageData => pageData.sections.map(s => s.sectionId);

  it('puts the block right after the section with the ID "hero"', () => {
    const page = {
      meta: { pageTitle: 'Home' },
      sections: [section('columns', 'top'), section('hero', 'hero'), section('listings', 'new')],
    };
    const result = withGrandOpeningSection(page, true);

    expect(ids(result)).toEqual(['top', 'hero', 'grand-opening', 'new']);
    expect(result.sections[2]).toEqual({
      sectionType: 'heroDropGrandOpening',
      sectionId: 'grand-opening',
      sectionName: 'Grand opening offer',
    });
    // The rest of the page data is kept, and the page from Console is not changed itself
    expect(result.meta).toEqual({ pageTitle: 'Home' });
    expect(ids(page)).toEqual(['top', 'hero', 'new']);
  });

  it('puts it right after the news slider when there is no "hero" section', () => {
    const page = { sections: [section('heroDropNews', 'news'), section('columns', 'section-2')] };
    expect(ids(withGrandOpeningSection(page, true))).toEqual([
      'news',
      'grand-opening',
      'section-2',
    ]);
  });

  it('goes after "hero" when the page has both the slider and the "hero" section', () => {
    const page = {
      sections: [section('heroDropNews', 'news'), section('hero', 'hero'), section('columns', 'a')],
    };
    expect(ids(withGrandOpeningSection(page, true))).toEqual([
      'news',
      'hero',
      'grand-opening',
      'a',
    ]);
  });

  it('puts it first on a page that has neither', () => {
    const page = { sections: [section('columns', 'a'), section('listings', 'b')] };
    expect(ids(withGrandOpeningSection(page, true))).toEqual(['grand-opening', 'a', 'b']);
  });

  it('adds nothing when Console already has a "grand-opening" section: that one is the place', () => {
    const page = { sections: [section('hero', 'hero'), section('columns', 'grand-opening')] };
    expect(withGrandOpeningSection(page, true)).toBe(page);
  });

  it('adds nothing while the offer is off or over', () => {
    const page = { sections: [section('hero', 'hero')] };
    expect(withGrandOpeningSection(page, false)).toBe(page);
  });

  it('leaves a page without sections, or no page at all, as it is', () => {
    const empty = { sections: [] };
    expect(withGrandOpeningSection(empty, true)).toBe(empty);
    expect(withGrandOpeningSection(undefined, true)).toBe(undefined);
    expect(withGrandOpeningSection(null, true)).toBe(null);
    expect(withGrandOpeningSection({}, true)).toEqual({});
  });
});

describe('withGrandOpeningUnderFreshDrops(): the grand opening block sits under Fresh Drops', () => {
  const section = (sectionType, sectionId) => ({ sectionType, sectionId, sectionName: sectionId });
  const ids = pageData => pageData.sections.map(s => s.sectionId);

  it('moves the block right under Fresh Drops', () => {
    const page = {
      sections: [
        section('heroDropGrandOpening', 'grand-opening'),
        section('heroDropTiles', 'tiles'),
        section('capeswapFreshDrops', 'fresh-drops'),
        section('heroDropPremium', 'premium'),
      ],
    };
    expect(ids(withGrandOpeningUnderFreshDrops(page))).toEqual([
      'tiles',
      'fresh-drops',
      'grand-opening',
      'premium',
    ]);
  });

  it('without Fresh Drops, goes under the New listings shelf, never under "Premium picks"', () => {
    const page = {
      sections: [
        section('heroDropGrandOpening', 'grand-opening'),
        { ...section('listings', 'premium-picks'), listingSelection: 'newest' },
        { ...section('listings', 'new'), listingSelection: 'newest' },
        section('columns', 'how'),
      ],
    };
    expect(ids(withGrandOpeningUnderFreshDrops(page))).toEqual([
      'premium-picks',
      'new',
      'grand-opening',
      'how',
    ]);
  });

  it('stays where it is with neither, and leaves a page without the block alone', () => {
    const withBlock = {
      sections: [section('columns', 'a'), section('heroDropGrandOpening', 'grand-opening')],
    };
    expect(withGrandOpeningUnderFreshDrops(withBlock)).toBe(withBlock);
    const without = { sections: [section('columns', 'a')] };
    expect(withGrandOpeningUnderFreshDrops(without)).toBe(without);
    expect(withGrandOpeningUnderFreshDrops(undefined)).toBe(undefined);
  });
});
