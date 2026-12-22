import React from 'react';
import '@testing-library/jest-dom';

import { createImageVariantConfig } from '../../util/sdkLoader';
import { createCurrentUser, createListing } from '../../util/testData';
import {
  renderWithProviders as render,
  testingLibrary,
  getRouteConfiguration,
  getHostedConfiguration,
  createFakeDispatch,
  dispatchedActions,
} from '../../util/testHelpers';

import { isFactTagsSearchRefused, loadData } from './SearchPage.duck';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import SearchPageWithGrid from './SearchPageWithGrid';
import SearchPageWithMap from './SearchPageWithMap';

// `routeConfiguration` exposes SearchPage through `@loadable/component`, which can render an empty
// tree until the dynamic import resolves. This test is not about routeConfiguration and
// loadable components. We'll select the SearchPage variant directly here.
const getConnectedSearchPageForTests = layout =>
  layout?.searchPage?.variantType === 'map' ? SearchPageWithMap : SearchPageWithGrid;

const { screen, userEvent, waitFor } = testingLibrary;

const noop = () => null;

const listingTypes = [
  {
    id: 'rent-bicycles-daily',
    label: 'Rent bicycles daily',
    transactionProcess: {
      name: 'default-booking',
      alias: 'default-booking/release-1',
    },
    unitType: 'day',
  },
  {
    id: 'rent-bicycles-nightly',
    label: 'Rent bicycles nightly',
    transactionProcess: {
      name: 'default-booking',
      alias: 'default-booking/release-1',
    },
    unitType: 'night',
  },
  {
    id: 'rent-bicycles-hourly',
    label: 'Rent bicycles hourly',
    transactionProcess: {
      name: 'default-booking',
      alias: 'default-booking/release-1',
    },
    unitType: 'hour',
  },
  {
    id: 'sell-bicycles',
    label: 'Sell bicycles',
    transactionProcess: {
      name: 'default-purchase',
      alias: 'default-purchase/release-1',
    },
    unitType: 'item',
  },
];

const capitalizeFirstLetter = str => str.charAt(0).toUpperCase() + str.slice(1);
const addSpaces = str => str.split('-').join(' ');
const labelize = str => addSpaces(capitalizeFirstLetter(str));

const generateCategories = optionStrings => {
  return optionStrings.reduce((converted, entry) => {
    const isArray = Array.isArray(entry);
    const option = isArray
      ? { id: entry[0], name: labelize(entry[0]), subcategories: generateCategories(entry[1]) }
      : { id: entry, name: labelize(entry) };
    return [...converted, option];
  }, []);
};
const categories = generateCategories([
  ['dogs', ['labradors', 'poodles']],
  ['cats', ['burmese', 'egyptian-mau']],
  ['fish', [['freshwater', ['grayling', 'arctic-char', 'pike']], 'saltwater']],
  ['birds', ['parrot', 'macaw']],
]);

const listingFields = [
  {
    // Formerly used for category, but now there's dedicated category setup
    key: 'cat',
    label: 'Cat',
    scope: 'public',
    categoryConfig: {
      limitToCategoryIds: true,
      categoryIds: ['cats'],
    },
    schemaType: 'enum',
    enumOptions: [{ option: 'cat_1', label: 'Cat 1' }, { option: 'cat_2', label: 'Cat 2' }],
    filterConfig: {
      showFilter: true,
      label: 'Cat',
      group: 'primary',
    },
    showConfig: {
      label: 'Cat',
    },
    saveConfig: {
      label: 'Cat',
    },
  },
  {
    key: 'boat',
    label: 'Boat',
    scope: 'public',
    listingTypeConfig: {
      limitToListingTypeIds: true,
      listingTypeIds: ['sell-bicycles'],
    },
    schemaType: 'enum',
    enumOptions: [{ option: 'boat_1', label: 'Boat 1' }, { option: 'boat_2', label: 'Boat 2' }],
    filterConfig: {
      showFilter: true,
      label: 'Boat',
      group: 'primary',
    },
    showConfig: {
      label: 'Boat',
    },
    saveConfig: {
      label: 'Boat',
    },
  },
  {
    key: 'singleSelectTest',
    label: 'Single Select Test',
    scope: 'public',
    schemaType: 'enum',
    enumOptions: [{ option: 'enum1', label: 'Enum 1' }, { option: 'enum2', label: 'Enum 2' }],
    filterConfig: {
      showFilter: true,
      filterType: 'SelectSingleFilter',
      label: 'Single Select Test',
      group: 'primary',
    },
    showConfig: {
      label: 'Single Select Test',
    },
    saveConfig: {
      label: 'Single Select Test',
    },
  },
  {
    key: 'amenities',
    label: 'Amenities',
    scope: 'public',
    schemaType: 'multi-enum',
    enumOptions: [{ option: 'dog_1', label: 'Dog 1' }, { option: 'dog_2', label: 'Dog 2' }],
    filterConfig: {
      showFilter: true,
      label: 'Amenities',
      //searchMode: 'has_all',
      group: 'secondary',
    },
    showConfig: {
      label: 'Amenities',
    },
    saveConfig: {
      label: 'Amenities',
    },
  },
];

