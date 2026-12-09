const { createSearchCounts, cleanQuery, CACHE_MS } = require('./index');

const fakeSdk = totals => {
  const calls = [];
  return {
    calls,
    listings: {
      query: params => {
        calls.push(params);
        const total = totals(params);
        return total instanceof Error
          ? Promise.reject(total)
          : Promise.resolve({ data: { data: [], meta: { totalItems: total } } });
      },
    },
  };
};

const comics = { pub_categoryLevel1: 'comics', minStock: 1, stockMode: 'match-undefined' };

describe('capeswapSearchCounts (fix #3)', () => {
  it('lets through only listing filters, keywords, a price range and the stock rule', () => {
    expect(cleanQuery(comics)).toEqual(comics);
    expect(cleanQuery({ keywords: ' batman ', price: '0,5001' })).toEqual({
      keywords: 'batman',
      price: '0,5001',
    });
    expect(cleanQuery({ pub_listingType: ['sell-item', 'auction'] })).toEqual({
      pub_listingType: 'sell-item,auction',
    });
    expect(cleanQuery({ authorId: 'x' })).toBeNull();
    expect(cleanQuery({ include: 'author' })).toBeNull();
    expect(cleanQuery({ price: 'cheap' })).toBeNull();
    expect(cleanQuery({ minStock: 'all' })).toBeNull();
    expect(cleanQuery({ stockMode: 'anything' })).toBeNull();
    expect(cleanQuery({ keywords: 'x'.repeat(301) })).toBeNull();
    expect(cleanQuery({})).toBeNull();
    expect(cleanQuery(null)).toBeNull();
  });

  it('answers what it knows, counts the rest in line, and asks again only after an hour', async () => {
    let time = 0;
    const sdk = fakeSdk(params => (params.pub_categoryLevel1 === 'comics' ? 3 : 0));
    const counts = createSearchCounts({ getSdk: () => sdk, now: () => time, pause: () => null });
    const items = [
      { id: '/s?pub_categoryLevel1=comics', query: comics },
      { id: '/s?pub_categoryLevel1=statues', query: { ...comics, pub_categoryLevel1: 'statues' } },
      { id: 'bad', query: { authorId: 'x' } },
    ];

    expect(counts.countsFor(items)).toEqual({
      '/s?pub_categoryLevel1=comics': null,
      '/s?pub_categoryLevel1=statues': null,
    });
    await counts.drained();
    expect(sdk.calls).toHaveLength(2);
    expect(sdk.calls[0]).toMatchObject({ ...comics, perPage: 1 });

    // The same search with its parts in another order is the same search
    const again = [{ id: 'again', query: { stockMode: 'match-undefined', ...comics } }];
    expect(counts.countsFor([...items, ...again])).toEqual({
      '/s?pub_categoryLevel1=comics': 3,
      '/s?pub_categoryLevel1=statues': 0,
      again: 3,
    });
    await counts.drained();
    expect(sdk.calls).toHaveLength(2);

    // An hour later the old count is still given, and the search is counted again
    time = CACHE_MS;
    expect(counts.countsFor(items.slice(0, 1))).toEqual({ '/s?pub_categoryLevel1=comics': 3 });
    await counts.drained();
    expect(sdk.calls).toHaveLength(3);
  });

  it('asks once for a search wanted twice while in line, and keeps no failed count', async () => {
    let fail = true;
    const sdk = fakeSdk(() => (fail ? new Error('offline') : 5));
    const counts = createSearchCounts({ getSdk: () => sdk, pause: () => null });
    const items = [{ id: 'a', query: comics }];
    counts.countsFor(items);
    counts.countsFor(items);
    await counts.drained();
    expect(sdk.calls).toHaveLength(1);
    fail = false;
    expect(counts.countsFor(items)).toEqual({ a: null });
    await counts.drained();
    expect(counts.countsFor(items)).toEqual({ a: 5 });
  });
});
