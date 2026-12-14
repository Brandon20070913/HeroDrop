import React from 'react';
import '@testing-library/jest-dom';

import { fakeIntl } from '../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';

import SearchFiltersMobile from './SearchFiltersMobile';
import { getPickedFilters } from './pickedFilters';

const { screen, fireEvent } = testingLibrary;

// User friction #5: what is picked on a phone search
const filterConfigs = [
  {
    key: 'categoryLevel',
    schemaType: 'category',
    scope: 'public',
    nestedParams: ['categoryLevel1', 'categoryLevel2'],
  },
  {
    key: 'universe',
    scope: 'public',
    schemaType: 'enum',
    enumOptions: [{ option: 'marvel', label: 'Marvel' }, { option: 'dc', label: 'DC' }],
  },
  {
    key: 'factTags',
    scope: 'public',
    schemaType: 'multi-enum',
    enumOptions: [{ option: 'signed', label: 'Signed' }, { option: 'chase', label: 'Chase' }],
  },
  { key: 'price', schemaType: 'price' },
  { key: 'keywords', schemaType: 'keywords' },
];
const listingCategories = [
  { id: 'lego-sets', name: 'LEGO sets', subcategories: [] },
  {
    id: 'trading-cards',
    name: 'Trading cards',
    subcategories: [{ id: 'raw-singles', name: 'Raw singles', subcategories: [] }],
  },
];
const intl = {
  formatNumber: (value, { currency }) => `${currency === 'USD' ? '$' : currency}${value}`,
};
const picked = urlQueryParams =>
  getPickedFilters({
    urlQueryParams,
    filterConfigs,
    listingCategories,
    marketplaceCurrency: 'USD',
    intl,
  });

describe('getPickedFilters()', () => {
  it('names every picked filter the way the filters do', () => {
    expect(
      picked({
        pub_categoryLevel1: 'trading-cards',
        pub_categoryLevel2: 'raw-singles',
        pub_universe: 'marvel',
        pub_factTags: 'has_any:signed,chase',
        price: '0,25',
        keywords: 'spider',
      })
    ).toEqual(['Raw singles', 'Marvel', 'Signed', 'Chase', '$0–$25']);
  });

  it('leaves out what it cannot name, and says nothing with nothing picked', () => {
    expect(picked({ pub_universe: 'unknown', pub_categoryLevel1: 'gone', other: 'x' })).toEqual([]);
    expect(picked({})).toEqual([]);
    expect(picked({ price: '10,' })).toEqual(['$10–']);
  });
});

describe('SearchFiltersMobile', () => {
  const props = {
    urlQueryParams: {},
    sortByComponent: null,
    listingsAreLoaded: true,
    resultsCount: 2,
    showAsModalMaxWidth: 768,
    onManageDisableScrolling: () => {},
    onOpenModal: () => {},
    onCloseModal: () => {},
    selectedFiltersCount: 2,
    isMapVariant: false,
    intl: fakeIntl,
  };

  it('lists what is picked, with a way to clear it all', () => {
    const resetAll = jest.fn();
    render(
      <SearchFiltersMobile {...props} resetAll={resetAll} pickedFilters={['LEGO sets', 'Marvel']}>
        <div />
      </SearchFiltersMobile>
    );
    expect(screen.getByText('HeroDrop.search.pickedFilters')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'HeroDrop.search.clearAll' }));
    expect(resetAll).toHaveBeenCalled();
  });

  it('shows no line when nothing is picked', () => {
    render(
      <SearchFiltersMobile {...props} resetAll={() => {}} pickedFilters={[]}>
        <div />
      </SearchFiltersMobile>
    );
    expect(screen.queryByText('HeroDrop.search.pickedFilters')).toBeNull();
  });

  it('lifts its bar above the bottom bar while the filters are open', () => {
    const { container } = render(
      <SearchFiltersMobile {...props} resetAll={() => {}}>
        <div />
      </SearchFiltersMobile>
    );
    expect(container.firstChild).not.toHaveClass('filtersOpen');
    fireEvent.click(screen.getByRole('button', { name: /SearchFiltersMobile.filtersButtonLabel/ }));
    expect(container.firstChild).toHaveClass('filtersOpen');
  });
});
