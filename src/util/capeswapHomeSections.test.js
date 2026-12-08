import {
  RECENTLY_VIEWED_STORAGE_KEY,
  currentHomeYear,
  eventsToShow,
  isSiteLink,
  isWebLink,
  linkOfItem,
  matchesSeed,
  newsToShow,
  parseDay,
  pickListings,
  pickTrending,
  readRecentlyViewed,
  rememberViewed,
  seedOf,
  seedSearch,
  seedsOf,
  timeAgo,
  todayInHomeTimeZone,
} from './capeswapHomeSections';

const listing = (id, publicData = {}, authorId = 'seller', title = `Item ${id}`) => ({
  id: { uuid: id },
  attributes: { title, publicData },
  author: { id: { uuid: authorId } },
});
const idsOf = list => list.map(l => l.id.uuid);

describe('links', () => {
  it('takes only links to pages of this site', () => {
    expect(isSiteLink('/s?sort=createdAt')).toBe(true);
    expect(isSiteLink('/s?price=0,25')).toBe(true);
    expect(isSiteLink('/l/new')).toBe(true);
    expect(isSiteLink('//evil.example')).toBe(false);
    expect(isSiteLink('https://example.com')).toBe(false);
    expect(isSiteLink('s')).toBe(false);
    expect(isSiteLink('')).toBe(false);
    expect(isSiteLink(null)).toBe(false);
  });

  it('makes the price search from a maxPrice, or else uses the link', () => {
    expect(linkOfItem({ maxPrice: 25 })).toBe('/s?price=0,25');
    expect(linkOfItem({ maxPrice: 25, link: '/s' })).toBe('/s?price=0,25');
    expect(linkOfItem({ link: ' /l/new ' })).toBe('/l/new');
    expect(linkOfItem({ maxPrice: -1, link: '/s' })).toBe('/s');
    expect(linkOfItem({ link: 'https://example.com' })).toBe(null);
    expect(linkOfItem(undefined)).toBe(null);
  });

  it('takes only https addresses for the Discord link', () => {
    expect(isWebLink('https://discord.gg/abc')).toBe(true);
    expect(isWebLink('http://discord.gg/abc')).toBe(false);
    expect(isWebLink('')).toBe(false);
    expect(isWebLink('javascript:alert(1)')).toBe(false);
  });
});

describe('dates', () => {
  it('goes by US Pacific time for today and the year', () => {
    // 2027-01-01 05:00 UTC is still 2026-12-31 in California
    const newYearsEveInCalifornia = new Date(Date.UTC(2027, 0, 1, 5, 0));
    expect(todayInHomeTimeZone(newYearsEveInCalifornia)).toBe('2026-12-31');
    expect(currentHomeYear(newYearsEveInCalifornia)).toBe(2026);
    expect(currentHomeYear(new Date(Date.UTC(2027, 0, 1, 12, 0)))).toBe(2027);
  });

  it('reads only real dates written as YYYY-MM-DD', () => {
    expect(parseDay('2027-01-20')).toEqual({ year: 2027, month: 1, day: 20, text: '2027-01-20' });
    expect(parseDay('2027-02-30')).toBe(null);
    expect(parseDay('January 20')).toBe(null);
    expect(parseDay(undefined)).toBe(null);
  });

  it('says how long ago a listing was posted, in one unit', () => {
    const now = new Date('2026-12-07T20:00:00Z');
    const ago = ms => new Date(now.getTime() - ms);
    const MIN = 60 * 1000;
    expect(timeAgo(ago(20 * 1000), now)).toEqual({ unit: 'now', count: 0 });
    expect(timeAgo(ago(5 * MIN), now)).toEqual({ unit: 'minute', count: 5 });
    expect(timeAgo(ago(125 * MIN), now)).toEqual({ unit: 'hour', count: 2 });
    expect(timeAgo(ago(3 * 24 * 60 * MIN), now)).toEqual({ unit: 'day', count: 3 });
    expect(timeAgo(ago(20 * 24 * 60 * MIN), now)).toEqual({ unit: 'week', count: 2 });
    expect(timeAgo(ago(90 * 24 * 60 * MIN), now)).toEqual({ unit: 'month', count: 3 });
    expect(timeAgo('2026-12-07T19:00:00Z', now)).toEqual({ unit: 'hour', count: 1 });
  });

  it('says nothing for a missing date or one in the future', () => {
    const now = new Date('2026-12-07T20:00:00Z');
    expect(timeAgo(null, now)).toBe(null);
    expect(timeAgo('not a date', now)).toBe(null);
    expect(timeAgo('2026-12-08T20:00:00Z', now)).toBe(null);
  });
});

