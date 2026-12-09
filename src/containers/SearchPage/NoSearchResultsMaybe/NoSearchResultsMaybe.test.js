import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { clearSearchCounts } from '../../../util/capeswapSearchCounts';

import NoSearchResultsMaybe, { suggestionCandidates } from './NoSearchResultsMaybe';

const { screen, waitFor, within } = testingLibrary;

describe('NoSearchResultsMaybe suggestions (fix #3)', () => {
  const realFetch = window.fetch;
  afterEach(() => {
    window.fetch = realFetch;
    clearSearchCounts();
    window.sessionStorage.clear();
  });

  it('suggests the words without the filters first, then the list, never the same search', () => {
    const withFilters = suggestionCandidates('?keywords=batman&pub_categoryLevel1=statues');
    expect(withFilters[0]).toMatchObject({
      href: '/s?keywords=batman',
      values: { keywords: 'batman' },
    });
    expect(withFilters.map(s => s.key)).toContain('comics');

    // Words alone: nothing to take away
    expect(suggestionCandidates('?keywords=batman')[0].key).toEqual('newListings');
    // The comics search itself is not suggested on the comics search
    expect(suggestionCandidates('?pub_categoryLevel1=comics').map(s => s.key)).not.toContain(
      'comics'
    );
  });

  it('shows up to 3 searches that find something, once their counts are known', async () => {
    window.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            ok: true,
            counts: {
              '/s?keywords=batman': 0,
              '/s?sort=createdAt': 4,
              '/s?pub_categoryLevel1=comics': 2,
              '/s?pub_categoryLevel1=action-figures': 0,
              '/s?pub_categoryLevel1=statues': 1,
              '/s?pub_categoryLevel1=lego-sets': 3,
            },
          }),
      })
    );
    render(
      <NoSearchResultsMaybe
        listingsAreLoaded
        totalItems={0}
        location={{ search: '?keywords=batman&pub_condition=graded' }}
        resetAll={() => null}
      />
    );
    const nav = await screen.findByRole('navigation', {
      name: 'HeroDrop.noResults.suggestionsTitle',
    });
    const links = within(nav).getAllByRole('link');
    expect(links.map(a => a.getAttribute('href'))).toEqual([
      '/s?sort=createdAt',
      '/s?pub_categoryLevel1=comics',
      '/s?pub_categoryLevel1=statues',
    ]);
    await waitFor(() => expect(window.fetch).toHaveBeenCalledTimes(1));
  });

  it('shows no suggestions while nothing is known to find something', () => {
    window.fetch = jest.fn(() => new Promise(() => null));
    render(
      <NoSearchResultsMaybe
        listingsAreLoaded
        totalItems={0}
        location={{ search: '?keywords=zzz' }}
        resetAll={() => null}
      />
    );
    expect(screen.getByText('SearchPage.noResults')).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});
