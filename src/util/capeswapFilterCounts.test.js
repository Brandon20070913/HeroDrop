import { countableQuery, filterCountGroups } from './capeswapFilterCounts';

describe('countableQuery (RR-12)', () => {
  it('keeps what decides the result, not the page, the sorting or the fields', () => {
    expect(
      countableQuery({
        keywords: 'spider-man',
        pub_listingType: ['sell', 'auction'],
        price: '0,5001',
        minStock: 1,
        stockMode: 'match-undefined',
        page: 2,
        perPage: 24,
        sort: 'price',
        include: ['images'],
        'fields.listing': ['title'],
        utm_source: 'mail',
      })
    ).toEqual({
      keywords: 'spider-man',
      pub_listingType: 'sell,auction',
      price: '0,5001',
      minStock: 1,
      stockMode: 'match-undefined',
    });
  });

  it('has no counts for a map search or for "Collector facts"', () => {
    expect(countableQuery({ bounds: 'x' })).toBe(null);
    expect(countableQuery({ pub_factTags: 'has_any:chase' })).toBe(null);
    expect(countableQuery(null)).toBe(null);
  });
});

describe('filterCountGroups (RR-12)', () => {
  const filters = [
    { key: 'categoryLevel1', options: ['comics', 'trading-cards', 'lego-sets'] },
    { key: 'universe', options: ['marvel', 'dc'] },
  ];
  // As on the page: the grade range leaves with Comics and Trading cards
  const keptParams = params => {
    const { pub_gradeTimes10: grade, ...rest } = params;
    return ['comics', 'trading-cards'].includes(params.pub_categoryLevel1) ? params : rest;
  };

  it('counts each option with every other filter, but not its own group', () => {
    const urlQueryParams = {
      pub_categoryLevel1: 'comics',
      pub_universe: 'marvel',
      pub_gradeTimes10: '96,98',
    };
    // As sent to Sharetribe: the end of the range is not counted in there
    const countQuery = { ...urlQueryParams, pub_gradeTimes10: '96,99', minStock: 1 };
    expect(filterCountGroups({ countQuery, urlQueryParams, filters, keptParams })).toEqual([
      {
        key: 'categoryLevel1',
        options: ['comics', 'trading-cards'],
        query: { pub_universe: 'marvel', pub_gradeTimes10: '96,99', minStock: 1 },
      },
      // LEGO sets would drop the grade range, so it is counted without it
      {
        key: 'categoryLevel1',
        options: ['lego-sets'],
        query: { pub_universe: 'marvel', minStock: 1 },
      },
      {
        key: 'universe',
        options: ['marvel', 'dc'],
        query: { pub_categoryLevel1: 'comics', pub_gradeTimes10: '96,99', minStock: 1 },
      },
    ]);
  });

  it('asks nothing without a search', () => {
    expect(filterCountGroups({ countQuery: null, filters, keptParams })).toEqual([]);
  });
});
