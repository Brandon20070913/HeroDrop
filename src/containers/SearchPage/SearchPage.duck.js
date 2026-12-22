import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { createImageVariantConfig } from '../../util/sdkLoader';
import { isErrorUserPendingApproval, isForbiddenError, storableError } from '../../util/errors';
import { convertUnitToSubUnit, unitDivisor } from '../../util/currency';
import {
  parseDateFromISO8601,
  getExclusiveEndDate,
  addTime,
  subtractTime,
  daysBetween,
  getStartOf,
} from '../../util/dates';
import { constructQueryParamName, isOriginInUse } from '../../util/search';
import { hasPermissionToViewData, isUserAuthorized } from '../../util/userHelpers';
import { parse } from '../../util/urlHelpers';
import { getReferralParams } from '../../util/webStorageHelpers';

import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import {
  ITEM_NUMBER_FIELD,
  hasItemNumberField,
  itemNumberVariants,
  normalizeItemNumber,
} from '../../util/capeswapExactItemCore';
import { widenKeywords } from '../../util/capeswapSearchWords';
import { getUniverseField } from '../../util/capeswapUniverses';
import { isFeature22OnInState } from '../../util/capeswapFeatures22';
import { searchChoicesFor } from '../../util/capeswapShipsToCore';
import { FACT_TAGS_PARAM } from '../../util/capeswapFactTags';
import { isBuyingOnInState } from '../../util/capeswapBuying';
import { GRADE_PARAM, cleanSearchFilterParams } from '../../util/capeswapSearchFilters';
import { countableQuery } from '../../util/capeswapFilterCounts';
import { SOLD_PARAM } from './CapeSwapSold/soldParam';
import searchFilters from '../../config/configSearchFilters';

// CapeSwap Exactly this item: the exact search keeps to the item number, not the words
const omitKeywords = ({ keywords, ...rest }) => rest;

// Pagination page size might need to be dynamic on responsive page layouts
// Current design has max 3 columns 12 is divisible by 2 and 3
// So, there's enough cards to fill all columns on full pagination pages
const RESULT_PAGE_SIZE = 24;

// ================ Helper Functions ================ //

const resultIds = data => {
  const listings = data.data;
  return listings
    .filter(l => !l.attributes.deleted && l.attributes.state === 'published')
    .map(l => l.id);
};

// CapeSwap Ships to my country (22 features, 12): "Ships to" can be searched once its search
// schema is set in Sharetribe (see the batch notes). Until then Sharetribe answers 400, the
// search runs again without it, and this remembers not to ask again. The listing cards hide
// what doesn't ship either way; with the schema, the result count and the pages are right too.
let shipsToSearchRefused = false;
// What the last search in this browser asked for: 'us-canada,worldwide', 'worldwide', '' for
// everything, or null before any search ran here
let shipsToSearchKey = null;

/**
 * What a search should ask for now, for the visitor's country: 'us-canada,worldwide',
 * 'worldwide', or '' for everything (a visitor in the United States, a country not known
 * yet, the feature off, or no search schema).
 */
export const shipsToSearchKeyOf = state => {
  const choices =
    !shipsToSearchRefused && isFeature22OnInState(state, 'shipsTo')
      ? searchChoicesFor(state?.capeswapFeatures22?.buyerCountry?.country)
      : null;
  return choices ? choices.join(',') : '';
};
export const shipsToSearchKeyUsed = () => shipsToSearchKey;

// CapeSwap Collector fact tags (22 features, 21): the same for the "Collector facts" filter.
// Until its search schema is set, Sharetribe answers 400, the search runs again without the
// filter, and the page keeps only the matching listings itself (useFactTagsSearch.js).
let factTagsSearchRefused = false;
export const isFactTagsSearchRefused = () => factTagsSearchRefused;

// ================ Async Thunks ================ //

