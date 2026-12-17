/**
 * CapeSwap Price Check (Build 5): the places a price can come from, behind one interface.
 * Every listing and sale here is made up for the test only.
 */
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

const settings = require('../../../src/config/configCapeSwapBuying');
const core = require('../../../src/util/capeswapPriceCheckCore');
const {
  CAPESWAP_VALUE_RULES,
  saleListingMatchKey,
} = require('../../../src/util/capeswapValueCore');
const {
  KINDS,
  activeSearchOf,
  createSalesSource,
  createActiveSource,
  createRetailSource,
  createEstimateSource,
  createPriceSources,
  readPriceSources,
} = require('./sources');

const DAY = 86400000;
const NOW = Date.parse('2026-12-16T12:00:00.000Z');
const usd = amount => ({ amount, currency: 'USD' });
const daysAgo = days => new Date(NOW - days * DAY).toISOString();

const COMIC = {
  categoryLevel1: 'comics',
  itemIdentity: { brand: 'Marvel', line: 'The Amazing Spider-Man (1963)', edition: '' },
  itemNumber: '300',
  universe: 'marvel',
  condition: 'very-good',
};
const GRADED = { ...COMIC, gradingCompany: 'cgc', gradeScore: '9.8', certNumber: '4363925-001' };
const LEGO = { categoryLevel1: 'lego-sets', itemNumber: '75192', condition: 'new-sealed' };
const HOODIE = { categoryLevel1: 'apparel', universe: 'dc', condition: 'good' };

const MINE = '00000000-0000-4000-8000-0000000000a1';
const listingOf = (publicData, { id = MINE, price = 5000, state = 'published', title } = {}) => ({
  id: { uuid: id },
  type: 'listing',
  attributes: {
    title: title || 'Amazing Spider-Man #300 first Venom',
    state,
    price: price == null ? null : usd(price),
    publicData,
  },
});
const keyOf = publicData => core.priceCheckKeyOf(listingOf(publicData));

// A sold record as the server's list keeps it
const sale = (days, cents, publicData = COMIC, changes = {}) => ({
  v: 1,
  key: keyOf(publicData),
  title: 'A copy that sold',
  category: publicData.categoryLevel1,
  universe: publicData.universe || null,
  facts: { condition: publicData.condition },
  priceCents: cents,
  soldAt: daysAgo(days),
  photo: null,
  savedAt: daysAgo(days),
  txId: `order-${days}-${cents}`,
  saved: true,
  valueKey: saleListingMatchKey(listingOf(publicData)),
  ...changes,
});

const entriesOf = list => jest.fn(async () => list);
const SOURCE_IDS = ['capeswap-sales', 'capeswap-active', 'retail', 'capeswap-collection-value'];

// ================ The interface ================ //

describe('Price Check: one PriceSource interface', () => {
  const sources = createPriceSources({ entries: entriesOf([]), queryListings: jest.fn() });

  it("has exactly four sources, all CapeSwap's own", () => {
    expect(sources.map(s => s.id)).toEqual(SOURCE_IDS);
  });

  it('gives every source an id, a kind and a read', () => {
    sources.forEach(source => {
      expect(Object.keys(source).sort()).toEqual(['id', 'kind', 'read']);
      expect(source.id).toEqual(expect.any(String));
      expect(KINDS).toContain(source.kind);
      expect(source.read).toEqual(expect.any(Function));
    });
  });

  it('has one source of each kind: sold, active, retail, estimate', () => {
    expect(KINDS).toEqual(['sold', 'active', 'retail', 'estimate']);
    expect(sources.map(s => s.kind)).toEqual(['sold', 'active', 'retail', 'estimate']);
  });

  it('names each source the same on its own', () => {
    expect(createSalesSource({ entries: entriesOf([]) })).toMatchObject({
      id: 'capeswap-sales',
      kind: 'sold',
    });
    expect(createActiveSource({ queryListings: jest.fn() })).toMatchObject({
      id: 'capeswap-active',
      kind: 'active',
    });
    expect(createRetailSource()).toMatchObject({ id: 'retail', kind: 'retail' });
    expect(createEstimateSource({ entries: entriesOf([]) })).toMatchObject({
      id: 'capeswap-collection-value',
      kind: 'estimate',
    });
  });

  it('only the CapeSwap sales source is of the kind "sold"', () => {
    expect(sources.filter(s => s.kind === 'sold').map(s => s.id)).toEqual(['capeswap-sales']);
    expect(sources.find(s => s.id === 'capeswap-collection-value').kind).toBe('estimate');
  });
});

