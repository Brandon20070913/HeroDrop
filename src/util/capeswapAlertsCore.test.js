/**
 * CapeSwap alerts (Build 7, switch ALERTS): the rules the website and the server share.
 */
const core = require('./capeswapAlertsCore');

const L1 = '00000000-0000-4000-8000-0000000000a1';
const L2 = '00000000-0000-4000-8000-0000000000a2';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const T0 = Date.parse('2026-12-17T10:00:00.000Z');
const at = ms => new Date(ms).toISOString();

const listing = (title, { price = 6000, publicData = {}, description = '', id = L1 } = {}) => ({
  id,
  attributes: {
    title,
    description,
    price: { amount: price, currency: 'USD' },
    publicData,
  },
});

const empty = () => core.alertsOf(null);

describe('what a saved search keeps', () => {
  it('keeps the words, the price and the filters, and drops the rest', () => {
    expect(
      core.cleanQuery({
        keywords: '  LEGO   Toothless ',
        pub_categoryLevel1: 'building-sets',
        price: '10,200',
        sort: 'createdAt',
        page: 3,
        bounds: 'x',
        sold: '1',
      })
    ).toEqual({ keywords: 'LEGO Toothless', price: '10,200', pub_categoryLevel1: 'building-sets' });
  });

  it('answers null when nothing is left to look for', () => {
    expect(core.cleanQuery({ sort: 'price', page: 2 })).toBe(null);
    expect(core.cleanQuery({ keywords: '   ' })).toBe(null);
    expect(core.cleanQuery(null)).toBe(null);
    expect(core.cleanQuery({ price: 'cheap' })).toBe(null);
  });

  it('sees the same search as the same alert, whatever the order or the capitals', () => {
    const a = core.cleanQuery({ keywords: 'Lego', pub_universe: 'marvel' });
    const b = core.cleanQuery({ pub_universe: 'marvel', keywords: 'lego' });
    expect(core.queryKeyOf(a)).toBe(core.queryKeyOf(b));
  });
});

describe('does a listing fit a saved search', () => {
  it('follows the grade, maker and offers filters (RR-12)', () => {
    const graded = {
      attributes: { title: 'Amazing Spider-Man 300', publicData: { gradeTimes10: 98 } },
    };
    expect(core.searchFits({ pub_gradeTimes10: '96,98' }, graded)).toBe(true);
    expect(core.searchFits({ pub_gradeTimes10: '90,96' }, graded)).toBe(false);
    expect(core.searchFits({ pub_maker: 'lego' }, graded)).toBe(false);
    // A listing without an answer accepts offers
    expect(core.searchFits({ pub_capeswapOffersOff: 'false' }, graded)).toBe(true);
    const noOffers = { attributes: { publicData: { capeswapOffersOff: true } } };
    expect(core.searchFits({ pub_capeswapOffersOff: 'false' }, noOffers)).toBe(false);
    // Nobody searches for the filter's own number
    expect(core.searchFits({ keywords: '98' }, graded)).toBe(false);
  });

  it('needs every word, in the title, the description or the seller’s answers', () => {
    const item = listing('LEGO Icons Toothless 10375', { description: 'Sealed box.' });
    expect(core.searchFits({ keywords: 'lego toothless' }, item)).toBe(true);
    expect(core.searchFits({ keywords: 'toothless sealed' }, item)).toBe(true);
    expect(core.searchFits({ keywords: 'lego batman' }, item)).toBe(false);
    expect(
      core.searchFits(
        { keywords: 'dreamworks' },
        listing('Toothless', { publicData: { line: 'DreamWorks' } })
      )
    ).toBe(true);
  });

  it('finds a name written apart, together or with a dash', () => {
    const dashed = listing('The Amazing Spider-Man #300');
    expect(core.searchFits({ keywords: 'spiderman 300' }, dashed)).toBe(true);
    expect(core.searchFits({ keywords: 'spider man' }, dashed)).toBe(true);
    expect(core.searchFits({ keywords: 'spider-man' }, listing('Spiderman poster'))).toBe(true);
    expect(core.searchFits({ keywords: 'spider-man' }, listing('Spider Man poster'))).toBe(true);
  });

  it('finds one and many of the same word', () => {
    expect(core.searchFits({ keywords: 'figures' }, listing('Batman figure'))).toBe(true);
    expect(core.searchFits({ keywords: 'figure' }, listing('Batman figures'))).toBe(true);
  });

  it('keeps to the price range', () => {
    const item = listing('Ring', { price: 5000 });
    expect(core.searchFits({ price: '10,50' }, item)).toBe(true);
    expect(core.searchFits({ price: '51,90' }, item)).toBe(false);
  });

  it('keeps to the filters', () => {
    const item = listing('Ring', {
      publicData: {
        categoryLevel1: 'comics',
        universe: 'marvel',
        factTags: ['sealed', 'first'],
        year: 1991,
      },
    });
    expect(core.searchFits({ pub_categoryLevel1: 'comics' }, item)).toBe(true);
    expect(core.searchFits({ pub_categoryLevel1: 'toys' }, item)).toBe(false);
    expect(core.searchFits({ pub_universe: 'dc,marvel' }, item)).toBe(true);
    expect(core.searchFits({ pub_factTags: 'has_all:sealed,first' }, item)).toBe(true);
    expect(core.searchFits({ pub_factTags: 'has_all:sealed,signed' }, item)).toBe(false);
    expect(core.searchFits({ pub_factTags: 'has_any:signed,sealed' }, item)).toBe(true);
    expect(core.searchFits({ pub_year: '1990,1995' }, item)).toBe(true);
    expect(core.searchFits({ pub_year: '2000,2005' }, item)).toBe(false);
    expect(core.searchFits({ pub_grade: 'raw' }, item)).toBe(false);
  });

  it('keeps to the exact item number', () => {
    const item = listing('LEGO Toothless', { publicData: { itemNumber: '#10375' } });
    expect(core.searchFits({ exact: '10375' }, item)).toBe(true);
    expect(core.searchFits({ exact: '10376' }, item)).toBe(false);
  });

  it('never fits an empty search', () => {
    expect(core.searchFits({}, listing('Ring'))).toBe(false);
    expect(core.searchFits(null, listing('Ring'))).toBe(false);
  });
});

