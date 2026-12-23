import React, { Component, useCallback, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import { parse } from '../../util/urlHelpers';
import { makeGetListingsByIdSelector } from '../../ducks/marketplaceData.duck';
import { manageDisableScrolling, isScrollingDisabled } from '../../ducks/ui.duck';

import { Page, ShopMenuBar } from '../../components';
import TopbarContainer from '../TopbarContainer/TopbarContainer';
import FooterContainer from '../FooterContainer/FooterContainer';

import {
  initialValues,
  validUrlQueryParamsFromProps,
  getDerivedRenderData,
  onResetAll,
  createFilterValueChangeHandler,
  onSortBy,
  paginationAfterHiding,
  omitLimitedListingFieldParams,
} from './SearchPage.shared';

import FilterComponent from './FilterComponent';
import FilterCounts from './FilterCounts/FilterCounts';
import BrowseHeader, {
  getCategoryPath,
  isDealsSearch,
  comicFeaturePageNameId,
} from './BrowseHeader/BrowseHeader';
import SearchFiltersMobile from './SearchFiltersMobile/SearchFiltersMobile';
import { getPickedFilters } from './SearchFiltersMobile/pickedFilters';
import SortBy from './SortBy/SortBy';
import SearchResultsPanel from './SearchResultsPanel/SearchResultsPanel';
import NoSearchResultsMaybe from './NoSearchResultsMaybe/NoSearchResultsMaybe';
import SearchPageAccessWrapper from './SearchPageAccessWrapper';
import SearchErrors from './SearchErrors';
import FamilyModeSearchLine from '../../components/CapeSwapFirsts/FamilyModeSearchLine';
import ShipsToSearchLine from '../../components/CapeSwapShipsTo/ShipsToSearchLine';
import { useShipsToSearch } from './useShipsToSearch';
import { useFactTagsSearch } from './useFactTagsSearch';
import { useSearchFilterMatches } from './useSearchFilterMatches';
import { useFamilyMode, withoutFamilyHidden } from '../../util/capeswapFamilyMode';
import { typeFilterOf } from '../../util/capeswapSearchFilters';
import SayItChips from './SayItChips/SayItChips';
import ExactItemToggle, { exactNumberOf } from './ExactItem/ExactItemToggle';
import SoldToggle from './CapeSwapSold/SoldToggle';
import SearchAlert from './CapeSwapAlerts/SearchAlert';
import SoldResults from './CapeSwapSold/SoldResults';
import SoldMatches from './CapeSwapSold/SoldMatches';
import { useSoldView } from './CapeSwapSold/soldView';

import css from './SearchPage.module.css';

const MODAL_BREAKPOINT = 768; // Search is in modal on mobile layout

// SortBy component has its content in dropdown-popup.
// With this offset we move the dropdown a few pixels on desktop layout.
const FILTER_DROPDOWN_OFFSET = -14;

const SORT_MODE_DESKTOP = 'desktop';

export class SearchPageComponent extends Component {
  constructor(props) {
    super(props);

    this.state = {
      isMobileModalOpen: false,
      currentQueryParams: validUrlQueryParamsFromProps(props),
    };

    this.onOpenMobileModal = this.onOpenMobileModal.bind(this);
    this.onCloseMobileModal = this.onCloseMobileModal.bind(this);

    // Filter functions
    this.resetAll = this.resetAll.bind(this);
    this.getHandleChangedValueFn = this.getHandleChangedValueFn.bind(this);

    // SortBy
    this.handleSortBy = this.handleSortBy.bind(this);
  }

  // HeroDrop: when the page address changes from outside the filters (a breadcrumb or header link,
  // the browser's back button), start again from the filters in the new address.
  // Without this, the filters picked before that came back with the next tick.
  // A change the filters make themselves ends up in the address too, so this then does nothing new.
  componentDidUpdate(prevProps) {
    const { pathname, search } = this.props.location || {};
    const { pathname: prevPathname, search: prevSearch } = prevProps.location || {};
    if (pathname !== prevPathname || search !== prevSearch) {
      this.setState({ currentQueryParams: validUrlQueryParamsFromProps(this.props) });
    }
  }

  // Invoked when a modal is opened from a child component,
  // for example when a filter modal is opened in mobile view
  onOpenMobileModal() {
    this.setState({ isMobileModalOpen: true });
  }

  // Invoked when a modal is closed from a child component,
  // for example when a filter modal is opened in mobile view
  onCloseMobileModal() {
    this.setState({ isMobileModalOpen: false });
  }

  // Reset all filter query parameters
  resetAll(e) {
    const { history, routeConfiguration, config, location } = this.props;
    onResetAll({
      history,
      routeConfiguration,
      config,
      location,
      urlQueryParams: validUrlQueryParamsFromProps(this.props),
      setState: this.setState.bind(this),
    });
  }

  getHandleChangedValueFn(useHistoryPush) {
    const {
      history,
      routeConfiguration,
      config,
      location,
      params: currentPathParams = {},
    } = this.props;

    return createFilterValueChangeHandler(
      {
        history,
        routeConfiguration,
        config,
        location,
        currentPathParams,
        urlQueryParams: validUrlQueryParamsFromProps(this.props),
        setState: this.setState.bind(this),
        getState: () => this.state,
      },
      useHistoryPush
    );
  }

  handleSortBy(urlParam, values) {
    const { history, routeConfiguration, location } = this.props;
    onSortBy({
      history,
      routeConfiguration,
      location,
      urlQueryParams: validUrlQueryParamsFromProps(this.props),
      urlParam,
      values,
    });
  }

  // Reset all filter query parameters
  handleResetAll(e) {
    this.resetAll(e);

    // blur event target if event is passed
    if (e && e.currentTarget) {
      e.currentTarget.blur();
    }
  }

  render() {
    const {
      intl,
      listings = [],
      location,
      onManageDisableScrolling,
      pagination,
      scrollingDisabled,
      searchInProgress,
      searchListingsError,
      searchParams = {},
      routeConfiguration,
      config,
      params: currentPathParams = {},
      currentUser,
      soldView = false,
      countQuery,
    } = this.props;

    const {
      listingTypePathParam,
      sortConfig,
      validQueryParams,
      availableFilters,
      selectedFilters,
      isValidDatesFilter,
      selectedFiltersCountForMobile,
      totalItems,
      listingsAreLoaded,
      conflictingFilterActive,
      showCreateListingsLink,
      title,
      description,
      schema,
      marketplaceCurrency,
      listingCategories,
    } = getDerivedRenderData({
      intl,
      location,
      config,
      routeConfiguration,
      searchParams,
      pagination,
      listings,
      searchInProgress,
      currentPathParams,
      currentUser,
      soldView,
    });

    // CapeSwap: the picked category's type filter shows under the category, not in its own place
    const typeFilterConfig = typeFilterOf(validQueryParams, availableFilters);
    const shownFilters = typeFilterConfig
      ? availableFilters.filter(f => f !== typeFilterConfig)
      : availableFilters;
    const typeFilterMaybe = filterConfig =>
      typeFilterConfig && filterConfig.schemaType === 'category' ? { typeFilterConfig } : {};

    // HeroDrop: from tablet width up the sort options are a row of pills in the page header.
    // On a phone they stay in the template's dropdown, next to the "Filters" button.
    const sortBy = mode => {
      return sortConfig.active ? (
        <SortBy
          sort={validQueryParams[sortConfig.queryParamName]}
          isConflictingFilterActive={!!conflictingFilterActive}
          hasConflictingFilters={!!(sortConfig.conflictingFilters?.length > 0)}
          selectedFilters={selectedFilters}
          onSelect={this.handleSortBy}
          showAsPopup
          showAsPills={mode === SORT_MODE_DESKTOP}
          mode={mode}
          labelId={`${mode}-search-page-sort-by`}
          contentPlacementOffset={FILTER_DROPDOWN_OFFSET}
        />
      ) : null;
    };

    // The category picked in the filters (or in the page address), for the title and the breadcrumb
    const categoryPath = getCategoryPath(config.categoryConfiguration, validQueryParams);
    const noResultsInfo = (
      <NoSearchResultsMaybe
        listingsAreLoaded={listingsAreLoaded}
        totalItems={totalItems}
        location={location}
        resetAll={this.resetAll}
        showCreateListingsLink={showCreateListingsLink}
        // CapeSwap alerts (Build 7, ALERTS): "Tell me when one is listed" under the message
        alertSlot={
          <SearchAlert
            location={location}
            config={config}
            urlQueryParams={validQueryParams}
            categoryPath={categoryPath}
            place="noResults"
          />
        }
      />
    );

    // Set topbar class based on if a modal is open in
    // a child component
    const topbarClasses = this.state.isMobileModalOpen
      ? classNames(css.topbarBehindModal, css.topbar)
      : css.topbar;

    // N.B. openMobileMap button is sticky.
    // For some reason, stickyness doesn't work on Safari, if the element is <button>
    return (
      <Page
        scrollingDisabled={scrollingDisabled}
        description={description}
        title={title}
        schema={schema}
      >
        {/* RR-14: the header and the white menu row stay at the top of the window as one block,
            so the header never slides over the row's links */}
        <div className={topbarClasses}>
          <TopbarContainer currentSearchParams={validQueryParams} />
          <ShopMenuBar inStickyHeader />
        </div>
        {/* HeroDrop: breadcrumb and title on top, then the filter column beside the results */}
        <div id="main-content" className={css.browsePage} role="main">
          {/* CapeSwap Price Check (Build 5): while sold items show, the count of the items for
              sale is left out of the header. Its line stays, so nothing moves. */}
          <BrowseHeader
            categoryPath={categoryPath}
            keywords={validQueryParams.keywords}
            // Pre-launch fix 4: Shop all with the lowest price first is the "Deals" page
            deals={isDealsSearch(validQueryParams, {
              hasCategory: categoryPath.length > 0,
              soldView,
            })}
            // The "Key issues" menu item's page is called "Key issues", not "Comics". So are
            // "Variant covers", "First appearances" and "Signed comics".
            featurePageNameId={comicFeaturePageNameId(validQueryParams)}
            soldView={soldView}
            resultsCount={totalItems}
            listingsAreLoaded={listingsAreLoaded && !soldView}
            searchInProgress={searchInProgress && !soldView}
            // Sold items are always newest first, so the sort buttons leave with the count
            sortByComponent={soldView ? null : sortBy(SORT_MODE_DESKTOP)}
          />

          {/* CapeSwap search filters (RR-12): the item counts beside the filters' options, in
              the filter column and in the phone's panel */}
          <FilterCounts
            isOn={listingsAreLoaded && !soldView}
            countQuery={countQuery}
            urlQueryParams={validQueryParams}
            filterConfigs={availableFilters}
            listingCategories={listingCategories}
            keptParams={filterParams =>
              omitLimitedListingFieldParams(filterParams, {
                listingFieldsConfig: config.listing.listingFields,
                defaultFiltersConfig: config.search.defaultFilters,
                listingCategories,
                activeListingTypes: config.listing.listingTypes.map(c => c.listingType),
                currentPathParams,
              })
            }
          >
            <div className={css.browseColumns}>
              <aside
                className={css.browseFilterColumn}
                data-testid="filterColumnAside"
                aria-labelledby="SearchPageWithGrid_filtersTitle"
              >
                <div className={css.filtersHeader}>
                  <h2 id="SearchPageWithGrid_filtersTitle" className={css.filtersTitle}>
                    <FormattedMessage id="HeroDrop.browse.filtersTitle" />
                  </h2>
                  <button
                    type="button"
                    className={css.resetAllButton}
                    onClick={e => this.handleResetAll(e)}
                  >
                    <FormattedMessage id={'SearchFiltersMobile.resetAll'} />
                  </button>
                </div>
                {shownFilters.map(filterConfig => {
                  const key = `SearchFiltersDesktop.${filterConfig.scope || 'built-in'}.${
                    filterConfig.key
                  }`;
                  const filterId = `SearchFiltersDesktop.${filterConfig.key.toLowerCase()}`;
                  return (
                    <FilterComponent
                      key={key}
                      id={filterId}
                      className={css.filter}
                      config={filterConfig}
                      containerId="SearchPageWithGrid_DesktopFilters"
                      listingCategories={listingCategories}
                      marketplaceCurrency={marketplaceCurrency}
                      urlQueryParams={validQueryParams}
                      initialValues={initialValues(this.props, this.state.currentQueryParams)}
                      getHandleChangedValueFn={this.getHandleChangedValueFn}
                      intl={intl}
                      liveEdit
                      showAsPopup={false}
                      isDesktop
                      {...typeFilterMaybe(filterConfig)}
                    />
                  );
                })}
              </aside>

              <div className={css.browseResults}>
                {/* CapeSwap Say-it search: a typed sentence read into filters, shown as chips */}
                <SayItChips
                  location={location}
                  history={this.props.history}
                  config={config}
                  routeConfiguration={routeConfiguration}
                  intl={intl}
                />
                {/* CapeSwap Exactly this item: "Only this exact item" when the search has a number */}
                <ExactItemToggle
                  location={location}
                  history={this.props.history}
                  config={config}
                  routeConfiguration={routeConfiguration}
                />
                {/* CapeSwap Price Check (Build 5, PRICE_CHECK): the "Sold" switch */}
                <SoldToggle
                  location={location}
                  history={this.props.history}
                  routeConfiguration={routeConfiguration}
                />
                <SearchFiltersMobile
                  // Pre-launch fix 2: with nothing found, this bar holds the whole "couldn't
                  // find" box. It then scrolls away like the rest of the page, so the sold items
                  // below are not covered by it on a phone.
                  className={classNames(css.searchFiltersMobileList, {
                    [css.searchFiltersMobileNoResults]:
                      listingsAreLoaded && totalItems === 0 && !soldView,
                  })}
                  urlQueryParams={validQueryParams}
                  sortByComponent={soldView ? null : sortBy('mobile')}
                  listingsAreLoaded={listingsAreLoaded}
                  resultsCount={totalItems}
                  searchInProgress={searchInProgress}
                  searchListingsError={searchListingsError}
                  showAsModalMaxWidth={MODAL_BREAKPOINT}
                  onManageDisableScrolling={onManageDisableScrolling}
                  onOpenModal={this.onOpenMobileModal}
                  onCloseModal={this.onCloseMobileModal}
                  resetAll={this.resetAll}
                  selectedFiltersCount={selectedFiltersCountForMobile}
                  pickedFilters={getPickedFilters({
                    urlQueryParams: validQueryParams,
                    filterConfigs: availableFilters,
                    listingCategories,
                    marketplaceCurrency,
                    intl,
                  })}
                  isMapVariant={false}
                  noResultsInfo={soldView ? null : noResultsInfo}
                  location={location}
                >
                  {shownFilters.map(filterConfig => {
                    const key = `SearchFiltersMobile.${filterConfig.scope || 'built-in'}.${
                      filterConfig.key
                    }`;
                    const filterId = `SearchFiltersMobile.${filterConfig.key.toLowerCase()}`;

                    return (
                      <FilterComponent
                        key={key}
                        id={filterId}
                        config={filterConfig}
                        containerId="SearchPage_MobileFilters"
                        listingCategories={listingCategories}
                        marketplaceCurrency={marketplaceCurrency}
                        urlQueryParams={validQueryParams}
                        initialValues={initialValues(this.props, this.state.currentQueryParams)}
                        getHandleChangedValueFn={this.getHandleChangedValueFn}
                        intl={intl}
                        liveEdit
                        showAsPopup={false}
                        {...typeFilterMaybe(filterConfig)}
                      />
                    );
                  })}
                </SearchFiltersMobile>
                {soldView ? (
                  // CapeSwap Price Check (Build 5, PRICE_CHECK): with the "Sold" switch on, sold
                  // items take the place of the items for sale, their messages and page numbers
                  <SoldResults
                    location={location}
                    history={this.props.history}
                    routeConfiguration={routeConfiguration}
                    config={config}
                  />
                ) : (
                  <>
                    {/* CapeSwap alerts (Build 7, ALERTS): "Tell me when one is listed", above the
                      results. With no results the message below has the button. */}
                    {listingsAreLoaded && totalItems === 0 ? null : (
                      <SearchAlert
                        location={location}
                        config={config}
                        urlQueryParams={validQueryParams}
                        categoryPath={categoryPath}
                      />
                    )}
                    {/* On a phone the bar above shows this message. From tablet width up it is shown here. */}
                    <div className={css.noResultsDesktop}>{noResultsInfo}</div>
                    <div
                      className={classNames(css.listingsForGridVariant, {
                        [css.newSearchInProgress]: !(listingsAreLoaded || searchListingsError),
                        // Pre-launch fix 2: with nothing found, the empty results take no room,
                        // so the sold items below sit right under the message
                        [css.listingsNoResults]: listingsAreLoaded && totalItems === 0,
                      })}
                    >
                      <SearchErrors
                        searchListingsError={searchListingsError}
                        isValidDatesFilter={isValidDatesFilter}
                        params={currentPathParams}
                        location={location}
                      />
                      {/* CapeSwap Family Mode (10): "Family Mode is on. Mature items are hidden." */}
                      <FamilyModeSearchLine />
                      {/* CapeSwap Ships to my country (12): "Showing items that ship to Canada." */}
                      <ShipsToSearchLine />
                      <SearchResultsPanel
                        className={css.searchListingsPanel}
                        listings={listings}
                        pagination={listingsAreLoaded ? pagination : null}
                        search={parse(location.search)}
                        isMapVariant={false}
                        listingTypeParam={listingTypePathParam}
                        intl={intl}
                        exactItemNumber={exactNumberOf(location.search, config)}
                      />
                    </div>
                    {/* CapeSwap pre-launch fix 2: a search that found nothing for sale shows the
                      newest sold items that fit it, under the "couldn't find" message */}
                    <SoldMatches
                      show={listingsAreLoaded && totalItems === 0 && !searchListingsError}
                      location={location}
                      routeConfiguration={routeConfiguration}
                      config={config}
                    />
                  </>
                )}
              </div>
            </div>
          </FilterCounts>
        </div>
        <FooterContainer />
      </Page>
    );
  }
}

/**
 * SearchPage "container" (grid layout): selects Redux state and dispatch handlers, then passes the
 * same prop surface as before to `SearchPageComponent` via `SearchPageAccessWrapper`.
 *
 * @param {Object} props - Router / route props from `routeConfiguration.js` and `Routes.js`
 * @returns {JSX.Element}
 */
const SearchPage = props => {
  const dispatch = useDispatch();
  const selectListingsById = useMemo(makeGetListingsByIdSelector, []);

  const currentUser = useSelector(state => state.user?.currentUser);
  const {
    pagination,
    searchInProgress,
    searchListingsError,
    searchParams,
    countQuery,
  } = useSelector(state => state.SearchPage);
  const allListings = useSelector(state =>
    selectListingsById(state, state.SearchPage.currentPageResultIds)
  );
  // CapeSwap Family Mode (10): while it is on, mature listings are left out of the results and
  // the map. Sharetribe can't search on metadata, so they are left out after loading.
  const familyMode = useFamilyMode();
  const familyListings = useMemo(() => withoutFamilyHidden(allListings, familyMode), [
    allListings,
    familyMode,
  ]);
  // CapeSwap Ships to my country (22 features, 12): a visitor outside the United States sees
  // only what ships to them
  const shippedListings = useShipsToSearch(familyListings, props);
  // CapeSwap Collector fact tags (22 features, 21): the "Collector facts" filter, kept here
  // while Sharetribe's search can't do it
  const factListings = useFactTagsSearch(shippedListings, props);
  // CapeSwap search filters (RR-12): never an item that doesn't fit the grade, the maker or
  // "Accepts offers"
  const listings = useSearchFilterMatches(factListings, props);
  // The count goes with what these two leave on the page
  // User friction #19: the count left in the mature listings Family Mode hides
  const hiddenCount = allListings.length - listings.length;
  const shownPagination = useMemo(() => paginationAfterHiding(pagination, hiddenCount), [
    pagination,
    hiddenCount,
  ]);
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  // CapeSwap Price Check (Build 5, PRICE_CHECK): true while the "Sold" switch is on. Always
  // false with the build off, and while the visitor has Family Mode on.
  const soldView = useSoldView();

  const onManageDisableScrolling = useCallback(
    (componentId, disableScrolling) =>
      dispatch(manageDisableScrolling(componentId, disableScrolling)),
    [dispatch]
  );

  return (
    <SearchPageAccessWrapper
      {...props}
      PageComponent={SearchPageComponent}
      currentUser={currentUser}
      listings={listings}
      pagination={shownPagination}
      scrollingDisabled={scrollingDisabled}
      searchInProgress={searchInProgress}
      searchListingsError={searchListingsError}
      searchParams={searchParams}
      onManageDisableScrolling={onManageDisableScrolling}
      soldView={soldView}
      // Family Mode leaves mature listings out after loading, so the counts would be too high
      countQuery={familyMode ? null : countQuery}
    />
  );
};

export default SearchPage;