const listingTypeOptions = listingTypes.map(lt => ({ option: lt.id, label: labelize(lt.id) }));

const defaultFiltersConfig = [
  {
    key: 'categoryLevel',
    schemaType: 'category',
    scope: 'public',
    isNestedEnum: true,
    nestedParams: ['categoryLevel1', 'categoryLevel2', 'categoryLevel3'],
  },
  {
    key: 'listingType',
    schemaType: 'listingType',
    scope: 'public',
    options: listingTypeOptions,
  },
  {
    key: 'price',
    schemaType: 'price',
    label: 'Price',
    // Note: unlike most prices this is not handled in subunits
    min: 0,
    max: 1000,
    step: 5,
  },
  {
    key: 'keywords',
    schemaType: 'text',
    label: 'Keyword',
  },
];

// Hosted listing-search asset exposes sorting toggles, not sortConfig labels.
// App sort option copy comes from built-in labelTranslationKey (SortBy.*) via SortBy.js.
const hostedSorting = {
  defaultSortingOptions: {
    newest: true,
    oldest: true,
    lowestPrice: true,
    highestPrice: true,
    relevance: true,
  },
};

const getConfig = (variantType, customListingFields) => {
  const hostedConfig = getHostedConfiguration();
  return {
    ...hostedConfig,
    listingFields: {
      listingFields: customListingFields || listingFields,
    },
    listingTypes: {
      listingTypes,
    },
    categories: { categories },
    search: {
      ...hostedConfig.search,
      mainSearch: {
        searchType: 'location',
      },
      defaultFilters: defaultFiltersConfig,
      sorting: hostedSorting,
    },
    layout: {
      ...hostedConfig.layout,
      searchPage: { variantType },
    },
    topbar: {
      searchBar: {
        display: 'always',
      },
    },
  };
};

const l1 = createListing('l1');
const l2 = createListing('l2');

// We'll initialize the store with relevant listing data
const initialState = {
  SearchPage: {
    currentPageResultIds: [l1.id, l2.id],
    pagination: {
      page: 1,
      perPage: 1,
      totalItems: 2,
      totalPages: 2,
    },
    searchInProgress: false,
    searchListingsError: null,
    searchParams: null,
    activeListingId: null,
  },
  marketplaceData: {
    entities: {
      listing: {
        l1,
        l2,
      },
    },
  },
};

const getSearchParams = config => {
  const {
    aspectWidth = 1,
    aspectHeight = 1,
    variantPrefix = 'listing-card',
  } = config.layout.listingImage;
  const aspectRatio = aspectHeight / aspectWidth;
  return {
    page: 1,
    perPage: 24,
    include: ['author', 'images'],
    'fields.listing': [
      'title',
      'geolocation',
      'price',
      'deleted',
      'state',
      'publicData.listingType',
      'publicData.transactionProcessAlias',
      // CapeSwap Family Mode (10)
      'publicData.mature',
      'metadata.matureFlag',
      // CapeSwap Ships to my country (22 features, 12)
      'publicData.shipsTo',
      'publicData.shipsInternationally',
      // User friction #24: the card's shipping line
      'publicData.shippingEnabled',
      'publicData.shippingPriceInSubunitsOneItem',
      'publicData.pickupEnabled',
      'publicData.shipsFrom',
      // CapeSwap Collector fact tags (22 features, 21)
      'publicData.factTags',
      'publicData.comicFeatures',
      'publicData.editionType',
      'publicData.retired',
      'publicData.unitType',
      'publicData.cardStyle',
      // HeroDrop: the listing card shows the universe, the condition or grade, and a NEW tag
      'createdAt',
      'publicData.universe',
      'publicData.condition',
      'publicData.grade',
      'publicData.gradingCompany',
      'publicData.gradeScore',
      // CapeSwap search filters (RR-12)
      'publicData.gradeTimes10',
      'publicData.maker',
      'publicData.capeswapOffersOff',
      // CapeSwap Exactly this item: the "Exact match" label
      'publicData.itemNumber',
      // These help rendering of 'purchase' listings,
      // when transitioning from search page to listing page
      'publicData.pickupEnabled',
      'publicData.shipsFrom',
      'publicData.shippingEnabled',
      'publicData.priceVariationsEnabled',
      'publicData.priceVariants',
      'publicData.capeswapSale',
    ],
    'fields.user': [
      'profile.displayName',
      'profile.abbreviatedName',
      // HeroDrop: the Trusted Seller badge and the PREMIUM sticker after the seller's name
      'profile.metadata',
      'profile.publicData.badgeStyle',
    ],
    'fields.image': [
      'variants.scaled-small',
      'variants.scaled-medium',
      `variants.${variantPrefix}`,
      `variants.${variantPrefix}-2x`,
    ],
    ...createImageVariantConfig(`${variantPrefix}`, 400, aspectRatio),
    ...createImageVariantConfig(`${variantPrefix}-2x`, 800, aspectRatio),
    'limit.images': 1,
  };
};