describe('another one of a sold item', () => {
  const sold = listing('LEGO Icons Toothless 10375', {
    publicData: { categoryLevel1: 'building-sets', itemNumber: '10375' },
  });

  it('knows the item by its number and its category', () => {
    const item = core.itemOf(sold);
    expect(item.number).toBe('10375');
    expect(item.category).toBe('building-sets');
    const same = listing('Toothless set, new', {
      id: L2,
      publicData: { categoryLevel1: 'building-sets', itemNumber: '10375-1' },
    });
    expect(core.itemFits(item, same)).toBe(true);
    expect(
      core.itemFits(
        item,
        listing('Toothless set', {
          publicData: { categoryLevel1: 'building-sets', itemNumber: '10376' },
        })
      )
    ).toBe(false);
    expect(
      core.itemFits(
        item,
        listing('Toothless', { publicData: { categoryLevel1: 'comics', itemNumber: '10375' } })
      )
    ).toBe(false);
  });

  it('takes a title that names the number when the seller left the number field empty', () => {
    const item = core.itemOf(sold);
    expect(
      core.itemFits(
        item,
        listing('LEGO 10375 Toothless', { publicData: { categoryLevel1: 'building-sets' } })
      )
    ).toBe(true);
    expect(
      core.itemFits(
        item,
        listing('LEGO Toothless', { publicData: { categoryLevel1: 'building-sets' } })
      )
    ).toBe(false);
  });

  it('falls back to every strong word of the title, in the same category', () => {
    const item = core.itemOf(
      listing('The Batman of Gotham poster', { publicData: { categoryLevel1: 'art' } })
    );
    expect(item.number).toBe(null);
    expect(item.words).toBe('batman gotham poster');
    expect(
      core.itemFits(
        item,
        listing('Gotham Batman poster, framed', { publicData: { categoryLevel1: 'art' } })
      )
    ).toBe(true);
    expect(
      core.itemFits(item, listing('Batman poster', { publicData: { categoryLevel1: 'art' } }))
    ).toBe(false);
    expect(
      core.itemFits(
        item,
        listing('Gotham Batman poster', { publicData: { categoryLevel1: 'toys' } })
      )
    ).toBe(false);
  });

  it('has nothing to look for in a one-word title without a number', () => {
    expect(core.itemOf(listing('Poster'))).toBe(null);
  });
});

