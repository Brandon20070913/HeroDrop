import {
  completePrice,
  chipsFromParams,
  withoutChip,
  isSentence,
  sayItSearchParams,
  homeSearchParams,
} from './sayItParams';

const config = {
  currency: 'USD',
  search: {
    defaultFilters: [{ key: 'price', schemaType: 'price', min: 0, max: 2000 }],
    sortConfig: {
      options: [
        { key: 'createdAt', labelTranslationKey: 'SortBy.newest' },
        { key: '-price', labelTranslationKey: 'SortBy.lowestPrice' },
      ],
    },
  },
  categoryConfiguration: {
    key: 'categoryLevel',
    categories: [
      {
        id: 'action-figures',
        name: 'Action figures',
        subcategories: [{ id: 'legends', name: 'Marvel Legends' }],
      },
    ],
  },
  listing: {
    listingFields: [
      {
        key: 'universe',
        filterConfig: { indexForSearch: true },
        enumOptions: [{ option: 'marvel', label: 'Marvel' }],
      },
      {
        key: 'condition',
        filterConfig: { indexForSearch: true },
        enumOptions: [{ option: 'new-sealed', label: 'Sealed' }],
      },
    ],
  },
};

const messages = {
  'HeroDrop.sayIt.keywords': v => `"${v.keywords}"`,
  'HeroDrop.sayIt.under': v => `Under ${v.max}`,
  'HeroDrop.sayIt.over': v => `Over ${v.min}`,
  'HeroDrop.sayIt.between': v => `${v.min} to ${v.max}`,
  'SortBy.lowestPrice': () => 'Lowest price',
};
const intl = {
  formatMessage: ({ id }, values) => messages[id](values || {}),
  formatNumber: v => `USD ${v}`,
};

describe('Say-it search chips', () => {
  it('fills an open price range from the price filter and keeps it inside it', () => {
    expect(completePrice({ keywords: 'x', price: ',400' }, config)).toEqual({
      keywords: 'x',
      price: '0,400',
    });
    expect(completePrice({ price: '50,' }, config)).toEqual({ price: '50,2000' });
    expect(completePrice({ price: '10,5000' }, config)).toEqual({ price: '10,2000' });
    // Outside the filter's range: dropped, so the search still shows something
    expect(completePrice({ price: '3000,' }, config)).toEqual({});
  });

  it('shows Marvel, Sealed and Under 400 chips, and removing one keeps the others', () => {
    const params = {
      keywords: 'Spider-Man',
      pub_categoryLevel1: 'action-figures',
      pub_categoryLevel2: 'legends',
      pub_universe: 'marvel',
      pub_condition: 'new-sealed',
      price: '0,400',
      sort: '-price',
      said: 'sealed marvel legends spiderman under 400',
      page: '2',
    };
    const chips = chipsFromParams(params, config, intl);
    expect(chips.map(c => c.label)).toEqual([
      '"Spider-Man"',
      'Marvel Legends',
      'Marvel',
      'Sealed',
      'Under USD 400',
      'Lowest price',
    ]);
    const universe = chips.find(c => c.label === 'Marvel');
    const next = withoutChip(params, universe);
    expect(next.pub_universe).toBeUndefined();
    expect(next.pub_condition).toBe('new-sealed');
    expect(next.page).toBeUndefined();
    const category = chips.find(c => c.key === 'category');
    const withoutCategory = withoutChip(params, category);
    expect(withoutCategory).not.toHaveProperty('pub_categoryLevel1');
    expect(withoutCategory).not.toHaveProperty('pub_categoryLevel2');
  });

  it('uses Say-it for three words or more', () => {
    expect(isSentence('batman')).toBe(false);
    expect(isSentence('batman comic book')).toBe(true);
  });

  it('starts a Say-it search from the top bar only while the switch is on', () => {
    expect(sayItSearchParams(' batman comic book ', true)).toEqual({
      keywords: 'batman comic book',
      sayit: 1,
    });
    // Off, or a short search: the top bar searches as before and keeps the chosen filters
    expect(sayItSearchParams('batman comic book', false)).toBeNull();
    expect(sayItSearchParams('batman', true)).toBeNull();
    expect(sayItSearchParams(undefined, true)).toBeNull();
  });
});

describe('homeSearchParams', () => {
  it('starts Say-it from the home page box only for a sentence on its own', () => {
    expect(homeSearchParams({ keywords: 'batman figures under 50 dollars' }, true)).toEqual({
      keywords: 'batman figures under 50 dollars',
      sayit: 1,
    });
    // Off, or a short search: searches as before
    expect(homeSearchParams({ keywords: 'batman figures under 50' }, false)).toEqual({
      keywords: 'batman figures under 50',
    });
    expect(homeSearchParams({ keywords: 'batman' }, true)).toEqual({ keywords: 'batman' });
    // Something else chosen too: the person's own choices stay
    const withCategory = { keywords: 'batman figures under 50', pub_categoryLevel1: 'figures' };
    expect(homeSearchParams(withCategory, true)).toEqual(withCategory);
    expect(homeSearchParams({}, true)).toEqual({});
    expect(homeSearchParams(undefined, true)).toEqual({});
  });
});