describe('SearchPage', () => {
  const commonProps = {
    scrollingDisabled: false,
    onActivateListing: noop,
    onManageDisableScrolling: noop,
  };

  it('Check that filterColumn and filters exist in grid variant', async () => {
    // Select correct SearchPage variant according to route configuration
    const user = userEvent.setup();
    const config = getConfig('grid');
    const routeConfiguration = getRouteConfiguration(config.layout);
    const props = { ...commonProps };
    const SearchPage = getConnectedSearchPageForTests(config.layout);

    const { getByPlaceholderText, getByText, getAllByText, queryByText, getByRole } = render(
      <SearchPage {...props} />,
      {
        initialState,
        config,
        routeConfiguration,
        messages: { 'FieldSelectTree.screenreader.option': 'Choose {optionName}.' },
      }
    );

    await waitFor(() => {
      // Has main search in Topbar and it's a location search.
      expect(getByPlaceholderText('TopbarSearchForm.placeholder')).toBeInTheDocument();
      expect(screen.getByTestId('location-search')).toBeInTheDocument();

      // Has filter column
      expect(screen.getByTestId('filterColumnAside')).toBeInTheDocument();
      // Does not have search map container
      expect(screen.queryByTestId('searchMapContainer')).not.toBeInTheDocument();

      // HeroDrop: the page title, the breadcrumb, the result count and the filter column heading
      expect(
        getByRole('heading', { level: 1, name: 'HeroDrop.browse.shopAll' })
      ).toBeInTheDocument();
      expect(
        getByRole('navigation', { name: 'HeroDrop.browse.breadcrumbLabel' })
      ).toBeInTheDocument();
      expect(getByText('MainPanelHeader.foundResults')).toBeInTheDocument();
      expect(
        getByRole('heading', { level: 2, name: 'HeroDrop.browse.filtersTitle' })
      ).toBeInTheDocument();

      // Has SortBy component (built-in options use SortBy.* translation keys)
      // HeroDrop: the sort options are a row of pills, and a dropdown on phones
      expect(getByRole('group', { name: 'SortBy.heading' })).toBeInTheDocument();
      expect(getByRole('button', { name: 'SortBy.newest', pressed: true })).toBeInTheDocument();
      expect(getAllByText('SortBy.newest')).toHaveLength(3); // pill, and the phone dropdown & its selected label
      expect(getAllByText('SortBy.oldest')).toHaveLength(2); // pill, and the phone dropdown

      // Has no Cat filter (primary filter tied to 'Cats' category)
      expect(queryByText('Cat')).not.toBeInTheDocument();
      // Has no Boat filter (primary filter tied to 'sell-bicycles' listing type)
      expect(queryByText('Boat')).not.toBeInTheDocument();
      // Has(!) Amenities filter (secondary filter) (it contains also legend for screen readers)
      expect(getAllByText('Amenities')).toHaveLength(2);
      // Has Single Select Test filter
      expect(getByText('Single Select Test')).toBeInTheDocument();
      expect(getByText('Enum 1')).toBeInTheDocument();
      expect(getByText('Enum 2')).toBeInTheDocument();

      // Has Category filter
      expect(getByText('FilterComponent.categoryLabel')).toBeInTheDocument();
      expect(getByText('Dogs')).toBeInTheDocument();
      expect(queryByText('Poodle')).not.toBeInTheDocument();
      expect(getByText('Cats')).toBeInTheDocument();
      expect(queryByText('Burmese')).not.toBeInTheDocument();
      expect(getByText('Fish')).toBeInTheDocument();
      expect(queryByText('Freshwater')).not.toBeInTheDocument();

      // Has Listing type filter
      expect(getByText('FilterComponent.listingTypeLabel')).toBeInTheDocument();
      expect(getByText('Rent bicycles daily')).toBeInTheDocument();
      expect(getByText('Rent bicycles nightly')).toBeInTheDocument();
      expect(getByText('Rent bicycles hourly')).toBeInTheDocument();
      expect(getByText('Sell bicycles')).toBeInTheDocument();

      // Has Price filter
      expect(getByText('FilterComponent.priceLabel')).toBeInTheDocument();

      // Shows listings
      // Has listing with title
      expect(getByText('l1 title')).toBeInTheDocument();
      // Has listing with title
      expect(getByText('l2 title')).toBeInTheDocument();
      // 2 listings with the same price
      expect(getAllByText('ListingCard.price')).toHaveLength(2);
    });

    // Test category intercation: click "Fish"
    await user.click(getByRole('button', { name: 'Choose Fish.' }));

    expect(getByText('Dogs')).toBeInTheDocument();
    expect(queryByText('Poodle')).not.toBeInTheDocument();
    expect(getByText('Cats')).toBeInTheDocument();
    expect(queryByText('Burmese')).not.toBeInTheDocument();
    // Subcategories of Fish should be visible
    // HeroDrop: the picked category is also the page title and the last step of the breadcrumb
    expect(getAllByText('Fish')).toHaveLength(3);
    expect(getByRole('heading', { level: 1, name: 'Fish' })).toBeInTheDocument();
    expect(getByRole('link', { name: 'HeroDrop.browse.shopAll' })).toHaveAttribute('href', '/s');
    expect(getByText('Freshwater')).toBeInTheDocument();
    expect(getByText('Saltwater')).toBeInTheDocument();

    // HeroDrop: the breadcrumb's "Shop all" link clears the picked category...
    await user.click(getByRole('link', { name: 'HeroDrop.browse.shopAll' }));
    expect(getByRole('heading', { level: 1, name: 'HeroDrop.browse.shopAll' })).toBeInTheDocument();
    expect(queryByText('Freshwater')).not.toBeInTheDocument();

    // ...and the category stays cleared when another filter is used after that
    await user.click(getByRole('button', { name: 'Choose Enum 1.' }));
    expect(getByRole('heading', { level: 1, name: 'HeroDrop.browse.shopAll' })).toBeInTheDocument();
    expect(queryByText('Freshwater')).not.toBeInTheDocument();
  });

  it('Check that map and filters exist in map variant', async () => {
    // Select correct SearchPage variant according to route configuration
    const user = userEvent.setup();
    const config = getConfig('map');
    const routeConfiguration = getRouteConfiguration(config.layout);
    const props = { ...commonProps };
    const SearchPage = getConnectedSearchPageForTests(config.layout);

    const {
      getByPlaceholderText,
      getByText,
      getByLabelText,
      getAllByText,
      queryByText,
      getByRole,
    } = render(<SearchPage {...props} />, {
      initialState,
      config,
      routeConfiguration,
      messages: {
        'SearchPage.screenreader.openFilterButton': 'Filter: {label}',
        'FieldSelectTree.screenreader.option': 'Choose {optionName}.',
      },
    });

    await waitFor(() => {
      // Has main search in Topbar and it's a location search.
      expect(getByPlaceholderText('TopbarSearchForm.placeholder')).toBeInTheDocument();
      expect(screen.getByTestId('location-search')).toBeInTheDocument();

      // Does not have filter column
      expect(screen.queryByTestId('filterColumnAside')).not.toBeInTheDocument();
      // Has search map container
      expect(screen.getByTestId('searchMapContainer')).toBeInTheDocument();

      // Has SortBy component (built-in options use SortBy.* translation keys)
      expect(getByText('MainPanelHeader.sortBy')).toBeInTheDocument();
      expect(getAllByText('SortBy.newest')).toHaveLength(4); // desktop and mobile dropdowns & selected
      expect(getAllByText('SortBy.oldest')).toHaveLength(2); // desktop and mobile dropdowns

      // Has no Cat filter (primary filter tied to 'Cats' category)
      expect(queryByText('Cat')).not.toBeInTheDocument();
      // Does not have Amenities filter (secondary)
      expect(queryByText('Amenities')).not.toBeInTheDocument();
      // Has Single Select Test filter
      expect(getByText('Single Select Test')).toBeInTheDocument();
      expect(queryByText('Enum 1')).not.toBeInTheDocument();
      expect(queryByText('Enum 2')).not.toBeInTheDocument();

      // Has Category filter
      expect(getByLabelText('Filter: FilterComponent.categoryLabel')).toBeInTheDocument();
      expect(queryByText('Dogs')).not.toBeInTheDocument();
      expect(queryByText('Cats')).not.toBeInTheDocument();
      expect(queryByText('Fish')).not.toBeInTheDocument();

      // Has Listing type filter
      expect(getByText('FilterComponent.listingTypeLabel')).toBeInTheDocument();
      expect(queryByText('Rent bicycles daily')).not.toBeInTheDocument();
      expect(queryByText('Rent bicycles nightly')).not.toBeInTheDocument();
      expect(queryByText('Rent bicycles hourly')).not.toBeInTheDocument();
      expect(queryByText('Sell bicycles')).not.toBeInTheDocument();

      // Has "more filters" button for secondary filters
      expect(getByText('SearchFiltersPrimary.moreFiltersButton')).toBeInTheDocument();

      // Has Price filter
      expect(getByText('FilterComponent.priceLabel')).toBeInTheDocument();

      // Shows listings
      // Has listing with title
      expect(getByText('l1 title')).toBeInTheDocument();
      // Has listing with title
      expect(getByText('l2 title')).toBeInTheDocument();
      // 2 listings with the same price
      expect(getAllByText('ListingCard.price')).toHaveLength(2);
    });

    // Test category intercation
    await user.click(getByRole('button', { name: 'Filter: FilterComponent.categoryLabel' }));

    expect(getByText('Dogs')).toBeInTheDocument();
    expect(queryByText('Poodle')).not.toBeInTheDocument();
    expect(getByText('Cats')).toBeInTheDocument();
    expect(queryByText('Burmese')).not.toBeInTheDocument();
    expect(getByText('Fish')).toBeInTheDocument();
    expect(queryByText('Freshwater')).not.toBeInTheDocument();

    // Test category intercation: click "Fish"
    await user.click(getByRole('button', { name: 'Choose Fish.' }));

    expect(getByText('Dogs')).toBeInTheDocument();
    expect(queryByText('Poodle')).not.toBeInTheDocument();
    expect(getByText('Cats')).toBeInTheDocument();
    expect(queryByText('Burmese')).not.toBeInTheDocument();
    // Subcategories of Fish should be visible
    expect(getByText('Fish')).toBeInTheDocument();
    expect(getByText('Freshwater')).toBeInTheDocument();
    expect(getByText('Saltwater')).toBeInTheDocument();
  });

  it('Check that Cat filters is revealed in grid variant', async () => {
    // Select correct SearchPage variant according to route configuration
    const user = userEvent.setup();
    const config = getConfig('grid');
    const routeConfiguration = getRouteConfiguration(config.layout);
    const props = { ...commonProps };
    const SearchPage = getConnectedSearchPageForTests(config.layout);

    const { getByPlaceholderText, getByText, getAllByText, queryByText, getByRole } = render(
      <SearchPage {...props} />,
      {
        initialState,
        config,
        routeConfiguration,
        messages: {
          'FieldSelectTree.screenreader.option': 'Choose {optionName}.',
        },
      }
    );

    await waitFor(() => {
      // Has no Cat filter (primary)
      expect(queryByText('Cat')).not.toBeInTheDocument();

      // Has Category filter
      expect(getByText('FilterComponent.categoryLabel')).toBeInTheDocument();
      expect(getByText('Dogs')).toBeInTheDocument();
      expect(queryByText('Poodle')).not.toBeInTheDocument();
      expect(getByText('Cats')).toBeInTheDocument();
      expect(queryByText('Burmese')).not.toBeInTheDocument();
      expect(getByText('Fish')).toBeInTheDocument();
      expect(queryByText('Freshwater')).not.toBeInTheDocument();
    });

    // Test category intercation: click "Cats"
    await user.click(getByRole('button', { name: 'Choose Cats.' }));

    // Has Cat filter (enum) using SelectMultipleFilter component (it contains also legend for screen readers)
    expect(getAllByText('Cat')).toHaveLength(2);

    expect(getByText('Dogs')).toBeInTheDocument();
    expect(queryByText('Poodle')).not.toBeInTheDocument();
    // HeroDrop: the filter option, the page title and the last step of the breadcrumb
    expect(getAllByText('Cats')).toHaveLength(3);
    // Subcategories of Cats should be visible
    expect(queryByText('Burmese')).toBeInTheDocument();
    expect(queryByText('Egyptian mau')).toBeInTheDocument();
    expect(getByText('Fish')).toBeInTheDocument();
    expect(queryByText('Freshwater')).not.toBeInTheDocument();
    expect(queryByText('Saltwater')).not.toBeInTheDocument();
  });

  it('Check that Boat filters is revealed in grid variant', async () => {
    const user = userEvent.setup();
    // Select correct SearchPage variant according to route configuration
    const config = getConfig('grid');
    const routeConfiguration = getRouteConfiguration(config.layout);
    const props = { ...commonProps };
    const SearchPage = getConnectedSearchPageForTests(config.layout);

    const { getByPlaceholderText, getByText, getAllByText, queryByText, getByRole } = render(
      <SearchPage {...props} />,
      {
        initialState,
        config,
        routeConfiguration,
        messages: {
          'FieldSelectTree.screenreader.option': 'Choose {optionName}.',
        },
      }
    );

    await waitFor(() => {
      // Has no Boat filter (primary)
      expect(queryByText('Boat')).not.toBeInTheDocument();

      // Has Listing type filter
      expect(getByText('FilterComponent.listingTypeLabel')).toBeInTheDocument();
      expect(getByText('Rent bicycles daily')).toBeInTheDocument();
      expect(getByText('Rent bicycles nightly')).toBeInTheDocument();
      expect(getByText('Rent bicycles hourly')).toBeInTheDocument();
      expect(getByText('Sell bicycles')).toBeInTheDocument();
    });

    // Test category intercation: click "Sell bicycles"
    await user.click(getByRole('button', { name: 'Choose Sell bicycles.' }));

    // Has Boat filter (enum) using SelectMultipleFilter component (it contains also legend for screen readers)
    expect(getAllByText('Boat')).toHaveLength(2);
  });

  it('Check that Listing type filter is not revealed when using a listing type path param', async () => {
    // Select correct SearchPage variant according to route configuration
    const config = getConfig('grid');
    const routeConfiguration = getRouteConfiguration(config.layout);
    const props = { ...commonProps, params: { listingType: 'sell-bicycles' } };
    const SearchPage = getConnectedSearchPageForTests(config.layout);

    const { getByPlaceholderText, getByText, getAllByText, queryByText, getByRole } = render(
      <SearchPage {...props} />,
      {
        initialState,
        config,
        routeConfiguration,
      }
    );

    await waitFor(() => {
      // Does not have Listing type filter
      expect(queryByText('FilterComponent.listingTypeLabel')).not.toBeInTheDocument();
      expect(queryByText('Rent bicycles daily')).not.toBeInTheDocument();
      expect(queryByText('Rent bicycles nightly')).not.toBeInTheDocument();
      expect(queryByText('Rent bicycles hourly')).not.toBeInTheDocument();
      expect(queryByText('Sell bicycles')).not.toBeInTheDocument();
    });
  });

  it.each(['grid', 'map'])(
    'shows a Try again button when search failed (%s variant)',
    async variant => {
      const config = getConfig(variant);
      const routeConfiguration = getRouteConfiguration(config.layout);
      const SearchPage = getConnectedSearchPageForTests(config.layout);
      const failedState = {
        ...initialState,
        SearchPage: {
          ...initialState.SearchPage,
          searchListingsError: { status: 500, statusText: 'Internal server error' },
        },
      };

      render(<SearchPage {...commonProps} />, {
        initialState: failedState,
        config,
        routeConfiguration,
      });

      await waitFor(() => {
        expect(screen.getByText('SearchPage.searchError')).toBeInTheDocument();
        expect(
          screen.getByRole('button', { name: 'SearchPage.searchErrorTryAgain' })
        ).toBeInTheDocument();
      });
    }
  );
});

