const { createFilterCounts, cleanGroups } = require('./index');

// 5 items for sale
const ITEMS = [
  { universe: 'marvel', categoryLevel1: 'comics', gradingCompany: 'cgc' },
  { universe: 'marvel', categoryLevel1: 'comics', gradingCompany: 'cgc' },
  { universe: 'dc', categoryLevel1: 'comics' },
  { universe: 'marvel', categoryLevel1: 'action-figures', maker: 'hasbro' },
  { universe: 'star-wars', categoryLevel1: 'lego-sets', maker: 'lego' },
];
const BASE = { minStock: 1 };

// A search that filters like Sharetribe's
const fakeSdk = () => {
  const query = jest.fn(params => {
    const found = ITEMS.filter(item =>
      Object.entries(params)
        .filter(([name]) => name.startsWith('pub_'))
        .every(([name, value]) => value.split(',').includes(item[name.slice(4)]))
    );
    return Promise.resolve({
      data: {
        meta: { totalItems: found.length },
        data: found
          .slice(0, params.perPage)
          .map(publicData => ({ type: 'listing', attributes: { publicData } })),
      },
    });
  });
  return { listings: { query } };
};

const GROUPS = [
  { key: 'universe', options: ['marvel', 'dc', 'lotr'], query: BASE },
  { key: 'maker', options: ['hasbro', 'funko', 'lego'], query: BASE },
  {
    key: 'categoryLevel1',
    options: ['comics', 'lego-sets'],
    query: { ...BASE, pub_universe: 'marvel' },
  },
];
const COUNTS = [
  { marvel: 3, dc: 1, lotr: 0 },
  { hasbro: 1, funko: 0, lego: 1 },
  { comics: 2, 'lego-sets': 0 },
];

describe('item counts of the search filters (RR-12)', () => {
  it('counts a small search from one answer: one question for each different search', async () => {
    const sdk = fakeSdk();
    const counts = createFilterCounts({ getSdk: () => sdk });
    expect(await counts.countsFor(GROUPS)).toEqual(COUNTS);
    expect(sdk.listings.query).toHaveBeenCalledTimes(2);
  });

  it('gives the same counts when each option is asked for its totalItems', async () => {
    const sdk = fakeSdk();
    const counts = createFilterCounts({ getSdk: () => sdk, countFromOneAnswer: 2 });
    expect(await counts.countsFor(GROUPS)).toEqual(COUNTS);
    // Two searches, and one question for each of the 8 options
    expect(sdk.listings.query).toHaveBeenCalledTimes(10);
    expect(sdk.listings.query.mock.calls[1][0]).toMatchObject({
      minStock: 1,
      pub_universe: 'marvel',
      perPage: 1,
    });
  });

  it('keeps an answer for 5 minutes', async () => {
    const sdk = fakeSdk();
    let time = 0;
    const counts = createFilterCounts({ getSdk: () => sdk, now: () => time });
    await counts.countsFor(GROUPS);
    time = 5 * 60 * 1000 - 1;
    await counts.countsFor(GROUPS);
    expect(sdk.listings.query).toHaveBeenCalledTimes(2);
    time += 1;
    await counts.countsFor(GROUPS);
    expect(sdk.listings.query).toHaveBeenCalledTimes(4);
  });

  it('answers null and rests a minute after "too many requests"', async () => {
    const good = fakeSdk();
    let time = 0;
    let busy = true;
    const query = jest.fn(params =>
      busy ? Promise.reject({ status: 429 }) : good.listings.query(params)
    );
    const counts = createFilterCounts({ getSdk: () => ({ listings: { query } }), now: () => time });
    expect((await counts.countsFor(GROUPS))[0]).toEqual({ marvel: null, dc: null, lotr: null });
    expect(query).toHaveBeenCalledTimes(1);
    busy = false;
    time = 59 * 1000;
    await counts.countsFor(GROUPS);
    expect(query).toHaveBeenCalledTimes(1);
    time = 60 * 1000;
    expect(await counts.countsFor(GROUPS)).toEqual(COUNTS);
  });

  it('never asks more than its share of a minute', async () => {
    const sdk = fakeSdk();
    const counts = createFilterCounts({ getSdk: () => sdk, countFromOneAnswer: 2, perMinute: 4 });
    const found = await counts.countsFor(GROUPS);
    expect(sdk.listings.query).toHaveBeenCalledTimes(4);
    expect(found[0]).toEqual(COUNTS[0]);
    expect(found[2]).toEqual({ comics: null, 'lego-sets': null });
  });

  it('answers without the counts when Sharetribe is slow', async () => {
    const sdk = { listings: { query: () => new Promise(() => {}) } };
    const counts = createFilterCounts({ getSdk: () => sdk, answerMs: 5 });
    expect((await counts.countsFor(GROUPS))[1]).toEqual({ hasbro: null, funko: null, lego: null });
  });

  it('refuses anything but the filters, their options and a plain search', () => {
    const group = GROUPS[0];
    expect(cleanGroups(GROUPS)).toHaveLength(3);
    [
      null,
      [],
      Array(21).fill(group),
      [{ ...group, key: 'certNumber' }],
      [{ ...group, options: [] }],
      [{ ...group, options: ['a,b'] }],
      [{ ...group, query: { authorId: 'x' } }],
      [{ ...group, query: null }],
    ].forEach(bad => expect(cleanGroups(bad)).toBe(null));
  });
});
