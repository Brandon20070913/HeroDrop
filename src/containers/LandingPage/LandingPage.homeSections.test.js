import {
  CAPESWAP_HOME_SECTIONS,
  withCapeSwapHero,
  withCapeSwapSections,
  withHomeSections,
} from './LandingPage';

// The grand opening offer as it is on the site, with a last day far away so these tests
// do not expire.
jest.mock('../../config/heroDropPromo', () => ({
  on: true,
  code: 'GRANDOPENING',
  percentOff: 10,
  maxDiscountInCents: 4000,
  endDate: '2999-12-31',
  timeZone: 'America/Los_Angeles',
}));

const section = (sectionType, sectionId) => ({ sectionType, sectionId, sectionName: sectionId });
const shelf = (sectionId, listingSelection) => ({
  ...section('listings', sectionId),
  listingSelection,
});
const ids = pageData => pageData.sections.map(s => s.sectionId);

// Every CapeSwap section switched on, and the IDs of the ones after Fresh Drops, in order
const ALL_ON = CAPESWAP_HOME_SECTIONS.reduce((all, d) => ({ ...all, [d.key]: true }), {});
const FRESH = 'fresh-drops';
const AFTER_FRESH = CAPESWAP_HOME_SECTIONS.slice(1).map(d => d.sectionId);
// The same, with the Premium panel (and the shelves that go with it) after Why Collectors Pick
// CapeSwap
const withPremium = (list, extra = ['premium']) => {
  const at = list.indexOf('why-capeswap');
  return [...list.slice(0, at + 1), ...extra, ...list.slice(at + 1)];
};

// The home page in Dev today: the old dark hero, the New listings shelf (no ID of its own),
// and three column sections
const devToday = () => ({
  meta: { pageTitle: 'Home' },
  sections: [
    section('hero', ''),
    shelf('', 'newest'),
    section('columns', 'shop'),
    section('columns', 'how'),
    section('columns', 'why'),
  ],
});

describe('withHomeSections(): the CapeSwap sections on the home page', () => {
  it('Dev today: slider, tiles, Fresh Drops in place of New listings, the offer, Premium, the rest', () => {
    const result = withHomeSections(devToday(), true, true, ALL_ON);
    expect(ids(result)).toEqual([
      'news',
      'tiles',
      FRESH,
      'grand-opening',
      ...withPremium(AFTER_FRESH),
      'shop',
      'how',
      'why',
    ]);
    // The New listings shelf is gone: Fresh Drops took its place
    expect(result.sections.some(s => s.sectionType === 'listings')).toBe(false);
    expect(result.meta).toEqual({ pageTitle: 'Home' });
  });

  it('with Premium off, Fresh Drops is followed by the other CapeSwap sections', () => {
    expect(ids(withHomeSections(devToday(), false, false, ALL_ON))).toEqual([
      'news',
      'tiles',
      FRESH,
      ...AFTER_FRESH,
      'shop',
      'how',
      'why',
    ]);
  });

  it('puts "From sellers you follow" right under Fresh Drops and the offer', () => {
    const result = withHomeSections(devToday(), true, false, ALL_ON);
    const list = ids(result);
    const at = list.indexOf(FRESH);
    expect(list.slice(at, at + 3)).toEqual([FRESH, 'grand-opening', 'followed-sellers']);
    expect(result.sections.find(s => s.sectionId === 'followed-sellers').sectionType).toBe(
      'capeswapFollowedSellers'
    );
    // Its own switch takes it off the page
    const off = withHomeSections(devToday(), true, false, { ...ALL_ON, followedSellers: false });
    expect(ids(off)).not.toContain('followed-sellers');
  });

  it('starts with the CapeSwap sections in the order of CAPESWAP_HOME_SECTIONS', () => {
    expect(CAPESWAP_HOME_SECTIONS[0].sectionId).toBe(FRESH);
    const result = withHomeSections(devToday(), true, true, ALL_ON);
    // After the slider and the tiles
    const types = result.sections.slice(2, 3).map(s => s.sectionType);
    expect(types).toEqual(['capeswapFreshDrops']);
  });
});