describe('Duck', () => {
  const defaultConfig = getConfig('map');

  const config = {
    ...defaultConfig,
    categoryConfiguration: {
      categories: [...defaultConfig.categories.categories],
      categoryLevelKeys: ['categoryLevel1', 'categoryLevel2', 'categoryLevel3'],
      key: 'categoryLevel',
      scope: 'public',
    },
    listing: {
      ...defaultConfig.listingFields,
      ...defaultConfig.listingTypes,
    },
    accessControl: { marketplace: { private: true } },
    user: {
      userTypes: defaultConfig.userTypes.userTypes,
    },
  };
  // Shared parameters for viewing rights loadData tests
  const fakeResponse = resource => ({ data: { data: resource, include: [] } });
  const sdkFn = response => jest.fn(() => Promise.resolve(response));
  const currentUser = createCurrentUser('userId');

  it('loadData() for full viewing rights user loads listings', () => {
    const getState = () => ({
      ...initialState,
      user: { currentUser },
      auth: { isAuthenticated: true },
    });

    const sdk = {
      currentUser: { show: sdkFn(fakeResponse(currentUser)) },
      listings: { query: sdkFn(fakeResponse([l1, l2])) },
      authInfo: sdkFn({}),
    };

    const dispatch = createFakeDispatch(getState, sdk);

    const searchParams = getSearchParams(config);
    const listingFields = config?.listing?.listingFields;
    const sanitizeConfig = { listingFields };

    // Tests the actions that get dispatched to the Redux store when SearchPage.duck.js
    // loadData() function is called. If you make customizations to the loadData() logic,
    // update this test accordingly!
    return loadData(null, null, config)(dispatch, getState, sdk).then(data => {
      const actions = dispatchedActions(dispatch);
      expect(actions).toHaveLength(3);

      // First action should be searchListings.pending
      expect(actions[0].type).toBe('SearchPage/searchListings/pending');
      expect(actions[0].meta.arg.searchParams).toEqual(searchParams);

      // Second action should be addMarketplaceEntities
      expect(actions[1]).toEqual(addMarketplaceEntities(fakeResponse([l1, l2]), sanitizeConfig));

      // Third action should be searchListings.fulfilled
      expect(actions[2].type).toBe('SearchPage/searchListings/fulfilled');
      expect(actions[2].payload).toEqual(fakeResponse([l1, l2]));
    });
  });

  it('asks only for listings that ship to a visitor outside the United States (22 features, 12)', () => {
    const inCanada = () => ({
      ...initialState,
      user: { currentUser },
      auth: { isAuthenticated: true },
      capeswapFeatures22: { switches: null, buyerCountry: { country: 'CA', source: 'picked' } },
    });
    // Sharetribe refuses the filter until its search schema is set: the search runs again
    // without it, and the next search doesn't ask for it at all
    const query = jest.fn(params =>
      params.pub_shipsTo ? Promise.reject({ status: 400 }) : Promise.resolve(fakeResponse([l1, l2]))
    );
    const sdk = {
      currentUser: { show: sdkFn(fakeResponse(currentUser)) },
      listings: { query },
      authInfo: sdkFn({}),
    };
    const dispatch = createFakeDispatch(inCanada, sdk);
    return loadData(null, null, config)(dispatch, inCanada, sdk)
      .then(() => {
        expect(query).toHaveBeenCalledTimes(2);
        expect(query.mock.calls[0][0].pub_shipsTo).toBe('us-canada,worldwide');
        expect(query.mock.calls[1][0].pub_shipsTo).toBeUndefined();
        const actions = dispatchedActions(dispatch);
        expect(actions[actions.length - 1].type).toBe('SearchPage/searchListings/fulfilled');
        return loadData(null, null, config)(dispatch, inCanada, sdk);
      })
      .then(() => {
        expect(query).toHaveBeenCalledTimes(3);
        expect(query.mock.calls[2][0].pub_shipsTo).toBeUndefined();
      });
  });

  it('searches by collector facts, and without them when Sharetribe refuses (22 features, 21)', () => {
    const getState = () => ({
      ...initialState,
      user: { currentUser },
      auth: { isAuthenticated: true },
    });
    const query = jest.fn(params =>
      params.pub_factTags
        ? Promise.reject({ status: 400 })
        : Promise.resolve(fakeResponse([l1, l2]))
    );
    const sdk = {
      currentUser: { show: sdkFn(fakeResponse(currentUser)) },
      listings: { query },
      authInfo: sdkFn({}),
    };
    const dispatch = createFakeDispatch(getState, sdk);
    const search = '?pub_factTags=has_any%3Akey-issue%2Cchase';
    return loadData(null, search, config)(dispatch, getState, sdk)
      .then(() => {
        expect(query).toHaveBeenCalledTimes(2);
        expect(query.mock.calls[0][0].pub_factTags).toBe('has_any:key-issue,chase');
        expect(query.mock.calls[1][0].pub_factTags).toBeUndefined();
        expect(isFactTagsSearchRefused()).toBe(true);
        return loadData(null, search, config)(dispatch, getState, sdk);
      })
      .then(() => {
        // Remembered: the next search doesn't ask Sharetribe for the filter again
        expect(query).toHaveBeenCalledTimes(3);
        expect(query.mock.calls[2][0].pub_factTags).toBeUndefined();
      });
  });

  it('loadData() for restricted viewing rights user does not load listings', () => {
    currentUser.effectivePermissionSet.attributes.read = 'permissions/deny';

    const getState = () => ({
      ...initialState,
      user: { currentUser },
      auth: { isAuthenticated: true },
    });

    const sdk = {};

    const dispatch = createFakeDispatch(getState, sdk);

    // Tests the actions that get dispatched to the Redux store when SearchPage.duck.js
    // loadData() function is called. If you make customizations to the loadData() logic,
    // update this test accordingly!
    return loadData(null, null, config)(dispatch, getState, sdk).then(data => {
      expect(dispatchedActions(dispatch)).toEqual([]);
    });
  });

  describe('CapeSwap Exactly this item', () => {
    const withItemNumber = {
      ...config,
      accessControl: { marketplace: { private: false } },
      listing: {
        ...config.listing,
        listingFields: [
          ...(config.listing.listingFields || []),
          { key: 'itemNumber', scope: 'public', schemaType: 'text', filterConfig: {} },
        ],
      },
    };
    const getState = () => ({ ...initialState, user: { currentUser: null } });

    it('keeps to the item number, in any way a seller may have typed it, not the words', () => {
      const query = jest.fn(() => Promise.resolve(fakeResponse([l1])));
      const sdk = { listings: { query } };
      const dispatch = createFakeDispatch(getState, sdk);
      return loadData(null, '?keywords=lego%2075192&exact=75192', withItemNumber)(
        dispatch,
        getState,
        sdk
      ).then(() => {
        expect(query).toHaveBeenCalledTimes(1);
        const params = query.mock.calls[0][0];
        expect(params.pub_itemNumber).toBe('75192,#75192,75192-1');
        expect(params.keywords).toBeUndefined();
        expect(params.exact).toBeUndefined();
      });
    });

    it('searches as usual when the item number field is not searchable yet', () => {
      const query = jest.fn(params =>
        params.pub_itemNumber
          ? Promise.reject({ status: 400 })
          : Promise.resolve(fakeResponse([l1, l2]))
      );
      const sdk = { listings: { query } };
      const dispatch = createFakeDispatch(getState, sdk);
      return loadData(null, '?keywords=lego%2075192&exact=75192', withItemNumber)(
        dispatch,
        getState,
        sdk
      ).then(() => {
        expect(query).toHaveBeenCalledTimes(2);
        expect(query.mock.calls[1][0].keywords).toBe('lego 75192');
        expect(dispatchedActions(dispatch)[2].type).toBe('SearchPage/searchListings/fulfilled');
      });
    });

    it('ignores the exact parameter when the marketplace has no item number field', () => {
      const query = jest.fn(() => Promise.resolve(fakeResponse([l1])));
      const sdk = { listings: { query } };
      const dispatch = createFakeDispatch(getState, sdk);
      const noField = { ...withItemNumber, listing: config.listing };
      return loadData(null, '?keywords=lego%2075192&exact=75192', noField)(
        dispatch,
        getState,
        sdk
      ).then(() => {
        expect(query.mock.calls[0][0].pub_itemNumber).toBeUndefined();
        expect(query.mock.calls[0][0].keywords).toBe('lego 75192');
      });
    });
  });

  // CapeSwap Price Check (Build 5, PRICE_CHECK): "sold=1" in the address is the page's own
  // "Sold" switch. Sharetribe's listing search must never get it, with the build on or off.
  describe('CapeSwap search filters (RR-12)', () => {
    const run = (search, offers = true) => {
      const query = jest.fn(() => Promise.resolve(fakeResponse([l1])));
      const sdk = { listings: { query } };
      const getState = () => ({
        ...initialState,
        user: { currentUser: null },
        capeswapBuying: { switches: { offers } },
      });
      const openConfig = {
        ...config,
        accessControl: { ...config.accessControl, marketplace: { private: false } },
      };
      const dispatch = createFakeDispatch(getState, sdk);
      return loadData(null, search, openConfig)(dispatch, getState, sdk).then(() => {
        const actions = dispatchedActions(dispatch);
        return { params: query.mock.calls[0][0], finished: actions[actions.length - 1] };
      });
    };

    it('sends the grade range with its end counted in, the makers and the offers answer', async () => {
      const { params, finished } = await run(
        '?pub_gradingCompany=cgc&pub_gradeTimes10=96%2C98&pub_maker=lego%2Cfunko&pub_capeswapOffersOff=false&page=2&sort=price'
      );
      expect(params).toMatchObject({
        pub_gradeTimes10: '96,99',
        pub_maker: 'lego,funko',
        pub_capeswapOffersOff: 'false',
      });
      // What the item counts start from
      expect(finished.meta.countQuery).toEqual({
        pub_gradingCompany: 'cgc',
        pub_gradeTimes10: '96,99',
        pub_maker: 'lego,funko',
        pub_capeswapOffersOff: 'false',
        minStock: 1,
        stockMode: 'match-undefined',
      });
    });

    it('leaves out what the page does not offer', async () => {
      const { params } = await run(
        '?pub_gradeTimes10=96%2C98&pub_maker=nobody&pub_capeswapOffersOff=false',
        false
      );
      ['pub_gradeTimes10', 'pub_maker', 'pub_capeswapOffersOff'].forEach(name =>
        expect(params).not.toHaveProperty(name)
      );
    });
  });

  describe('CapeSwap Price Check: the "Sold" switch', () => {
    const openConfig = { ...config, accessControl: { marketplace: { private: false } } };
    const stateWith = switches => () => ({
      ...initialState,
      user: { currentUser: null },
      ...(switches ? { capeswapBuying: { switches } } : {}),
    });

    it.each([
      ['on', { buyerPriceCheck: true }],
      ['off', { buyerPriceCheck: false }],
      ['not sent by the server', null],
    ])('never passes "sold" to the listing search (Price Check %s)', (name, switches) => {
      const query = jest.fn(() => Promise.resolve(fakeResponse([l1])));
      const sdk = { listings: { query } };
      const getState = stateWith(switches);
      const dispatch = createFakeDispatch(getState, sdk);
      return loadData(null, '?keywords=lego&sold=1&page=2', openConfig)(
        dispatch,
        getState,
        sdk
      ).then(() => {
        expect(query).toHaveBeenCalledTimes(1);
        const params = query.mock.calls[0][0];
        expect(Object.keys(params)).not.toContain('sold');
        // The rest of the search is as it was
        expect(params.keywords).toBe('lego');
        expect(params.page).toBe(2);
        expect(dispatchedActions(dispatch)[2].type).toBe('SearchPage/searchListings/fulfilled');
      });
    });
  });
});
