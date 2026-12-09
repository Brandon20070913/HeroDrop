import { act, renderHook } from '@testing-library/react';

import {
  askSearchCounts,
  clearSearchCounts,
  countOfLink,
  findsNothing,
  searchOfLink,
  useSearchCounts,
} from './capeswapSearchCounts';

const listingTypes = [{ listingType: 'sell-item' }, { listingType: 'collection-item' }];

describe('searchOfLink (fix #3)', () => {
  it('turns a search page link into the search the search page runs', () => {
    expect(
      searchOfLink('/s?pub_categoryLevel1=comics&pub_condition=graded&sort=createdAt', {
        listingTypes,
      })
    ).toEqual({
      pub_listingType: ['sell-item', 'collection-item'],
      pub_categoryLevel1: 'comics',
      pub_condition: 'graded',
      minStock: 1,
      stockMode: 'match-undefined',
    });
    // Price in cents, with the top of the range counted in; words decoded
    expect(searchOfLink('/s?price=0,50&keywords=spider+man%202')).toEqual({
      price: '0,5001',
      keywords: 'spider man 2',
      minStock: 1,
      stockMode: 'match-undefined',
    });
    expect(searchOfLink('/s?pub_editionType=has_any:signed').pub_editionType).toEqual(
      'has_any:signed'
    );
  });

  it('counts no other page', () => {
    expect(searchOfLink('/p/about')).toBeNull();
    expect(searchOfLink('/sale/1')).toBeNull();
    expect(searchOfLink(null)).toBeNull();
  });
});

describe('askSearchCounts and useSearchCounts (fix #3)', () => {
  const realFetch = window.fetch;
  afterEach(() => {
    window.fetch = realFetch;
    clearSearchCounts();
    window.sessionStorage.clear();
    jest.useRealTimers();
  });

  it('asks the server once, keeps the counts and knows which links find nothing', async () => {
    window.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ ok: true, counts: { '/s?a=1': 0, '/s?pub_b=2': 4 } }),
      })
    );
    const hrefs = ['/s?a=1', '/s?pub_b=2', '/s?pub_b=2', '/p/about'];
    expect(findsNothing('/s?a=1')).toBe(false);
    await askSearchCounts(hrefs, {});
    expect(window.fetch).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(window.fetch.mock.calls[0][1].body).items;
    expect(sent.map(i => i.id)).toEqual(['/s?a=1', '/s?pub_b=2']);
    expect(findsNothing('/s?a=1')).toBe(true);
    expect(countOfLink('/s?pub_b=2')).toBe(4);
    // Known now: nothing more is asked
    await askSearchCounts(hrefs, {});
    expect(window.fetch).toHaveBeenCalledTimes(1);
  });

  it('asks after the page has loaded and again later for the ones not counted yet', async () => {
    jest.useFakeTimers();
    let answer = { '/s?pub_c=1': null };
    window.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, counts: answer }) })
    );
    const { result } = renderHook(() => useSearchCounts(['/s?pub_c=1'], {}, { delayMs: 1000 }));
    expect(result.current.ready).toBe(true);
    expect(window.fetch).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(window.fetch).toHaveBeenCalledTimes(1);
    answer = { '/s?pub_c=1': 0 };
    await act(async () => {
      jest.advanceTimersByTime(20000);
    });
    expect(window.fetch).toHaveBeenCalledTimes(2);
    expect(findsNothing('/s?pub_c=1')).toBe(true);
  });
});