describe('eventsToShow()', () => {
  const opening = { name: 'CapeSwap Grand Opening', start: '2027-01-20' };

  it('marks an event upcoming until its last day is over', () => {
    expect(eventsToShow([opening], { today: '2026-12-07' })[0].isUpcoming).toBe(true);
    expect(eventsToShow([opening], { today: '2027-01-20' })[0].isUpcoming).toBe(true);
    expect(eventsToShow([opening], { today: '2027-01-21' })[0].isUpcoming).toBe(false);
  });

  it('a one-day event ends on the day it starts', () => {
    const [event] = eventsToShow([opening], { today: '2026-12-07' });
    expect(event.start.text).toBe('2027-01-20');
    expect(event.end.text).toBe('2027-01-20');
  });

  it('puts upcoming events first, the soonest at the top, then the most recent past ones', () => {
    const events = [
      { name: 'Far', start: '2027-06-01', end: '2027-06-03' },
      { name: 'Past old', start: '2026-11-01' },
      { name: 'Soon', start: '2026-12-20' },
      { name: 'Past new', start: '2026-12-01', end: '2026-12-02' },
      { name: 'Now', start: '2026-12-05', end: '2026-12-08' },
    ];
    const names = eventsToShow(events, { today: '2026-12-07', max: 10 }).map(e => e.name);
    expect(names).toEqual(['Now', 'Soon', 'Far', 'Past new', 'Past old']);
  });

  it('hides a past event 60 days after it ended, and shows at most 3', () => {
    const events = [
      { name: 'A', start: '2027-01-01' },
      { name: 'B', start: '2027-02-01' },
      { name: 'C', start: '2027-03-01' },
      { name: 'D', start: '2027-04-01' },
    ];
    expect(eventsToShow(events, { today: '2026-12-07' }).map(e => e.name)).toEqual(['A', 'B', 'C']);
    const past = [{ name: 'Old', start: '2026-10-01' }];
    expect(eventsToShow(past, { today: '2026-11-30' })).toHaveLength(1);
    expect(eventsToShow(past, { today: '2026-12-01' })).toHaveLength(0);
  });

  it('skips events without a name or with a bad date', () => {
    const events = [
      { name: '', start: '2027-01-01' },
      { name: 'No date' },
      { name: 'Ends before it starts', start: '2027-01-05', end: '2027-01-01' },
      opening,
    ];
    expect(eventsToShow(events, { today: '2026-12-07' }).map(e => e.name)).toEqual([
      'CapeSwap Grand Opening',
    ]);
    expect(eventsToShow(undefined, { today: '2026-12-07' })).toEqual([]);
  });
});

describe('newsToShow()', () => {
  const item = (id, date, extra = {}) => ({
    id,
    title: `Title ${id}`,
    date,
    preview: 'Words',
    image: '/static/home/x.jpg',
    link: '/p/about',
    ...extra,
  });

  it('shows the newest 2 complete items', () => {
    const news = [item('a', '2026-11-01'), item('b', '2026-12-01'), item('c', '2026-12-05')];
    expect(newsToShow(news, { premiumOn: true }).map(n => n.id)).toEqual(['c', 'b']);
  });

  it('shows a Premium item only while Premium is on', () => {
    const news = [item('a', '2026-12-01'), item('p', '2026-12-05', { needs: 'premium' })];
    expect(newsToShow(news, { premiumOn: true }).map(n => n.id)).toEqual(['p', 'a']);
    expect(newsToShow(news, { premiumOn: false }).map(n => n.id)).toEqual(['a']);
  });

  it('skips items without a title, a real date or a link to this site', () => {
    const news = [
      item('a', '2026-12-01', { title: '' }),
      item('b', 'yesterday'),
      item('c', '2026-12-01', { link: 'https://example.com' }),
      item('d', '2026-12-01'),
    ];
    expect(newsToShow(news, { premiumOn: true }).map(n => n.id)).toEqual(['d']);
  });
});

