import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';

import BrowseHeader, { getCategoryPath } from './BrowseHeader';

const { screen, within } = testingLibrary;

const categoryConfiguration = {
  key: 'categoryLevel',
  scope: 'public',
  categories: [
    {
      id: 'comics',
      name: 'Comics',
      subcategories: [{ id: 'golden-age', name: 'Golden age', subcategories: [] }],
    },
    { id: 'statues', name: 'Statues', subcategories: [] },
  ],
};

describe('getCategoryPath', () => {
  it('is empty when no category is picked', () => {
    expect(getCategoryPath(categoryConfiguration, {})).toEqual([]);
    expect(getCategoryPath(categoryConfiguration, { pub_universe: 'marvel' })).toEqual([]);
    expect(getCategoryPath(undefined, { pub_categoryLevel1: 'comics' })).toEqual([]);
  });

  it('follows the picked category down its levels', () => {
    expect(getCategoryPath(categoryConfiguration, { pub_categoryLevel1: 'comics' })).toEqual([
      { id: 'comics', name: 'Comics', params: { pub_categoryLevel1: 'comics' } },
    ]);

    expect(
      getCategoryPath(categoryConfiguration, {
        pub_categoryLevel1: 'comics',
        pub_categoryLevel2: 'golden-age',
      })
    ).toEqual([
      { id: 'comics', name: 'Comics', params: { pub_categoryLevel1: 'comics' } },
      {
        id: 'golden-age',
        name: 'Golden age',
        params: { pub_categoryLevel1: 'comics', pub_categoryLevel2: 'golden-age' },
      },
    ]);
  });

  it('stops at a category the owner has not made', () => {
    expect(getCategoryPath(categoryConfiguration, { pub_categoryLevel1: 'unknown' })).toEqual([]);
    expect(
      getCategoryPath(categoryConfiguration, {
        pub_categoryLevel1: 'statues',
        pub_categoryLevel2: 'golden-age',
      })
    ).toEqual([{ id: 'statues', name: 'Statues', params: { pub_categoryLevel1: 'statues' } }]);
  });
});

describe('BrowseHeader', () => {
  it('shows "Shop all", the result count and the sort options', () => {
    render(
      <BrowseHeader
        categoryPath={[]}
        resultsCount={8}
        listingsAreLoaded
        sortByComponent={<span>sort options</span>}
      />
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'HeroDrop.browse.shopAll' })
    ).toBeInTheDocument();
    expect(screen.getByText('MainPanelHeader.foundResults')).toBeInTheDocument();
    expect(screen.getByText('sort options')).toBeInTheDocument();

    // Breadcrumb: Home / Shop all, where the last step is the page itself and not a link
    const breadcrumb = screen.getByRole('navigation', { name: 'HeroDrop.browse.breadcrumbLabel' });
    const links = within(breadcrumb).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent('HeroDrop.browse.home');
    expect(links[0]).toHaveAttribute('href', '/');
    const steps = within(breadcrumb).getAllByRole('listitem');
    expect(steps).toHaveLength(2);
    expect(steps[1]).toHaveTextContent('HeroDrop.browse.shopAll');
    expect(steps[1]).toHaveAttribute('aria-current', 'page');
  });

  it('names the page after the picked category and links back up the path', () => {
    const categoryPath = getCategoryPath(categoryConfiguration, {
      pub_categoryLevel1: 'comics',
      pub_categoryLevel2: 'golden-age',
    });
    render(<BrowseHeader categoryPath={categoryPath} resultsCount={1} listingsAreLoaded />);

    expect(screen.getByRole('heading', { level: 1, name: 'Golden age' })).toBeInTheDocument();

    const breadcrumb = screen.getByRole('navigation', { name: 'HeroDrop.browse.breadcrumbLabel' });
    const links = within(breadcrumb).getAllByRole('link');
    expect(links.map(link => link.getAttribute('href'))).toEqual([
      '/',
      '/s',
      '/s?pub_categoryLevel1=comics',
    ]);
    expect(links[2]).toHaveTextContent('Comics');
    const steps = within(breadcrumb).getAllByRole('listitem');
    expect(steps[3]).toHaveTextContent('Golden age');
    expect(steps[3]).toHaveAttribute('aria-current', 'page');
  });

  it('says the search is running in place of the count', () => {
    render(<BrowseHeader categoryPath={[]} resultsCount={8} listingsAreLoaded searchInProgress />);

    expect(screen.getByText('MainPanelHeader.loadingResults')).toBeInTheDocument();
    expect(screen.queryByText('MainPanelHeader.foundResults')).not.toBeInTheDocument();
  });
});
