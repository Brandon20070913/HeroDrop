import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { storableError } from '../../util/errors';
import { parse, getValidInboxSort } from '../../util/urlHelpers';
import {
  getAllTransitionsForEveryProcess,
  getSupportedProcessesInfo,
} from '../../transactions/transaction';
import { isBuyingOnInState } from '../../util/capeswapBuying';
import { UNPAID_OFFER_STEPS } from '../../util/capeswapOffersCore';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';

const INBOX_PAGE_SIZE = 10;

// ================ Helper functions ================ //

const entityRefs = entities =>
  entities.map(entity => ({
    id: entity.id,
    type: entity.type,
  }));

// ================ Slice ================ //

const inboxPageSlice = createSlice({
  name: 'InboxPage',
  initialState: {
    fetchInProgress: false,
    fetchOrdersOrSalesError: null,
    pagination: null,
    transactionRefs: [],
  },
  reducers: {},
  extraReducers: builder => {
    builder
      .addCase(loadDataThunk.pending, state => {
        state.fetchInProgress = true;
        state.fetchOrdersOrSalesError = null;
      })
      .addCase(loadDataThunk.fulfilled, (state, action) => {
        const transactions = action.payload.data.data;
        state.fetchInProgress = false;
        state.transactionRefs = entityRefs(transactions);
        state.pagination = action.payload.data.meta;
      })
      .addCase(loadDataThunk.rejected, (state, action) => {
        console.error(action.payload || action.error);
        state.fetchInProgress = false;
        state.fetchOrdersOrSalesError = action.payload;
      });
  },
});

export default inboxPageSlice.reducer;

// ================ Load data ================ //

// CapeSwap offers (Build 6, OFFERS): the Offers tab. Every offer the member made or got that
// was not paid (yet): waiting, accepted and on hold, or ended. The member is the buyer of some
// and the seller of others, so nothing is asked "only" as one of them.
const loadOffers = ({ search }, { dispatch, rejectWithValue, extra: sdk }) => {
  const { page = 1 } = parse(search);
  return sdk.transactions
    .query({
      lastTransitions: UNPAID_OFFER_STEPS,
      include: ['listing', 'listing.images', 'provider', 'customer'],
      'fields.transaction': [
        'processName',
        'lastTransition',
        'lastTransitionedAt',
        'transitions',
        'payinTotal',
        'payoutTotal',
        'lineItems',
        'metadata',
      ],
      'fields.listing': ['title', 'price', 'state', 'deleted', 'publicData.unitType'],
      // Offers are amounts only: no name and no picture of the other side is asked for
      'fields.user': ['deleted', 'banned'],
      'fields.image': ['variants.square-small', 'variants.square-small2x'],
      'limit.images': 1,
      page,
      perPage: INBOX_PAGE_SIZE,
    })
    .then(response => {
      dispatch(addMarketplaceEntities(response));
      return response;
    })
    .catch(e => rejectWithValue(storableError(e)));
};

const loadDataPayloadCreator = ({ params, search }, thunkApi) => {
  const { dispatch, getState, rejectWithValue, extra: sdk } = thunkApi;
  const { tab } = params;
  if (tab === 'offers') {
    return loadOffers({ search }, thunkApi);
  }

  const onlyFilterValues = {
    orders: 'order',
    sales: 'sale',
  };

  const onlyFilter = onlyFilterValues[tab];
  if (!onlyFilter) {
    return Promise.reject(new Error(`Invalid tab for InboxPage: ${tab}`));
  }

  const { page = 1, sort } = parse(search);
  const processNames = getSupportedProcessesInfo().map(p => p.name);
  // CapeSwap offers (Build 6): while offers are on, an offer that was not paid is not an order
  // or a sale yet. It is on the Offers tab; these two tabs ask for everything else.
  const withoutUnpaidOffers = isBuyingOnInState(getState(), 'offers')
    ? {
        lastTransitions: [...new Set(getAllTransitionsForEveryProcess())].filter(
          transition => !UNPAID_OFFER_STEPS.includes(transition)
        ),
      }
    : {};

  const apiQueryParams = {
    only: onlyFilter,
    processNames,
    ...withoutUnpaidOffers,
    include: [
      'listing',
      // HeroDrop: the first photo of the listing, for the small picture on each inbox row
      'listing.images',
      'provider',
      'provider.profileImage',
      'customer',
      'customer.profileImage',
      'booking',
    ],
    'fields.transaction': [
      'processName',
      'lastTransition',
      'lastTransitionedAt',
      'transitions',
      'payinTotal',
      'payoutTotal',
      'lineItems',
    ],
    'fields.listing': [
      'title',
      'availabilityPlan',
      'publicData.listingType',
      'publicData.transactionProcessAlias',
      'publicData.unitType',
    ],
    'fields.user': [
      'profile.displayName',
      'profile.abbreviatedName',
      'deleted',
      'banned',
      // HeroDrop: the Trusted Seller badge after a seller's name
      'profile.metadata',
      'profile.publicData.badgeStyle',
    ],
    'fields.image': ['variants.square-small', 'variants.square-small2x'],
    'limit.images': 1,
    page,
    perPage: INBOX_PAGE_SIZE,
    ...getValidInboxSort(sort),
  };

  return sdk.transactions
    .query(apiQueryParams)
    .then(response => {
      dispatch(addMarketplaceEntities(response));
      return response;
    })
    .catch(e => {
      return rejectWithValue(storableError(e));
    });
};

export const loadDataThunk = createAsyncThunk('InboxPage/loadData', loadDataPayloadCreator);

// Backward compatible wrapper for the thunk
export const loadData = (params, search) => (dispatch, getState, sdk) => {
  return dispatch(loadDataThunk({ params, search }));
};
