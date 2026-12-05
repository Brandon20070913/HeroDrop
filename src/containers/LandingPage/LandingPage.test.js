import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import {
  LandingPageComponent,
  withGrandOpeningSection,
  withHomeSections,
  withNewsSection,
  withPremiumPicksSection,
  withPremiumSection,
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

    // The slider, then the grand opening block, then the rest of the page from Console
    const slider = screen.getByRole('region', { name: 'HeroDrop.news.label' });
    expect(slider).toHaveAttribute('id', 'news');
    const sectionIds = [...container.querySelectorAll('section[id]')].map(s => s.id);
    expect(sectionIds).toEqual(['news', 'grand-opening', 'why']);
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
      sections: [section('columns', 'a'), section('listings', 'b')],
    };
    const result = withNewsSection(page);

    expect(ids(result)).toEqual(['news', 'a', 'b']);
    expect(result.sections[0]).toEqual({
      sectionType: 'heroDropNews',
      sectionId: 'news',
      sectionName: 'News slider',
    });
    expect(result.meta).toEqual({ pageTitle: 'Home' });
    expect(ids(page)).toEqual(['a', 'b']);
  });

  it('adds nothing when Console already has a "news" section: that one is the place', () => {
    const page = { sections: [section('columns', 'a'), section('columns', 'news')] };
    expect(withNewsSection(page)).toBe(page);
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

  it('today: slider, grand opening block, universe tiles, then Console without the dark hero', () => {
    const page = {
      sections: [section('hero', ''), section('columns', 'shop'), section('listings', 'new')],
    };
    expect(ids(withHomeSections(page, true))).toEqual([
      'news',
      'grand-opening',
      'tiles',
      'shop',
      'new',
    ]);
  });

  it('with the cream panel set up in Console: slider, panel, grand opening block, tiles, the rest', () => {
    const page = { sections: [section('hero', 'hero'), section('listings', 'new')] };
    expect(ids(withHomeSections(page, true))).toEqual([
      'news',
      'hero',
      'grand-opening',
      'tiles',
      'new',
    ]);
  });

  it('with a "tiles" section in Console, that one is the tile row and none is added', () => {
    const page = { sections: [section('hero', 'hero'), section('columns', 'tiles')] };
    const result = withHomeSections(page, true);

    expect(ids(result)).toEqual(['news', 'hero', 'grand-opening', 'tiles']);
    expect(result.sections[3].sectionType).toBe('columns');
  });

  it('with a "news" section in Console, the slider stays where Console has it', () => {
    const page = {
      sections: [section('carousel', 'news'), section('hero', ''), section('columns', 'shop')],
    };
    expect(ids(withHomeSections(page, true))).toEqual(['news', 'grand-opening', 'tiles', 'shop']);
  });

  it('after the offer: no grand opening block, and the tiles move up under the slider', () => {
    const page = { sections: [section('hero', ''), section('columns', 'shop')] };
    expect(ids(withHomeSections(page, false))).toEqual(['news', 'tiles', 'shop']);
  });

  it('a page that only had the dark hero still gets the slider and the tiles', () => {
    const page = { sections: [section('hero', '')] };
    expect(ids(withHomeSections(page, false))).toEqual(['news', 'tiles']);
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
    expect(ids(withHomeSections(page, true, true))).toEqual([
      'news',
      'grand-opening',
      'tiles',
      'new',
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
      'tiles',
      'new',
      'premium',
      'x',
    ]);
  });
});