/////////////////////
// Search Listings //
/////////////////////
const searchListingsPayloadCreator = ({ searchParams, config }, thunkAPI) => {
  const { dispatch, getState, rejectWithValue, fulfillWithValue, extra: sdk } = thunkAPI;
  // SearchPage can enforce listing query to only those listings with valid listingType
  // NOTE: this only works if you have set 'enum' type search schema to listing's public data fields
  //       - listingType
  //       Same setup could be expanded to 2 other extended data fields:
  //       - transactionProcessAlias
  //       - unitType
  //       ...and then turned enforceValidListingType config to true in listing/defaultListing.js
  // Read More:
  // https://www.sharetribe.com/docs/how-to/manage-search-schemas-with-flex-cli/#adding-listing-search-schemas
  const searchValidListingTypes = (listingTypes, listingTypePathParam, isListingTypeVariant) => {
    return isListingTypeVariant
      ? {
          pub_listingType: listingTypePathParam,
        }
      : config.listing.enforceValidListingType
      ? {
          pub_listingType: listingTypes.map(l => l.listingType),
          // pub_transactionProcessAlias: listingTypes.map(l => l.transactionType.alias),
          // pub_unitType: listingTypes.map(l => l.transactionType.unitType),
        }
      : {};
  };

  const constructCategoryPropertiesForAPI = (queryParamPrefix, categories, level, params) => {
    const levelKey = `${queryParamPrefix}${level}`;
    const levelValue =
      typeof params?.[levelKey] !== 'undefined' ? `${params?.[levelKey]}` : undefined;
    const foundCategory = categories.find(cat => cat.id === levelValue);
    const subcategories = foundCategory?.subcategories || [];
    // Note: we might need to prepare nested categories too: categoryLevel1, categoryLevel2, categoryLevel3
    return foundCategory && subcategories.length > 0
      ? {
          [levelKey]: levelValue,
          ...constructCategoryPropertiesForAPI(queryParamPrefix, subcategories, level + 1, params),
        }
      : foundCategory
      ? { [levelKey]: levelValue }
      : {};
  };

  /**
   * Category filter params are prepared here. We omit invalid category names.
   * I.e. params that are not part of the currently configured category tree.
   *
   * @param {string} paramName - The name of the parameter to prepare.
   * @param {Object} params - The search params object.
   * @returns {Object} The prepared parameter object.
   */
  const prepareCategoryParams = (paramName, params) => {
    const categoryConfig = config.search.defaultFilters?.find(f => f.schemaType === 'category');
    const categories = config.categoryConfiguration.categories;
    const { key, scope } = categoryConfig || {};
    const categoryParamPrefix = constructQueryParamName(key, scope);
    return paramName.startsWith(categoryParamPrefix)
      ? constructCategoryPropertiesForAPI(categoryParamPrefix, categories, 1, params)
      : {};
  };

  const constructIntegerRangePropertyForAPI = (queryParamPrefix, params) => {
    const integerValue = params?.[queryParamPrefix];
    const [min, max] = integerValue ? integerValue.split(',') : [];
    // NOTE: long filter needs exclusive max value on API side
    const inclusiveMin = Number.parseInt(min, 10);
    const exclusiveMax = Number.parseInt(max, 10) + 1;

    // NOTE: currently we don't validate the range values against the integer range config,
    // but we might want to do that in the future.

    return Number.isInteger(inclusiveMin) && Number.isInteger(exclusiveMax)
      ? { [queryParamPrefix]: [inclusiveMin, exclusiveMax].join(',') }
      : {};
  };

  /**
   * Integer range filter values are converted to API params of type 'long'.
   *
   * The range end must be exclusive. E.g. 1000,2000 -> 1000,2001
   *
   * NOTE: currently we don't validate the range values against the integer range config,
   * but we might want to do that in the future.
   *
   * @param {string} paramName - The name of the parameter to prepare.
   * @param {Object} params - The search params object.
   * @returns {Object} The prepared parameter object.
   */
  const prepareIntegerRangeParam = (paramName, params) => {
    const integerRangeConfig = config.listing.listingFields?.find(f => {
      const isInteger = f.schemaType === 'long';
      const isCorrectExtendedDataKey = constructQueryParamName(f.key, f.scope) === paramName;
      return isInteger && isCorrectExtendedDataKey;
    });
    const { key, scope } = integerRangeConfig || {};
    const integerParamPrefix = constructQueryParamName(key, scope);
    return paramName.startsWith(integerParamPrefix)
      ? constructIntegerRangePropertyForAPI(integerParamPrefix, params)
      : {};
  };

  // CapeSwap search filters (RR-12): the grade range, "96,98" => "96,99"
  const prepareGradeParam = (paramName, params) =>
    paramName === GRADE_PARAM ? constructIntegerRangePropertyForAPI(GRADE_PARAM, params) : {};

  // This function goes through given params and if there's a specific handler for the parameter type,
  // it calls the handler to prepare the property for API.
  // Otherwise, it just passes the param through.
  const prepareAPIParams = (params, paramHandlers) => {
    const pickedKeys = Object.entries(params).reduce((picked, [k, v]) => {
      const preparedParams = paramHandlers.reduce((picked, fn) => {
        return { ...picked, ...fn(k, params) };
      }, {});

      // If the param is not handled by any of the handlers, we pass it through.
      const currentParam = Object.keys(preparedParams).length > 0 ? preparedParams : { [k]: v };

      return { ...picked, ...currentParam };
    }, {});

    return pickedKeys;
  };

  const priceSearchParams = priceParam => {
    const inSubunits = value => convertUnitToSubUnit(value, unitDivisor(config.currency));
    const values = priceParam ? priceParam.split(',') : [];
    return priceParam && values.length === 2
      ? {
          price: [inSubunits(values[0]), inSubunits(values[1]) + 1].join(','),
        }
      : {};
  };

  const datesSearchParams = datesParam => {
    const searchTZ = 'Etc/UTC';
    const datesFilter = config.search.defaultFilters.find(f => f.key === 'dates');
    const values = datesParam ? datesParam.split(',') : [];
    const hasValues = datesFilter && datesParam && values.length === 2;
    const { dateRangeMode, availability } = datesFilter || {};
    const isNightlyMode = dateRangeMode === 'night';
    const isEntireRangeAvailable = availability === 'time-full';

    // SearchPage need to use a single time zone but listings can have different time zones
    // We need to expand/prolong the time window (start & end) to cover other time zones too.
    //
    // NOTE: you might want to consider changing UI so that
    //   1) location is always asked first before date range
    //   2) use some 3rd party service to convert location to time zone (IANA tz name)
    //   3) Make exact dates filtering against that specific time zone
    //   This setup would be better for dates filter,
    //   but it enforces a UX where location is always asked first and therefore configurability
    const getProlongedStart = date => subtractTime(date, 14, 'hours', searchTZ);
    const getProlongedEnd = date => addTime(date, 12, 'hours', searchTZ);

    const startDate = hasValues ? parseDateFromISO8601(values[0], searchTZ) : null;
    const endRaw = hasValues ? parseDateFromISO8601(values[1], searchTZ) : null;
    const endDate =
      hasValues && isNightlyMode
        ? endRaw
        : hasValues
        ? getExclusiveEndDate(endRaw, searchTZ)
        : null;

    const today = getStartOf(new Date(), 'day', searchTZ);
    const possibleStartDate = subtractTime(today, 14, 'hours', searchTZ);
    const hasValidDates =
      hasValues &&
      startDate.getTime() >= possibleStartDate.getTime() &&
      startDate.getTime() <= endDate.getTime();

    const dayCount = isEntireRangeAvailable ? daysBetween(startDate, endDate) : 1;
    const day = 1440;
    const hour = 60;
    // When entire range is required to be available, we count minutes of included date range,
    // but there's a need to subtract one hour due to possibility of daylight saving time.
    // If partial range is needed, then we just make sure that the shortest time unit supported
    // is available within the range.
    // You might want to customize this to match with your time units (e.g. day: 1440 - 60)
    const minDuration = isEntireRangeAvailable ? dayCount * day - hour : hour;
    return hasValidDates
      ? {
          start: getProlongedStart(startDate),
          end: getProlongedEnd(endDate),
          // Availability can be time-full or time-partial.
          // However, due to prolonged time window, we need to use time-partial.
          availability: 'time-partial',
          // minDuration uses minutes
          minDuration,
        }
      : {};
  };

  const stockFilters = datesMaybe => {
    const hasDatesFilterInUse = Object.keys(datesMaybe).length > 0;

    // If dates filter is not in use,
    //   1) Add minStock filter with default value (1)
    //   2) Add relaxed stockMode: "match-undefined"
    // The latter is used to filter out all the listings that explicitly are out of stock,
    // but keeps bookable and inquiry listings.
    return hasDatesFilterInUse ? {} : { minStock: 1, stockMode: 'match-undefined' };
  };

  const seatsSearchParams = (seats, datesMaybe) => {
    const seatsFilter = config.search.defaultFilters.find(f => f.key === 'seats');
    const hasDatesFilterInUse = Object.keys(datesMaybe).length > 0;

    // Seats filter cannot be applied without dates
    return hasDatesFilterInUse && seatsFilter ? { seats } : {};
  };

  const sortSearchParams = (sortParam, hasKeywords) => {
    const sortConfig = config?.search?.sortConfig || {};
    // If no sort options are set, defaultSort will be undefined
    const defaultSort = sortConfig?.options?.[0]?.key;
    const relevanceEnabled = sortConfig.options?.some(
      option => option.key === sortConfig.relevanceKey
    );

    // User-specified sort takes priority
    if (sortParam !== undefined && sortParam !== sortConfig.relevanceKey) {
      return { sort: sortParam };
    }

    // No sort parameter needed when keyword search is used or sort config is inactive
    if (relevanceEnabled && (hasKeywords || !sortConfig.active)) {
      return {};
    }

    // Fall back to default sort
    return { sort: defaultSort };
  };

  const {
    perPage,
    price,
    dates,
    seats,
    sort,
    mapSearch,
    listingTypePathParam,
    isListingTypeVariant,
    exactItem,
    ...restOfParams
  } = searchParams;
  // The params related to default filters are prepared one-by-one
  // We could consider moving them to the prepareAPIParams function too.
  const priceMaybe = priceSearchParams(price);
  const datesMaybe = datesSearchParams(dates);
  const stockMaybe = stockFilters(datesMaybe);
  const seatsMaybe = seatsSearchParams(seats, datesMaybe);
  const sortMaybe = sortSearchParams(sort, searchParams?.keywords !== undefined);

  // Filter out potential referral data parameters so that they are not included in the API query
  const { userTypes = [] } = config.user;
  const validReferralSources = getReferralParams(userTypes);
  const apiParamsRaw = cleanSearchFilterParams(
    Object.fromEntries(
      Object.entries(restOfParams).filter(entry => {
        const [key, value] = entry;

        return !validReferralSources.includes(key);
      })
    ),
    { offersOn: isBuyingOnInState(typeof getState === 'function' ? getState() : null, 'offers') }
  );

  const params = {
    // The params that are related to listing fields and categories are prepared here.
    // We add handler functions that check category and integer range configurations.
    // - With category params, we essentially just omit invalid category names.
    //   I.e. params that are not part of the currently configured category tree.
    // - With integer range params, we prepare the property for API.
    //   I.e. the range end must be exclusive. E.g. 1000,2000 -> 1000,2001
    // Note: invalid independent search params are still passed through
    ...prepareAPIParams(apiParamsRaw, [
      prepareCategoryParams,
      prepareIntegerRangeParam,
      prepareGradeParam,
    ]),
    // If the search page variant is of type /s/:listingType, this sets the pub_listingType
    // query parameter to the value of the listing type path parameter. The ordering matters here,
    // since this value overrides any possible pub_listingType value coming from query parameters
    // i.e. the previous row.
    //
    // Only one value is currently supported in pub_listingType – if you want to support e.g.
    // /s/:listingType?pub_listingType=[otherListingType] => pub_listingType=listingType,otherListingType,
    // you'll need to customize a logic that merges the query param and path param values.
    ...searchValidListingTypes(
      config.listing.listingTypes,
      listingTypePathParam,
      isListingTypeVariant
    ),
    ...priceMaybe,
    ...datesMaybe,
    ...stockMaybe,
    ...seatsMaybe,
    ...sortMaybe,
    perPage,
  };

  // CapeSwap (fix #17): nicknames ("spidey") and small typos of known names ("marvl") also look
  // for the full name. The visitor's own words stay as they are.
  if (typeof params.keywords === 'string') {
    const universeNames = (getUniverseField(config?.listing?.listingFields)?.options || []).map(
      o => o?.label
    );
    params.keywords = widenKeywords(params.keywords, { extraNames: universeNames });
  }

  // CapeSwap Exactly this item: only listings whose item number field is the searched number
  // (any of the ways a seller may have typed it), whatever other words the search had. Should
  // the field not be searchable yet (CONSOLE-TODO.md), the search runs again as a plain one.
  const exactVariants = exactItem ? itemNumberVariants(exactItem.number) : [];
  const exactParams =
    exactVariants.length > 0
      ? {
          ...omitKeywords(params),
          [`pub_${ITEM_NUMBER_FIELD}`]: exactVariants.join(','),
        }
      : null;
  // CapeSwap Ships to my country (12): for a visitor outside the United States, only listings
  // whose "Ships to" covers their country
  const shipsToKey = shipsToSearchKeyOf(typeof getState === 'function' ? getState() : null);
  if (typeof window !== 'undefined') {
    shipsToSearchKey = shipsToKey;
  }
  // "Ships to" and "Collector facts" are filters Sharetribe may not know yet. A search it
  // refuses (400) runs again without them, one at a time, and what was refused is remembered.
  const queryListings = async queryParams => {
    const { [FACT_TAGS_PARAM]: factTags, ...plain } = queryParams;
    const facts = factTags && !factTagsSearchRefused ? { [FACT_TAGS_PARAM]: factTags } : null;
    const ships = shipsToKey ? { pub_shipsTo: shipsToKey } : null;
    if (!facts && !ships) {
      return sdk.listings.query(plain);
    }
    const refused = e => {
      if (e?.status !== 400) {
        throw e;
      }
    };
    try {
      return await sdk.listings.query({ ...plain, ...ships, ...facts });
    } catch (e) {
      refused(e);
    }
    if (facts && ships) {
      try {
        const response = await sdk.listings.query({ ...plain, ...ships });
        factTagsSearchRefused = true;
        return response;
      } catch (e) {
        refused(e);
      }
    }
    const response = await sdk.listings.query(plain);
    if (facts) {
      factTagsSearchRefused = true;
    }
    if (ships) {
      shipsToSearchRefused = true;
      if (typeof window !== 'undefined') {
        shipsToSearchKey = '';
      }
    }
    return response;
  };

  // CapeSwap search filters (RR-12): the item counts beside the filters start from the search
  // that made the results
  let searchedFor = exactParams || params;
  const query = exactParams
    ? queryListings(exactParams).catch(e => {
        if (e?.status === 400) {
          searchedFor = params;
          return queryListings(params);
        }
        throw e;
      })
    : queryListings(params);

  return query
    .then(response => {
      const listingFields = config?.listing?.listingFields;
      const sanitizeConfig = { listingFields };

      dispatch(addMarketplaceEntities(response, sanitizeConfig));
      return fulfillWithValue(response, {
        countQuery: shipsToKey ? null : countableQuery(searchedFor),
      });
    })
    .catch(e => {
      const error = storableError(e);
      if (!(isErrorUserPendingApproval(error) || isForbiddenError(error))) {
        return rejectWithValue(error);
      }
      return rejectWithValue(error);
    });
};