describe('does a new listing fit a wish', () => {
  const wish = {
    id: 'w1',
    title: 'Spider-Man #300',
    category: 'comics',
    maxPrice: { amount: 50000, currency: 'USD' },
  };

  it('needs every word of the wish in the title, the category and the top price', () => {
    const pub = { categoryLevel1: 'comics' };
    expect(
      core.wishFits(wish, listing('Amazing Spider-Man #300 CGC', { price: 45000, publicData: pub }))
    ).toBe(true);
    expect(
      core.wishFits(wish, listing('Amazing Spider-Man #301', { price: 45000, publicData: pub }))
    ).toBe(false);
    expect(
      core.wishFits(wish, listing('Amazing Spider-Man #300', { price: 60000, publicData: pub }))
    ).toBe(false);
    expect(
      core.wishFits(
        wish,
        listing('Spider-Man #300 poster', { price: 2000, publicData: { categoryLevel1: 'art' } })
      )
    ).toBe(false);
  });

  it('takes any category and any price when the wish names none', () => {
    const open = { id: 'w2', title: 'Toothless', category: null, maxPrice: null };
    expect(core.wishFits(open, listing('LEGO Toothless', { price: 999900 }))).toBe(true);
  });
});

describe('a price drop', () => {
  it('counts from 5 percent', () => {
    expect(core.priceDropOf(10000, 9500)).toBe(5);
    expect(core.priceDropOf(10000, 9501)).toBe(null);
    expect(core.priceDropOf(10000, 7000)).toBe(30);
    expect(core.priceDropOf(10000, 11000)).toBe(null);
    expect(core.priceDropOf(0, 0)).toBe(null);
    expect(core.priceDropOf(null, 9000)).toBe(null);
  });
});

describe('a member’s saved alerts', () => {
  it('saves one, and never the same one twice', () => {
    const first = core.withAlert(
      empty(),
      { kind: 'search', query: { keywords: 'lego' }, label: 'lego' },
      { now: T0, id: 'aaaaaaaa01' }
    );
    expect(first.existed).toBe(false);
    expect(first.state.saved).toEqual([
      {
        id: 'aaaaaaaa01',
        label: 'lego',
        at: at(T0),
        paused: false,
        kind: 'search',
        query: { keywords: 'lego' },
      },
    ]);
    const again = core.withAlert(
      first.state,
      { kind: 'search', query: { keywords: 'LEGO' }, label: 'x' },
      { now: T0, id: 'aaaaaaaa02' }
    );
    expect(again.existed).toBe(true);
    expect(again.id).toBe('aaaaaaaa01');
    expect(again.state.saved).toHaveLength(1);
  });

  it('stops at 25', () => {
    let state = empty();
    for (let i = 0; i < 25; i += 1) {
      state = core.withAlert(
        state,
        { kind: 'search', query: { keywords: `word${i}` } },
        { now: T0, id: `id${`${i}`.padStart(6, '0')}` }
      ).state;
    }
    expect(state.saved).toHaveLength(25);
    expect(
      core.withAlert(state, { kind: 'search', query: { keywords: 'one more' } }, { now: T0 })
    ).toEqual({
      problem: 'limit',
    });
  });

  it('says so when there is nothing to look for', () => {
    expect(core.withAlert(empty(), { kind: 'search', query: { sort: 'x' } })).toEqual({
      problem: 'nothing',
    });
    expect(
      core.withAlert(empty(), { kind: 'item', item: { key: null, number: null, words: '' } })
    ).toEqual({
      problem: 'nothing',
    });
  });

  it('pauses and deletes, and a deleted alert takes its finds along', () => {
    let state = core.withAlert(
      empty(),
      { kind: 'search', query: { keywords: 'lego' } },
      { now: T0, id: 'aaaaaaaa01' }
    ).state;
    state = core.withMatches(state, [{ k: 'a:aaaaaaaa01', l: L1, r: 'new', t: at(T0) }]).state;
    expect(core.withPaused(state, 'aaaaaaaa01', true).saved[0].paused).toBe(true);
    const after = core.withoutAlert(state, 'aaaaaaaa01');
    expect(after.saved).toEqual([]);
    expect(after.matches).toEqual([]);
  });

  it('reads whatever was saved without breaking', () => {
    const state = core.alertsOf({
      capeswapAlerts: {
        saved: [
          { id: 'x' },
          'nope',
          { id: 'aaaaaaaa01', kind: 'search', query: { keywords: 'ok' }, at: at(T0) },
        ],
        matches: [{ k: 'bad' }, { k: 'h:' + L1, l: L1, r: 'drop', t: at(T0), p: 5000 }],
        mailed: { 'a:aaaaaaaa01': at(T0), junk: 'x' },
        sent: [at(T0), 'never'],
      },
    });
    expect(state.saved).toHaveLength(1);
    expect(state.matches).toEqual([{ k: 'h:' + L1, l: L1, r: 'drop', t: at(T0), p: 5000 }]);
    expect(state.mailed).toEqual({ 'a:aaaaaaaa01': at(T0) });
    expect(state.sent).toEqual([at(T0)]);
  });
});