describe('withPremiumSection(): where the Premium panel goes on the home page', () => {
  const section = (sectionType, sectionId) => ({ sectionType, sectionId, sectionName: sectionId });
  const shelf = (sectionId, listingSelection) => ({
    ...section('listings', sectionId),
    listingSelection,
  });
  const ids = pageData => pageData.sections.map(s => s.sectionId);

  it('puts the panel right under the New listings shelf', () => {
    const page = {
      title: 'Home',
      sections: [section('carousel', 'news'), shelf('new', 'newest'), section('columns', 'shop')],
    };
    const result = withPremiumSection(page, true);

    expect(ids(result)).toEqual(['news', 'new', 'premium', 'shop']);
    expect(result.sections[2]).toEqual({
      sectionType: 'heroDropPremium',
      sectionId: 'premium',
      sectionName: 'HeroDrop Premium',
    });
    // The rest of the page is kept, and the content from Console is not changed
    expect(result.title).toBe('Home');
    expect(ids(page)).toEqual(['news', 'new', 'shop']);
  });

  it('finds the New listings shelf when it has no ID of its own, as it is in Console today', () => {
    const page = {
      sections: [section('carousel', 'news'), shelf('', 'newest'), section('columns', '')],
    };
    expect(ids(withPremiumSection(page, true))).toEqual(['news', '', 'premium', '']);
  });

  it('with more than one shelf, goes under the one that shows the newest listings', () => {
    const page = {
      sections: [
        shelf('picked', 'queryString'),
        section('columns', 'shop'),
        shelf('new', 'newest'),
      ],
    };
    expect(ids(withPremiumSection(page, true))).toEqual(['picked', 'shop', 'new', 'premium']);
  });

  it('with two "newest" shelves, goes under the first', () => {
    const page = { sections: [shelf('new', 'newest'), shelf('new-again', 'newest')] };
    expect(ids(withPremiumSection(page, true))).toEqual(['new', 'premium', 'new-again']);
  });

  it('with no "newest" shelf, goes under the first shelf of any kind', () => {
    const page = {
      sections: [
        section('carousel', 'news'),
        shelf('picked', 'queryString'),
        section('columns', 'x'),
      ],
    };
    expect(ids(withPremiumSection(page, true))).toEqual(['news', 'picked', 'premium', 'x']);
  });

  it('with no shelf at all, goes under the universe tiles', () => {
    const page = {
      sections: [
        section('carousel', 'news'),
        section('heroDropBanner', 'grand-opening'),
        section('heroDropTiles', 'tiles'),
        section('columns', 'shop'),
      ],
    };
    expect(ids(withPremiumSection(page, true))).toEqual([
      'news',
      'grand-opening',
      'tiles',
      'premium',
      'shop',
    ]);
  });

  it('with no shelf and no tiles: under the grand opening block, then the cream panel, then the slider', () => {
    const banner = section('heroDropBanner', 'grand-opening');
    const hero = section('hero', 'hero');
    const news = section('carousel', 'news');
    const rest = section('columns', 'shop');

    expect(ids(withPremiumSection({ sections: [news, hero, banner, rest] }, true))).toEqual([
      'news',
      'hero',
      'grand-opening',
      'premium',
      'shop',
    ]);
    expect(ids(withPremiumSection({ sections: [news, hero, rest] }, true))).toEqual([
      'news',
      'hero',
      'premium',
      'shop',
    ]);
    expect(ids(withPremiumSection({ sections: [news, rest] }, true))).toEqual([
      'news',
      'premium',
      'shop',
    ]);
  });

  it('goes last on a page that has none of them', () => {
    const page = { sections: [section('columns', 'shop'), section('article', 'about')] };
    expect(ids(withPremiumSection(page, true))).toEqual(['shop', 'about', 'premium']);
  });

  it('adds nothing when Console already has a "premium" section: that one is the place', () => {
    const page = { sections: [section('columns', 'premium'), shelf('new', 'newest')] };
    expect(withPremiumSection(page, true)).toBe(page);
  });

  it('adds nothing while Premium is switched off', () => {
    const page = { sections: [section('carousel', 'news'), shelf('new', 'newest')] };
    expect(withPremiumSection(page, false)).toBe(page);
    expect(withPremiumSection(page, undefined)).toBe(page);
  });

  it('leaves a page without sections, or no page at all, as it is', () => {
    const empty = { sections: [] };
    expect(withPremiumSection(empty, true)).toBe(empty);
    expect(withPremiumSection(undefined, true)).toBe(undefined);
    expect(withPremiumSection(null, true)).toBe(null);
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

describe('withPremiumPicksSection(): the "Premium picks" shelf on the home page', () => {
  const section = (sectionType, sectionId) => ({ sectionType, sectionId, sectionName: sectionId });
  const shelf = (sectionId, listingSelection) => ({
    ...section('listings', sectionId),
    listingSelection,
  });
  const picks = { ...shelf('premium-picks', 'queryString'), listingSearchQuery: 'meta_x=yes' };
  const ids = pageData => pageData.sections.map(s => s.sectionId);

  it('goes right under the Premium panel, wherever Console has it', () => {
    const page = {
      title: 'Home',
      sections: [
        section('carousel', 'news'),
        shelf('new', 'newest'),
        section('columns', 'shop'),
        picks,
      ],
    };
    const result = withHomeSections(page, false, true);

    expect(ids(result)).toEqual(['news', 'tiles', 'new', 'premium', 'premium-picks', 'shop']);
    // The shelf itself is passed on as Console has it
    expect(result.sections[4]).toEqual(picks);
    expect(result.title).toBe('Home');
    expect(ids(page)).toEqual(['news', 'new', 'shop', 'premium-picks']);
  });

  it('stays under the panel when Console has it above the New listings shelf', () => {
    const page = { sections: [picks, shelf('new', 'newest'), section('columns', 'shop')] };

    expect(ids(withPremiumPicksSection(withPremiumSection(page, true), true))).toEqual([
      'new',
      'premium',
      'premium-picks',
      'shop',
    ]);
  });

  it('follows the panel when the owner gave the panel its own place in Console', () => {
    const page = {
      sections: [
        shelf('new', 'newest'),
        picks,
        section('columns', 'shop'),
        section('columns', 'premium'),
      ],
    };

    expect(ids(withPremiumPicksSection(withPremiumSection(page, true), true))).toEqual([
      'new',
      'shop',
      'premium',
      'premium-picks',
    ]);
  });

  it('is not what the panel is placed under, on a page with no other shelf', () => {
    const page = { sections: [section('carousel', 'news'), picks, section('columns', 'shop')] };

    expect(ids(withPremiumPicksSection(withPremiumSection(page, true), true))).toEqual([
      'news',
      'premium',
      'premium-picks',
      'shop',
    ]);
  });

  it('is left out while Premium is switched off', () => {
    const page = { sections: [shelf('new', 'newest'), picks, section('columns', 'shop')] };

    expect(ids(withPremiumPicksSection(page, false))).toEqual(['new', 'shop']);
    expect(ids(withHomeSections(page, false, false))).not.toContain('premium-picks');
    expect(ids(withHomeSections(page, false))).not.toContain('premium-picks');
  });

  it('changes nothing on a page without the shelf, or without content', () => {
    const page = { sections: [shelf('new', 'newest'), section('columns', 'shop')] };

    expect(withPremiumPicksSection(page, true)).toBe(page);
    expect(withPremiumPicksSection(page, false)).toBe(page);
    expect(withPremiumPicksSection(undefined, true)).toBe(undefined);
    expect(withPremiumPicksSection(null, false)).toBe(null);
  });
});