export const searchListings = createAsyncThunk(
  'SearchPage/searchListings',
  searchListingsPayloadCreator
);

// ================ Slice ================ //

const searchPageSlice = createSlice({
  name: 'SearchPage',
  initialState: {
    pagination: null,
    searchParams: null,
    searchInProgress: false,
    searchListingsError: null,
    currentPageResultIds: [],
    activeListingId: null,
    // CapeSwap search filters (RR-12): the last search as Sharetribe got it, for the item
    // counts. null when the counts wouldn't match the results.
    countQuery: null,
  },
  reducers: {
    setActiveListing: (state, action) => {
      state.activeListingId = action.payload;
    },
  },
  extraReducers: builder => {
    // Search Listings
    builder
      .addCase(searchListings.pending, (state, action) => {
        state.searchParams = action.meta.arg.searchParams;
        state.searchInProgress = true;
        state.searchListingsError = null;
      })
      .addCase(searchListings.fulfilled, (state, action) => {
        state.currentPageResultIds = resultIds(action.payload.data);
        state.pagination = action.payload.data.meta;
        state.countQuery = action.meta.countQuery || null;
        state.searchInProgress = false;
      })
      .addCase(searchListings.rejected, (state, action) => {
        console.error(action.payload);
        state.searchInProgress = false;
        state.searchListingsError = action.payload;
      });
  },
});