describe('finds', () => {
  const find = (k, l = L1, t = T0, r = 'new') => ({ k, l, r, t: at(t) });

  it('writes a find down once, however often the same event is read', () => {
    const first = core.withMatches(empty(), [find('a:aaaaaaaa01'), find('a:aaaaaaaa01')]);
    expect(first.added).toBe(1);
    const again = core.withMatches(first.state, [find('a:aaaaaaaa01', L1, T0 + HOUR)]);
    expect(again.added).toBe(0);
    expect(again.state).toBe(first.state);
  });

  it('keeps two price drops of the same listing apart, and the same one together', () => {
    const key = `h:${L1}`;
    const first = core.withMatches(empty(), [find(key, L1, T0, 'drop')]);
    expect(core.withMatches(first.state, [find(key, L1, T0, 'drop')]).added).toBe(0);
    expect(core.withMatches(first.state, [find(key, L1, T0 + DAY, 'drop')]).added).toBe(1);
  });

  it('keeps the newest 40', () => {
    const many = Array.from({ length: 45 }, (_, i) =>
      find('a:aaaaaaaa01', `00000000-0000-4000-8000-${`${i}`.padStart(12, '0')}`)
    );
    const { state } = core.withMatches(empty(), many);
    expect(state.matches).toHaveLength(40);
    expect(state.matches[39].l.endsWith('44')).toBe(true);
  });
});

describe('when an email is due', () => {
  const find = (k, l, t) => ({ k, l, r: 'new', t: at(t) });
  const A = 'a:aaaaaaaa01';
  const B = 'a:bbbbbbbb02';

  it('sends the first find right away', () => {
    const { state } = core.withMatches(empty(), [find(A, L1, T0)]);
    expect(core.dueFor(state, T0).keys).toEqual([A]);
  });

  it('then sends at most one email a day for each alert, and groups what is due', () => {
    let state = core.withMatches(empty(), [find(A, L1, T0)]).state;
    state = core.afterEmail(state, core.dueFor(state, T0).matches, { now: T0 });
    expect(core.dueFor(state, T0)).toBe(null);

    // Two hours later: a second find for A, and a first one for B
    state = core.withMatches(state, [find(A, L2, T0 + 2 * HOUR), find(B, L1, T0 + 2 * HOUR)]).state;
    const soon = core.dueFor(state, T0 + 2 * HOUR);
    expect(soon.keys).toEqual([B]);
    expect(soon.matches).toHaveLength(1);
    state = core.afterEmail(state, soon.matches, { now: T0 + 2 * HOUR });

    // A's second find waits until a day after A's email
    expect(core.dueFor(state, T0 + 23 * HOUR)).toBe(null);
    expect(core.dueFor(state, T0 + DAY).keys).toEqual([A]);
  });

  it('sends at most 3 emails a day to one member', () => {
    let state = empty();
    ['a:aaaaaaaa01', 'a:bbbbbbbb02', 'a:cccccccc03'].forEach((key, i) => {
      state = core.withMatches(state, [find(key, L1, T0 + i * HOUR)]).state;
      const due = core.dueFor(state, T0 + i * HOUR);
      expect(due.keys).toEqual([key]);
      state = core.afterEmail(state, due.matches, { now: T0 + i * HOUR });
    });
    state = core.withMatches(state, [find('a:dddddddd04', L1, T0 + 3 * HOUR)]).state;
    expect(core.dueFor(state, T0 + 3 * HOUR)).toBe(null);
    expect(core.hasUnmailed(state)).toBe(true);
    // A day after the first of the three, there is room again
    expect(core.dueFor(state, T0 + DAY).keys).toEqual(['a:dddddddd04']);
  });

  it('counts no email when none went out', () => {
    let state = core.withMatches(empty(), [find(A, L1, T0)]).state;
    state = core.afterEmail(state, core.dueFor(state, T0).matches, { now: T0, emailed: false });
    expect(state.sent).toEqual([]);
    expect(state.mailed).toEqual({});
    expect(core.hasUnmailed(state)).toBe(false);
  });
});