describe('withCapeSwapSections(): where the block goes', () => {
  it('goes in place of the first New listings shelf, keeping the sections above it above', () => {
    const page = {
      sections: [
        section('heroDropNews', 'news'),
        section('columns', 'above'),
        shelf('marvel', 'queryString'),
        shelf('new', 'newest'),
        shelf('dc', 'queryString'),
        shelf('new2', 'newest'),
      ],
    };
    expect(ids(withCapeSwapSections(page, false, ALL_ON))).toEqual([
      'news',
      'above',
      'marvel',
      FRESH,
      ...AFTER_FRESH,
      'dc',
      'new2',
    ]);
  });

  it('with no New listings shelf, goes right after the slider, cream panel, offer and tiles', () => {
    const page = {
      sections: [
        section('heroDropNews', 'news'),
        section('hero', 'hero'),
        section('heroDropGrandOpening', 'grand-opening'),
        section('heroDropTiles', 'tiles'),
        shelf('marvel', 'queryString'),
        section('columns', 'how'),
      ],
    };
    expect(ids(withCapeSwapSections(page, true, ALL_ON))).toEqual([
      'news',
      'hero',
      'grand-opening',
      'tiles',
      FRESH,
      ...withPremium(AFTER_FRESH),
      'marvel',
      'how',
    ]);
  });

  it('goes first on a page that has none of those', () => {
    const page = { sections: [section('columns', 'a')] };
    expect(ids(withCapeSwapSections(page, false, ALL_ON))).toEqual([FRESH, ...AFTER_FRESH, 'a']);
  });

  it('adds the places the site draws itself, with a section type of their own', () => {
    const result = withCapeSwapSections({ sections: [section('columns', 'a')] }, true, ALL_ON);
    const place = result.sections.find(s => s.sectionId === 'premium');
    expect(place).toEqual({
      sectionType: 'heroDropPremium',
      sectionId: 'premium',
      sectionName: 'HeroDrop Premium',
    });
    CAPESWAP_HOME_SECTIONS.forEach(d => {
      expect(result.sections.find(s => s.sectionId === d.sectionId)).toEqual({
        sectionType: d.sectionType,
        sectionId: d.sectionId,
        sectionName: d.sectionName,
      });
    });
  });

  it('leaves a page without sections, or no page at all, as it is', () => {
    const empty = { sections: [] };
    expect(withCapeSwapSections(empty, true, ALL_ON)).toBe(empty);
    expect(withCapeSwapSections(undefined, true, ALL_ON)).toBe(undefined);
    expect(withCapeSwapSections(null, true, ALL_ON)).toBe(null);
  });
});

describe('withCapeSwapSections(): the switches', () => {
  it('leaves out a section that is switched off', () => {
    CAPESWAP_HOME_SECTIONS.slice(1).forEach(def => {
      const result = withCapeSwapSections(devToday(), false, { ...ALL_ON, [def.key]: false });
      expect(ids(result)).not.toContain(def.sectionId);
      expect(ids(result)).toContain(FRESH);
    });
  });

  it('with Fresh Drops off, the New listings shelf from Console stays in its place', () => {
    const result = withCapeSwapSections(devToday(), true, { ...ALL_ON, freshDrops: false });
    expect(ids(result)).toEqual(['', '', ...withPremium(AFTER_FRESH), 'shop', 'how', 'why']);
    expect(result.sections[1]).toEqual(shelf('', 'newest'));
  });

  it('with every switch off, only the Premium panel is added, under the New listings shelf', () => {
    const allOff = CAPESWAP_HOME_SECTIONS.reduce((all, d) => ({ ...all, [d.key]: false }), {});
    expect(ids(withCapeSwapSections(devToday(), true, allOff))).toEqual([
      '',
      '',
      'premium',
      'shop',
      'how',
      'why',
    ]);
    expect(ids(withCapeSwapSections(devToday(), false, allOff))).toEqual([
      '',
      '',
      'shop',
      'how',
      'why',
    ]);
  });
});