describe('Price Check: no outside sources', () => {
  const sourceText = fs.readFileSync(path.join(__dirname, 'sources.js'), 'utf8');
  const required = Array.from(sourceText.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)).map(
    match => match[1]
  );

  it('reads only files of this repository', () => {
    expect(required.length).toBeGreaterThan(0);
    required.forEach(name => expect(name.startsWith('.')).toBe(true));
  });

  it('has no address of another website and no network call in it', () => {
    expect(sourceText).not.toMatch(/https?:\/\//i);
    expect(sourceText).not.toMatch(/\bfetch\s*\(|axios|XMLHttpRequest|\.request\s*\(/);
    expect(sourceText).not.toMatch(/ebay|pricecharting|gocollect|covrprice|tcgplayer|bricklink/i);
  });

  it('reaches nowhere outside while every source is read', async () => {
    const spies = [
      jest.spyOn(http, 'request'),
      jest.spyOn(http, 'get'),
      jest.spyOn(https, 'request'),
      jest.spyOn(https, 'get'),
      ...(typeof global.fetch === 'function' ? [jest.spyOn(global, 'fetch')] : []),
    ];
    try {
      const entries = entriesOf([1, 2, 3, 4, 5].map(d => sale(d, 5000 + d)));
      const queryListings = jest.fn(async () => [listingOf(COMIC, { id: 'other-1' })]);
      const sources = createPriceSources({ entries, queryListings });
      const listing = listingOf({ ...COMIC, retailPrice: 150, releaseYear: 1988 });
      const read = await readPriceSources(sources, { listing, now: NOW });
      // Every source did answer, from what it was handed
      expect(read.sold.count).toBe(5);
      expect(read.active.count).toBe(1);
      expect(read.retail.retailCents).toBe(150);
      expect(read.estimate.sales).toBe(5);
      spies.forEach(spy => expect(spy).not.toHaveBeenCalled());
    } finally {
      spies.forEach(spy => spy.mockRestore());
    }
  });
});

// ================ CapeSwap sales ================ //

describe('Price Check: the CapeSwap sales source', () => {
  const read = (entries, publicData = COMIC, now = NOW) =>
    createSalesSource({ entries }).read({ listing: listingOf(publicData), now });

  it('answers null for a listing without a key, and does not read the sales', async () => {
    const entries = entriesOf([
      sale(1, 5000, HOODIE),
      sale(2, 5100, HOODIE),
      sale(3, 5200, HOODIE),
    ]);
    expect(await read(entries, HOODIE)).toBeNull();
    expect(await read(entries, { ...COMIC, itemNumber: '' })).toBeNull();
    expect(await read(entries, { ...COMIC, itemIdentity: undefined })).toBeNull();
    expect(
      await read(entries, { ...COMIC, gradingCompany: 'other', gradeScore: '9.8' })
    ).toBeNull();
    expect(await read(entries, { ...COMIC, gradeScore: '9.8' })).toBeNull();
    expect(entries).not.toHaveBeenCalled();
  });

  it('answers null without the list of sales', async () => {
    expect(await read(entriesOf(null))).toBeNull();
  });

  it('answers the count, the numbers, the last sold and the suggested range', async () => {
    const entries = entriesOf([
      sale(3, 5200),
      sale(10, 4000),
      sale(40, 9000),
      sale(100, 4800),
      sale(200, 5000),
      sale(300, 6100),
    ]);
    const answer = await read(entries);
    expect(Object.keys(answer).sort()).toEqual(['count', 'lastSold', 'stats', 'suggested']);
    expect(answer.count).toBe(6);
    expect(answer.stats).toEqual({
      count: 6,
      middle: 5100,
      low: 4000,
      high: 9000,
      from: daysAgo(300).slice(0, 10),
      to: daysAgo(3).slice(0, 10),
    });
    expect(answer.lastSold).toEqual([
      { soldOn: daysAgo(3).slice(0, 10), amount: 5200, facts: { condition: 'very-good' } },
      { soldOn: daysAgo(10).slice(0, 10), amount: 4000, facts: { condition: 'very-good' } },
      { soldOn: daysAgo(40).slice(0, 10), amount: 9000, facts: { condition: 'very-good' } },
      { soldOn: daysAgo(100).slice(0, 10), amount: 4800, facts: { condition: 'very-good' } },
      { soldOn: daysAgo(200).slice(0, 10), amount: 5000, facts: { condition: 'very-good' } },
    ]);
    expect(answer.suggested).toEqual({ low: 4800, high: 6100, count: 6 });
  });

  it('gives no numbers with 2 sales, but still lists them', async () => {
    const answer = await read(entriesOf([sale(3, 5200), sale(10, 4000)]));
    expect(answer.count).toBe(2);
    expect(answer.stats).toBeNull();
    expect(answer.suggested).toBeNull();
    expect(answer.lastSold.map(row => row.amount)).toEqual([5200, 4000]);
  });

  it('gives the numbers with 3 sales, and a suggested range only with 5', async () => {
    const three = await read(entriesOf([sale(3, 5200), sale(10, 4000), sale(20, 4600)]));
    expect(three.stats).toMatchObject({ count: 3, middle: 4600, low: 4000, high: 5200 });
    expect(three.suggested).toBeNull();
    const four = await read(entriesOf([1, 2, 3, 4].map(d => sale(d, 5000 + d))));
    expect(four.suggested).toBeNull();
    const five = await read(entriesOf([1, 2, 3, 4, 5].map(d => sale(d, 5000 + d))));
    expect(five.suggested).toMatchObject({ count: 5 });
  });

  it('answers zero sales, not null, for an item nobody sold yet', async () => {
    const answer = await read(entriesOf([sale(3, 5200, LEGO)]));
    expect(answer).toEqual({ count: 0, stats: null, lastSold: [], suggested: null });
  });

  it('counts only the same item: never a graded copy with an ungraded one', async () => {
    const entries = entriesOf([
      sale(1, 5000),
      sale(2, 5100),
      sale(3, 90000, GRADED),
      sale(4, 95000, GRADED),
      sale(5, 99000, GRADED),
      sale(6, 70000, { ...GRADED, gradeScore: '9.6' }),
      sale(7, 80000, { ...GRADED, gradingCompany: 'cbcs' }),
      sale(8, 100, { ...COMIC, itemNumber: '301' }),
      sale(9, 200, HOODIE),
    ]);
    const raw = await read(entries);
    expect(raw.lastSold.map(row => row.amount)).toEqual([5000, 5100]);
    expect(raw.stats).toBeNull();
    const graded = await read(entries, GRADED);
    expect(graded.lastSold.map(row => row.amount)).toEqual([90000, 95000, 99000]);
    expect(graded.stats).toMatchObject({ count: 3, middle: 95000, low: 90000, high: 99000 });
  });

  it('never matches on the title', async () => {
    const title = 'Amazing Spider-Man #300 first Venom';
    const entries = entriesOf([
      sale(1, 5000, HOODIE, { title }),
      sale(2, 5100, { ...COMIC, itemNumber: '299' }, { title }),
      sale(3, 5200, { ...COMIC, itemNumber: '299' }, { title }),
    ]);
    expect((await read(entries)).count).toBe(0);
  });

  it('counts only the last 12 months, and never an order whose record must go', async () => {
    const entries = entriesOf([
      sale(1, 5000),
      sale(364, 5100),
      sale(366, 5200),
      sale(2, 5300, COMIC, { remove: true }),
      { txId: 'order-gone', remove: true },
    ]);
    const answer = await read(entries);
    expect(answer.count).toBe(2);
    expect(answer.stats).toBeNull();
    expect(answer.lastSold.map(row => row.amount)).toEqual([5000, 5100]);
  });

  it('shows at most 5 last sold, and no order, listing or person with them', async () => {
    const entries = entriesOf([1, 2, 3, 4, 5, 6, 7, 8].map(d => sale(d, 5000 + d)));
    const answer = await read(entries);
    expect(answer.count).toBe(8);
    expect(answer.lastSold).toHaveLength(5);
    answer.lastSold.forEach(row => {
      expect(Object.keys(row).sort()).toEqual(['amount', 'facts', 'soldOn']);
    });
    expect(JSON.stringify(answer)).not.toMatch(/order-|txId|valueKey|A copy that sold/);
  });

  it('only ever shows amounts that were really paid', async () => {
    const paid = [4000, 4600, 5200, 6100, 9000];
    const answer = await read(entriesOf(paid.map((cents, i) => sale(i + 1, cents))));
    answer.lastSold.forEach(row => expect(paid).toContain(row.amount));
    expect(paid).toContain(answer.stats.low);
    expect(paid).toContain(answer.stats.high);
    expect(paid).toContain(answer.suggested.low);
    expect(paid).toContain(answer.suggested.high);
  });
});

// ================ CapeSwap active listings ================ //

describe('Price Check: the CapeSwap active listings source', () => {
  const others = [
    listingOf(COMIC, { id: 'other-1', price: 5200 }),
    listingOf(COMIC, { id: 'other-2', price: 4700 }),
    listingOf({ ...COMIC, itemNumber: '#300' }, { id: 'other-3', price: 6100 }),
  ];
  const read = (found, publicData = COMIC, options) => {
    const queryListings = jest.fn(async () => found);
    const source = createActiveSource({ queryListings });
    return source
      .read({ listing: listingOf(publicData, options), now: NOW })
      .then(answer => ({ answer, queryListings }));
  };

  it('asks for live listings of the same category and item number, however it was typed', async () => {
    const { queryListings } = await read(others);
    expect(queryListings).toHaveBeenCalledTimes(1);
    const [params] = queryListings.mock.calls[0];
    expect(params.pub_categoryLevel1).toBe('comics');
    expect(params.pub_itemNumber.split(',')).toEqual(expect.arrayContaining(['300', '#300']));
    expect(params.minStock).toBe(1);
    expect(params.perPage).toBeGreaterThanOrEqual(50);
  });

  it('asks with the number cleaned up, and LEGO\'s "-1" ending as well', async () => {
    const typed = await read([], { ...COMIC, itemNumber: 'No. 0300' });
    expect(typed.queryListings.mock.calls[0][0].pub_itemNumber.split(',')).toEqual(
      expect.arrayContaining(['300', '#300'])
    );
    const lego = await read([], { ...LEGO, itemNumber: '75192-1' });
    const [params] = lego.queryListings.mock.calls[0];
    expect(params.pub_categoryLevel1).toBe('lego-sets');
    expect(params.pub_itemNumber.split(',')).toEqual(
      expect.arrayContaining(['75192', '#75192', '75192-1'])
    );
  });

  it('does not ask with the title, the price or anything about a person', async () => {
    const { queryListings } = await read(others, GRADED);
    const [params] = queryListings.mock.calls[0];
    expect(params).not.toHaveProperty('keywords');
    expect(params).not.toHaveProperty('price');
    expect(params).not.toHaveProperty('authorId');
    expect(JSON.stringify(params)).not.toMatch(/Venom|author|user/i);
  });

  it('answers the count, the lowest price and the search', async () => {
    const { answer } = await read(others);
    expect(Object.keys(answer).sort()).toEqual(['count', 'lowest', 'search']);
    expect(answer.count).toBe(3);
    expect(answer.lowest).toBe(4700);
    expect(answer.search.pub_categoryLevel1).toBe('comics');
    expect(answer.search.pub_itemNumber.split(',')).toEqual(
      expect.arrayContaining(['300', '#300'])
    );
    expect(JSON.stringify(answer)).not.toMatch(/other-\d/);
  });

  it('leaves out the listing itself', async () => {
    const found = [listingOf(COMIC, { id: MINE, price: 100 }), ...others];
    const { answer } = await read(found);
    expect(answer).toMatchObject({ count: 3, lowest: 4700 });
    // Also when the listing's own ID is plain text
    const queryListings = jest.fn(async () => found);
    const plain = { ...listingOf(COMIC), id: MINE };
    const again = await createActiveSource({ queryListings }).read({ listing: plain });
    expect(again).toMatchObject({ count: 3, lowest: 4700 });
  });

  it('counts only the same key', async () => {
    const found = [
      ...others,
      // The same number in the same category, but another series, variant or grade
      listingOf(
        { ...COMIC, itemIdentity: { line: 'Uncanny X-Men (1963)' } },
        { id: 'x-1', price: 100 }
      ),
      listingOf(
        { ...COMIC, itemIdentity: { ...COMIC.itemIdentity, edition: 'Newsstand' } },
        { id: 'x-2', price: 200 }
      ),
      listingOf(GRADED, { id: 'x-3', price: 300 }),
      listingOf({ ...COMIC, gradeScore: '9.8' }, { id: 'x-4', price: 400 }),
      listingOf({ categoryLevel1: 'comics', itemNumber: '300' }, { id: 'x-5', price: 500 }),
      listingOf({ ...LEGO, itemNumber: '300' }, { id: 'x-6', price: 600 }),
    ];
    const { answer } = await read(found);
    expect(answer).toMatchObject({ count: 3, lowest: 4700 });
  });

  it('counts graded copies only with the same grading company and score', async () => {
    const found = [
      listingOf(GRADED, { id: 'g-1', price: 90000 }),
      listingOf({ ...GRADED, gradeScore: '9.80', certNumber: '1' }, { id: 'g-2', price: 95000 }),
      listingOf({ ...GRADED, gradeScore: '9.6' }, { id: 'g-3', price: 100 }),
      listingOf({ ...GRADED, gradingCompany: 'cbcs' }, { id: 'g-4', price: 200 }),
      listingOf(COMIC, { id: 'g-5', price: 300 }),
    ];
    const { answer, queryListings } = await read(found, GRADED);
    expect(answer).toMatchObject({ count: 2, lowest: 90000 });
    // The key decides, so the question is not narrowed to one grading company
    expect(queryListings.mock.calls[0][0]).not.toHaveProperty('pub_gradingCompany');
    // The search a shopper is sent to is
    expect(answer.search.pub_gradingCompany).toBe('cgc');
  });

  it('leaves out what is not live, has no price or is not in US dollars', async () => {
    const found = [
      ...others,
      listingOf(COMIC, { id: 'x-1', price: 100, state: 'closed' }),
      listingOf(COMIC, { id: 'x-2', price: null }),
      { ...listingOf(COMIC, { id: 'x-3' }), attributes: { state: 'published', publicData: COMIC } },
      {
        ...listingOf(COMIC, { id: 'x-4' }),
        attributes: {
          state: 'published',
          publicData: COMIC,
          price: { amount: 100, currency: 'EUR' },
        },
      },
      null,
    ];
    const { answer } = await read(found);
    expect(answer).toMatchObject({ count: 3, lowest: 4700 });
  });

  it('answers null when there are no others', async () => {
    expect((await read([])).answer).toBeNull();
    expect((await read(null)).answer).toBeNull();
    expect((await read([listingOf(COMIC, { id: MINE })])).answer).toBeNull();
  });

  it('answers null for a listing without a key, and asks nothing', async () => {
    const found = [listingOf(HOODIE, { id: 'other-1' }), listingOf(HOODIE, { id: 'other-2' })];
    for (const publicData of [
      HOODIE,
      { ...COMIC, itemNumber: '' },
      { ...COMIC, itemIdentity: undefined },
      { ...COMIC, gradingCompany: 'other', gradeScore: '9.8' },
      { ...COMIC, certNumber: '4363925-001' },
    ]) {
      const { answer, queryListings } = await read(found, publicData);
      expect(answer).toBeNull();
      expect(queryListings).not.toHaveBeenCalled();
    }
  });

  it('gives the search of a listing: its category and number, and its grading company', () => {
    expect(activeSearchOf(listingOf(COMIC))).toEqual({
      pub_categoryLevel1: 'comics',
      pub_itemNumber: expect.stringContaining('300'),
    });
    expect(activeSearchOf(listingOf(GRADED))).toEqual({
      pub_categoryLevel1: 'comics',
      pub_itemNumber: expect.stringContaining('300'),
      pub_gradingCompany: 'cgc',
    });
    expect(activeSearchOf(listingOf({ ...COMIC, itemNumber: '' }))).toBeNull();
    expect(activeSearchOf(listingOf({ itemNumber: '300' }))).toBeNull();
    expect(activeSearchOf(null)).toBeNull();
  });
});

// ================ Retail ================ //

describe('Price Check: the retail source', () => {
  const read = publicData =>
    createRetailSource().read({ listing: listingOf(publicData), now: NOW });

  it('answers the retail price and release year the seller gave', async () => {
    expect(await read({ ...LEGO, retailPrice: 84999, releaseYear: 2017 })).toEqual({
      retailCents: 84999,
      releaseYear: '2017',
    });
    expect(await read({ ...LEGO, retailPrice: 84999, releaseYear: '2017' })).toEqual({
      retailCents: 84999,
      releaseYear: '2017',
    });
  });

  it('answers the retail price without a year', async () => {
    expect(await read({ ...LEGO, retailPrice: 84999 })).toEqual({
      retailCents: 84999,
      releaseYear: null,
    });
    expect(await read({ ...LEGO, retailPrice: 84999, releaseYear: 'last year' })).toEqual({
      retailCents: 84999,
      releaseYear: null,
    });
  });

  it('answers null without a retail price: nothing is looked up or guessed', async () => {
    expect(await read(LEGO)).toBeNull();
    expect(await read({ ...LEGO, releaseYear: 2017 })).toBeNull();
    expect(await read({ ...LEGO, retailPrice: 0 })).toBeNull();
    expect(await read({ ...LEGO, retailPrice: -5 })).toBeNull();
    expect(await read({ ...LEGO, retailPrice: '84999' })).toBeNull();
    expect(await read({ ...LEGO, retailPrice: 849.99 })).toBeNull();
    expect(await createRetailSource().read({ listing: null })).toBeNull();
  });

  it('needs no key: a hoodie has a retail price too', async () => {
    expect(await read({ ...HOODIE, retailPrice: 6000 })).toEqual({
      retailCents: 6000,
      releaseYear: null,
    });
  });
});

// ================ The collection estimator ================ //

describe('Price Check: the collection estimator source', () => {
  const read = (entries, publicData = COMIC, now = NOW) =>
    createEstimateSource({ entries }).read({ listing: listingOf(publicData), now });

  it('is an estimate, never a sale', () => {
    expect(createEstimateSource({ entries: entriesOf([]) }).kind).toBe('estimate');
    expect(createEstimateSource({ entries: entriesOf([]) }).kind).not.toBe('sold');
  });

  it("follows the collection's own rule: 3 sales in 90 days", () => {
    expect(CAPESWAP_VALUE_RULES).toEqual({ windowDays: 90, minSales: 3 });
  });

  it('answers the middle price of 3 sales in the last 90 days', async () => {
    const entries = entriesOf([sale(5, 5200), sale(40, 4000), sale(89, 4600)]);
    expect(await read(entries)).toEqual({ amount: 4600, sales: 3, days: 90 });
  });

  it('answers null with 2 sales', async () => {
    expect(await read(entriesOf([sale(5, 5200), sale(40, 4000)]))).toBeNull();
    expect(await read(entriesOf([]))).toBeNull();
  });

  it('does not count a sale from more than 90 days back', async () => {
    const entries = entriesOf([sale(5, 5200), sale(40, 4000), sale(91, 4600)]);
    expect(await read(entries)).toBeNull();
    // Price Check's own 12 months do count it: the two rules are kept apart
    const sold = await createSalesSource({ entries }).read({ listing: listingOf(COMIC), now: NOW });
    expect(sold.count).toBe(3);
  });

  it('counts only the same item in similar condition, and never an order whose record must go', async () => {
    const entries = entriesOf([
      sale(5, 5200),
      sale(6, 4000),
      sale(7, 100, { ...COMIC, condition: 'fair' }),
      sale(8, 200, { ...COMIC, itemNumber: '301' }),
      sale(9, 300, GRADED),
      sale(10, 400, COMIC, { remove: true }),
      sale(11, 500, COMIC, { valueKey: null }),
    ]);
    expect(await read(entries)).toBeNull();
  });

  it('answers null for an item it can not identify, and does not read the sales', async () => {
    const entries = entriesOf([sale(1, 1, HOODIE), sale(2, 2, HOODIE), sale(3, 3, HOODIE)]);
    expect(await read(entries, HOODIE)).toBeNull();
    expect(entries).not.toHaveBeenCalled();
  });

  it('answers null without the list of sales', async () => {
    expect(await read(entriesOf(null))).toBeNull();
  });
});

// ================ Asking the sources ================ //

describe('Price Check: asking the sources', () => {
  const fake = (kind, answer, id = `fake-${kind}`) => ({
    id,
    kind,
    read: jest.fn(async () => answer),
  });
  const about = { listing: listingOf(COMIC), now: NOW };

  it('asks every kind by default', async () => {
    const sources = KINDS.map(kind => fake(kind, { from: kind }));
    expect(await readPriceSources(sources, about)).toEqual({
      sold: { from: 'sold' },
      active: { from: 'active' },
      retail: { from: 'retail' },
      estimate: { from: 'estimate' },
    });
    sources.forEach(source => {
      expect(source.read).toHaveBeenCalledTimes(1);
      expect(source.read).toHaveBeenCalledWith(about);
    });
  });

  it('asks only the wanted kinds', async () => {
    const sources = KINDS.map(kind => fake(kind, { from: kind }));
    const read = await readPriceSources(sources, about, ['sold', 'active', 'retail']);
    expect(Object.keys(read).sort()).toEqual(['active', 'retail', 'sold']);
    expect(read).not.toHaveProperty('estimate');
    expect(sources[3].read).not.toHaveBeenCalled();
    const one = await readPriceSources(sources, about, ['retail']);
    expect(one).toEqual({ retail: { from: 'retail' } });
    expect(sources[0].read).toHaveBeenCalledTimes(1);
  });

  it('does not ask the estimator when only shown kinds are wanted, with the real sources', async () => {
    const entries = entriesOf([sale(1, 5000), sale(2, 5100), sale(3, 5200)]);
    const sources = createPriceSources({ entries, queryListings: jest.fn(async () => []) });
    const estimate = jest.spyOn(sources[3], 'read');
    const read = await readPriceSources(sources, about, ['sold', 'active', 'retail']);
    expect(estimate).not.toHaveBeenCalled();
    expect(read).toEqual({
      sold: expect.objectContaining({ count: 3 }),
      active: null,
      retail: null,
    });
  });

  it('answers null for a source that fails, and the others still answer', async () => {
    const sources = [
      { id: 'breaks', kind: 'sold', read: jest.fn(async () => Promise.reject(new Error('down'))) },
      {
        id: 'throws',
        kind: 'active',
        read: jest.fn(() => {
          throw new Error('broken');
        }),
      },
      fake('retail', { retailCents: 150, releaseYear: null }),
      fake('estimate', { amount: 5000, sales: 3, days: 90 }),
    ];
    expect(await readPriceSources(sources, about)).toEqual({
      sold: null,
      active: null,
      retail: { retailCents: 150, releaseYear: null },
      estimate: { amount: 5000, sales: 3, days: 90 },
    });
  });

  it('answers null for the real sources when Sharetribe fails, one by one', async () => {
    const entries = jest.fn(async () => {
      throw Object.assign(new Error('down'), { status: 503 });
    });
    const queryListings = jest.fn(async () => [listingOf(COMIC, { id: 'other-1', price: 4700 })]);
    const sources = createPriceSources({ entries, queryListings });
    const listing = listingOf({ ...COMIC, retailPrice: 150 });
    expect(await readPriceSources(sources, { listing, now: NOW })).toEqual({
      sold: null,
      active: expect.objectContaining({ count: 1, lowest: 4700 }),
      retail: { retailCents: 150, releaseYear: null },
      estimate: null,
    });
  });

  it('never asks a source of a kind it does not know', async () => {
    const outside = fake('ebay', { amount: 1 });
    const unnamed = { id: 'no-kind', read: jest.fn(async () => ({ amount: 1 })) };
    const sources = [fake('sold', { count: 0 }), outside, unnamed, null];
    const read = await readPriceSources(sources, about, [...KINDS, 'ebay', undefined]);
    expect(read).toEqual({ sold: { count: 0 } });
    expect(outside.read).not.toHaveBeenCalled();
    expect(unnamed.read).not.toHaveBeenCalled();
  });

  it('answers nothing for no sources', async () => {
    expect(await readPriceSources([], about)).toEqual({});
    expect(await readPriceSources(null, about)).toEqual({});
  });

  it('never lets an estimate show up as a sale', async () => {
    // Three recent sales of the item in another grade of slab: the estimator's looser rule
    // matches them (the same score band), the strict key does not
    const entries = entriesOf([
      sale(1, 80000, { ...GRADED, gradeScore: '9.6' }),
      sale(2, 82000, { ...GRADED, gradeScore: '9.6' }),
      sale(3, 84000, { ...GRADED, gradeScore: '9.6' }),
    ]);
    const sources = createPriceSources({ entries, queryListings: jest.fn(async () => []) });
    const read = await readPriceSources(sources, { listing: listingOf(GRADED), now: NOW });
    expect(read.estimate).toEqual({ amount: 82000, sales: 3, days: 90 });
    expect(read.sold).toEqual({ count: 0, stats: null, lastSold: [], suggested: null });
    expect(JSON.stringify(read.sold)).not.toContain('82000');
  });

  it("holds the owner's numbers the sources work with", () => {
    expect(settings.priceCheck.minSales).toBe(3);
    expect(settings.priceCheck.suggestMinSales).toBe(5);
    expect(settings.priceCheck.lastSoldRows).toBe(5);
  });
});