// Export the action creator
export const { setActiveListing } = searchPageSlice.actions;

export default searchPageSlice.reducer;

// ================ Load data ================ //

export const loadData = (params, search, config) => (dispatch, getState, sdk) => {
  // In private marketplace mode, this page won't fetch data if the user is unauthorized
  const { listingType: listingTypePathParam } = params || {};
  const state = getState();
  const currentUser = state.user?.currentUser;
  const isAuthorized = currentUser && isUserAuthorized(currentUser);
  const hasViewingRights = currentUser && hasPermissionToViewData(currentUser);
  const isPrivateMarketplace = config.accessControl.marketplace.private === true;
  const canFetchData =
    !isPrivateMarketplace || (isPrivateMarketplace && isAuthorized && hasViewingRights);
  if (!canFetchData) {
    return Promise.resolve();
  }

  const queryParams = parse(search, {
    latlng: ['origin'],
    latlngBounds: ['bounds'],
  });

  // CapeSwap Say-it search: sayit and said only mark where the filters came from
  // CapeSwap Price Check (Build 5, PRICE_CHECK): "sold" is the page's own "Sold" switch.
  // Sharetribe's search doesn't know it, so it is always taken out, with the build on or off.
  const {
    page = 1,
    address,
    origin,
    sayit,
    said,
    exact,
    [SOLD_PARAM]: omitSold,
    ...rest
  } = queryParams;
  // CapeSwap Exactly this item: "exact" is the item number to keep to, when the marketplace has
  // the item number field
  const exactNumber = hasItemNumberField(config.listing?.listingFields)
    ? normalizeItemNumber(exact)
    : '';
  const exactItemMaybe = exactNumber ? { exactItem: { number: exactNumber } } : {};
  const originMaybe = isOriginInUse(config) && origin ? { origin } : {};

  const listingTypeVariantMaybe = listingTypePathParam
    ? { listingTypePathParam, isListingTypeVariant: true }
    : {};

  const {
    aspectWidth = 1,
    aspectHeight = 1,
    variantPrefix = 'listing-card',
  } = config.layout.listingImage;
  const aspectRatio = aspectHeight / aspectWidth;

  const searchListingsCall = searchListings({
    searchParams: {
      ...rest,
      ...originMaybe,
      ...listingTypeVariantMaybe,
      ...exactItemMaybe,
      page,
      perPage: RESULT_PAGE_SIZE,
      include: ['author', 'images'],
      'fields.listing': [
        'title',
        'geolocation',
        'price',
        'deleted',
        'state',
        'publicData.listingType',
        'publicData.transactionProcessAlias',
        // CapeSwap Family Mode (10): mature listings are hidden while it is on
        'publicData.mature',
        'metadata.matureFlag',
        // CapeSwap Ships to my country (12): where the listing ships
        'publicData.shipsTo',
        'publicData.shipsInternationally',
        // User friction #24: the card's shipping line
        'publicData.shippingEnabled',
        'publicData.shippingPriceInSubunitsOneItem',
        'publicData.pickupEnabled',
        'publicData.shipsFrom',
        // CapeSwap Collector fact tags (21): the tags, and the older fields that held them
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
        // CapeSwap search filters (RR-12): what the grade, maker and offers filters read
        `publicData.${searchFilters.grade.key}`,
        `publicData.${searchFilters.maker.key}`,
        `publicData.${searchFilters.offers.key}`,
        // CapeSwap Exactly this item: the "Exact match" label
        `publicData.${ITEM_NUMBER_FIELD}`,
        // These help rendering of 'purchase' listings,
        // when transitioning from search page to listing page
        'publicData.pickupEnabled',
        'publicData.shipsFrom',
        'publicData.shippingEnabled',
        'publicData.priceVariationsEnabled',
        'publicData.priceVariants',
        // CapeSwap Shop sales (22 features, 14): a running sale, for the crossed-out price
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
    },
    config,
  });

  return dispatch(searchListingsCall);
};