describe('recently viewed', () => {
  const A = '00000000-0000-0000-0000-00000000000a';
  const B = '00000000-0000-0000-0000-00000000000b';
  const C = '00000000-0000-0000-0000-00000000000c';

  beforeEach(() => window.localStorage.clear());

  it('keeps the newest first, each listing once, at most the given number', () => {
    rememberViewed(A);
    rememberViewed(B);
    rememberViewed(A);
    expect(readRecentlyViewed()).toEqual([A, B]);
    rememberViewed(C, 2);
    expect(readRecentlyViewed()).toEqual([C, A]);
  });

  it('ignores anything that is not a listing ID', () => {
    rememberViewed('not-an-id');
    rememberViewed(undefined);
    expect(readRecentlyViewed()).toEqual([]);
    window.localStorage.setItem(RECENTLY_VIEWED_STORAGE_KEY, '{broken');
    expect(readRecentlyViewed()).toEqual([]);
    window.localStorage.setItem(RECENTLY_VIEWED_STORAGE_KEY, JSON.stringify([A, 5, 'x', B]));
    expect(readRecentlyViewed()).toEqual([A, B]);
  });

  it('does not break when the browser refuses storage', () => {
    const getItem = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    expect(readRecentlyViewed()).toEqual([]);
    expect(() => rememberViewed(A)).not.toThrow();
    getItem.mockRestore();
    setItem.mockRestore();
  });
});

describe('picks', () => {
  it('reads what a listing is: its universe and its category', () => {
    expect(seedOf(listing('1', { universe: 'marvel', categoryLevel1: 'statues' }))).toEqual({
      universe: 'marvel',
      category: 'statues',
      key: 'marvel|statues',
    });
    expect(seedOf(listing('2', { universe: 'dc' })).key).toBe('dc|*');
    expect(seedOf(listing('3', {}))).toBe(null);
  });

  it('makes different seeds, each with the title it came from', () => {
    const seeds = seedsOf([
      listing('1', { universe: 'marvel', categoryLevel1: 'statues' }, 's', 'Iron statue'),
      listing('2', { universe: 'marvel', categoryLevel1: 'statues' }, 's', 'Second statue'),
      listing('3', {}),
      listing('4', { universe: 'dc', categoryLevel1: 'comics' }, 's', 'A comic'),
    ]);
    expect(seeds.map(s => [s.key, s.title])).toEqual([
      ['marvel|statues', 'Iron statue'],
      ['dc|comics', 'A comic'],
    ]);
  });

  it('searches for the same universe and category', () => {
    expect(seedSearch({ universe: 'marvel', category: 'statues' })).toEqual({
      pub_universe: 'marvel',
      pub_categoryLevel1: 'statues',
    });
    expect(seedSearch({ universe: null, category: 'comics' })).toEqual({
      pub_categoryLevel1: 'comics',
    });
    const seed = { universe: 'marvel', category: 'statues' };
    expect(matchesSeed(listing('1', { universe: 'marvel', categoryLevel1: 'statues' }), seed)).toBe(
      true
    );
    expect(matchesSeed(listing('2', { universe: 'marvel', categoryLevel1: 'comics' }), seed)).toBe(
      false
    );
  });

  it('leaves out hearted or viewed listings, the visitor own ones, and repeats', () => {
    const results = [
      listing('1'),
      listing('2', {}, 'me'),
      listing('3'),
      listing('1'),
      listing('4'),
      listing('5'),
    ];
    const picked = pickListings(results, { excludeIds: ['3'], ownUserId: 'me', count: 2 });
    expect(idsOf(picked)).toEqual(['1', '4']);
  });

  it('mixes the trending picks across universes, at most 2 from one', () => {
    const newest = [
      listing('m1', { universe: 'marvel' }),
      listing('m2', { universe: 'marvel' }),
      listing('m3', { universe: 'marvel' }),
      listing('d1', { universe: 'dc' }),
      listing('mine', { universe: 'star-wars' }, 'me'),
      listing('s1', { universe: 'star-wars' }),
      listing('n1', {}),
      listing('d2', { universe: 'dc' }),
    ];
    const picked = pickTrending(newest, { perUniverse: 2, count: 12, ownUserId: 'me' });
    expect(idsOf(picked)).toEqual(['m1', 'd1', 's1', 'n1', 'm2', 'd2']);
    expect(idsOf(pickTrending(newest, { perUniverse: 2, count: 3 }))).toEqual(['m1', 'd1', 'mine']);
  });
});