describe('withCapeSwapSections(): the Premium panel and the "Premium picks" shelf', () => {
  it('puts the Premium panel right under Why Collectors Pick CapeSwap', () => {
    const result = withCapeSwapSections(devToday(), true, ALL_ON);
    const at = ids(result).indexOf('why-capeswap');
    expect(ids(result)[at + 1]).toBe('premium');
  });

  it('with Why Collectors Pick CapeSwap off, puts it right under Fresh Drops', () => {
    const result = withCapeSwapSections(devToday(), true, { ...ALL_ON, whyCapeSwap: false });
    const at = ids(result).indexOf(FRESH);
    expect(ids(result)[at + 1]).toBe('premium');
  });

  it('adds no Premium panel while Premium is off', () => {
    expect(ids(withCapeSwapSections(devToday(), false, ALL_ON))).not.toContain('premium');
  });

  it('uses a "premium" section from Console as the panel, moved into the block', () => {
    const consolePremium = { ...section('columns', 'premium'), title: 'From Console' };
    const page = {
      sections: [section('columns', 'shop'), consolePremium, shelf('new', 'newest')],
    };
    const result = withCapeSwapSections(page, true, ALL_ON);
    expect(ids(result)).toEqual(['shop', FRESH, ...withPremium(AFTER_FRESH)]);
    expect(result.sections[ids(result).indexOf('premium')]).toBe(consolePremium);
  });

  it('puts the "Premium picks" shelf right under the panel, wherever Console has it', () => {
    const picks = { ...shelf('premium-picks', 'queryString'), title: 'Premium picks' };
    const page = {
      sections: [picks, section('columns', 'shop'), shelf('new', 'newest'), section('x', 'x')],
    };
    const result = withCapeSwapSections(page, true, ALL_ON);
    expect(ids(result)).toEqual([
      'shop',
      FRESH,
      ...withPremium(AFTER_FRESH, ['premium', 'premium-picks']),
      'x',
    ]);
    expect(result.sections[ids(result).indexOf('premium-picks')]).toBe(picks);
  });

  it('never takes the "Premium picks" shelf for the New listings shelf', () => {
    const page = { sections: [shelf('premium-picks', 'newest'), section('columns', 'a')] };
    expect(ids(withCapeSwapSections(page, true, ALL_ON))).toEqual([
      FRESH,
      ...withPremium(AFTER_FRESH, ['premium', 'premium-picks']),
      'a',
    ]);
  });

  it('leaves the "Premium picks" shelf out while Premium is off', () => {
    const page = { sections: [shelf('new', 'newest'), shelf('premium-picks', 'queryString')] };
    expect(ids(withCapeSwapSections(page, false, ALL_ON))).toEqual([FRESH, ...AFTER_FRESH]);
  });
});

describe('withCapeSwapHero(): the hero at the top of the home page', () => {
  const HERO = 'capeswap-hero';

  it('is the first slide of the news slider, so the page has no hero section of its own', () => {
    const result = withHomeSections(devToday(), true, true, ALL_ON);
    expect(ids(result)).not.toContain(HERO);
    expect(ids(result).slice(0, 3)).toEqual(['news', 'tiles', FRESH]);
    // Also not one from Console: the same headline would show twice
    const page = { sections: [{ sectionId: HERO }, { sectionId: 'hero' }, { sectionId: 'a' }] };
    expect(ids(withCapeSwapHero(page, true, true))).toEqual(['a']);
  });

  it('is a section of its own, first on the page, while the slider is off', () => {
    const result = withHomeSections(devToday(), true, true, { ...ALL_ON, news: false });
    expect(result.sections[0]).toEqual({
      sectionType: 'capeswapHero',
      sectionId: HERO,
      sectionName: 'CapeSwap hero',
    });
    expect(ids(result).slice(0, 3)).toEqual([HERO, 'tiles', FRESH]);
  });

  it('leaves out the cream panel, so the page never has two heroes', () => {
    const page = { sections: [{ sectionType: 'hero', sectionId: 'hero' }, { sectionId: 'a' }] };
    expect(ids(withCapeSwapHero(page))).toEqual([HERO, 'a']);
  });

  it('uses a "capeswap-hero" section from Console as its place, where Console has it', () => {
    const page = { sections: [{ sectionId: 'a' }, { sectionId: HERO }] };
    expect(ids(withCapeSwapHero(page))).toEqual(['a', HERO]);
  });

  it('changes nothing while its switch is off', () => {
    const page = { sections: [{ sectionType: 'hero', sectionId: 'hero' }] };
    expect(withCapeSwapHero(page, false)).toBe(page);
    expect(
      ids(withHomeSections(devToday(), false, false, { ...ALL_ON, hero: false })).slice(0, 2)
    ).toEqual(['news', 'tiles']);
  });

  it('leaves a page without sections, or no page at all, as it is', () => {
    expect(withCapeSwapHero(undefined)).toBe(undefined);
    const empty = { sections: [] };
    expect(withCapeSwapHero(empty)).toBe(empty);
  });
});
