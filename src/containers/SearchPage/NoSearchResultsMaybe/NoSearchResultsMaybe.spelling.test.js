import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { clearSearchCounts } from '../../../util/capeswapSearchCounts';
import { searchWithWords } from '../../../util/capeswapSpelling';

import NoSearchResultsMaybe from './NoSearchResultsMaybe';

const { screen, waitFor } = testingLibrary;

const answer = body => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

const fakeServer = (fixedCount = 3) =>
  jest.fn((url, options) => {
    if (url.includes('/api/capeswap/spelling')) {
      return answer({ ok: true, suggestion: 'batman figure' });
    }
    const items = JSON.parse(options.body).items;
    const counts = Object.fromEntries(
      items.map(i => [i.id, i.id.includes('batman%20figure') ? fixedCount : 0])
    );
    return answer({ ok: true, counts });
  });

const renderEmpty = (on, search = '?keywords=batmn%20figure&pub_categoryLevel1=statues') =>
  render(
    <NoSearchResultsMaybe
      listingsAreLoaded
      totalItems={0}
      location={{ search, pathname: '/s' }}
      resetAll={() => null}
    />,
    {
      initialState: { capeswapNew12: { switches: { spellingHelp: on } } },
      messages: { 'HeroDrop.new12.spelling.didYouMean': 'Did you mean {link}?' },
    }
  );

describe('CapeSwap new 12 (5): "Did you mean ...?"', () => {
  const realFetch = window.fetch;
  afterEach(() => {
    window.fetch = realFetch;
    clearSearchCounts();
    window.sessionStorage.clear();
  });

  it('offers the fixed words, with the same filters, when that search finds something', async () => {
    window.fetch = fakeServer(3);
    renderEmpty(true);
    const link = await screen.findByRole('link', { name: 'batman figure' });
    expect(link).toHaveAttribute('href', '/s?keywords=batman%20figure&pub_categoryLevel1=statues');
    expect(screen.getByText(/Did you mean/)).toBeInTheDocument();
  });

  it('says nothing when the fixed search finds nothing too', async () => {
    window.fetch = fakeServer(0);
    renderEmpty(true);
    // The fixed search's count was asked for, and it finds nothing
    await waitFor(() =>
      expect(
        window.fetch.mock.calls.some(
          ([url, options]) => !url.includes('spelling') && options.body.includes('batman%20figure')
        )
      ).toBe(true)
    );
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(screen.queryByText(/Did you mean/)).not.toBeInTheDocument();
  });

  it('asks nothing while the switch is off', async () => {
    window.fetch = fakeServer(3);
    renderEmpty(false);
    await waitFor(() => expect(window.fetch).toHaveBeenCalled());
    expect(window.fetch.mock.calls.some(([url]) => url.includes('spelling'))).toBe(false);
    expect(screen.queryByText(/Did you mean/)).not.toBeInTheDocument();
  });

  it('keeps the filters and drops the page number', () => {
    expect(
      searchWithWords(
        [
          { name: 'keywords', value: 'batmn' },
          { name: 'page', value: '2' },
          { name: 'pub_x', value: 'a b' },
        ],
        'batman'
      )
    ).toBe('/s?keywords=batman&pub_x=a%20b');
  });
});
