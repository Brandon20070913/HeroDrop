import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { storableError } from '../../util/errors';
import { parse, getValidInboxSort } from '../../util/urlHelpers';
import {
  getAllTransitionsForEveryProcess,
  getSupportedProcessesInfo,
} from '../../transactions/transaction';
import { UNPAID_OFFER_STEPS } from '../../util/capeswapOffersCore';
import {
  UNFINISHED_CHECKOUT_STEPS,
  UNFINISHED_MAX,
  isShownUnfinishedCheckout,
  isUnfinishedView,
  withoutNeverPaidSteps,
  withoutUnfinishedCheckoutSteps,
} from '../../util/capeswapUnfinishedCheckouts';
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
    // Pre-launch fix 1: how many unfinished checkouts (payments that expired in the last 24
    // hours) the buyer has. They are not rows of Purchases; a small link leads to them.
    unfinishedCount: 0,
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
        state.unfinishedCount = action.payload.unfinishedCount || 0;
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

// What every row of Purchases and Sales needs
const ROW_INCLUDES = [
  'listing',
  // HeroDrop: the first photo of the listing, for the small picture on each inbox row
  'listing.images',
  'provider',
  'provider.profileImage',
  'customer',
  'customer.profileImage',
  'booking',
];
const ROW_FIELDS = {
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
};

// CapeSwap pre-launch fix 1: the buyer's unfinished checkouts. A checkout that was started and
// never paid ends as "Payment expired". It is not a purchase, so Purchases leaves it out; it
// shows here for 24 hours after it expired (src/util/capeswapUnfinishedCheckouts.js).
// The newest are asked for and the 24 hours are checked here, on what Sharetribe answers.
const queryUnfinishedCheckouts = (sdk, processNames, rowParams = {}) =>
  sdk.transactions.query({
    only: 'order',
    processNames,
    lastTransitions: UNFINISHED_CHECKOUT_STEPS,
    ...rowParams,
    sort: 'lastTransitionedAt',
    page: 1,
    perPage: UNFINISHED_MAX,
  });

// "Unfinished checkouts" (Purchases with ?view=unfinished): the rows themselves
const loadUnfinishedCheckouts = (processNames, { dispatch, rejectWithValue, extra: sdk }) =>
  queryUnfinishedCheckouts(sdk, processNames, { include: ROW_INCLUDES, ...ROW_FIELDS })
    .then(response => {
      const now = Date.now();
      const shown = (response.data.data || []).filter(tx => isShownUnfinishedCheckout(tx, now));
      dispatch(addMarketplaceEntities(response));
      return {
        ...response,
        data: {
          ...response.data,
          data: shown,
          meta: { ...response.data.meta, page: 1, totalItems: shown.length, totalPages: 1 },
        },
        unfinishedCount: shown.length,
      };
    })
    .catch(e => rejectWithValue(storableError(e)));

// How many there are, for the small link under Purchases. Purchases never waits on a failure
// of this: without the number there is just no link.
const countUnfinishedCheckouts = (sdk, processNames) =>
  queryUnfinishedCheckouts(sdk, processNames, {
    'fields.transaction': ['lastTransition', 'lastTransitionedAt'],
  })
    .then(response => {
      const now = Date.now();
      return (response.data.data || []).filter(tx => isShownUnfinishedCheckout(tx, now)).length;
    })
    .catch(() => 0);

const loadDataPayloadCreator = ({ params, search }, thunkApi) => {
  const { dispatch, rejectWithValue, extra: sdk } = thunkApi;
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

  const searchParams = parse(search);
  const { page = 1, sort } = searchParams;
  const processNames = getSupportedProcessesInfo().map(p => p.name);
  const isOrders = tab === 'orders';
  if (isOrders && isUnfinishedView(searchParams)) {
    return loadUnfinishedCheckouts(processNames, thunkApi);
  }

  // CapeSwap offers (Build 6): an offer that was not paid is not an order or a sale yet. It is
  // on the Offers tab; these two tabs ask for everything else.
  // Pre-launch fix 1: an unfinished checkout is not a purchase.
  // Fix round 2, fix 1: and a checkout that was never paid (still waiting for its payment, or
  // ended without one) is not a sale. Sharetribe leaves them out of the answer, so every page
  // of Sales still has its full number of rows.
  const everyStep = [...new Set(getAllTransitionsForEveryProcess())];
  const withoutUnpaidOffers = steps => steps.filter(step => !UNPAID_OFFER_STEPS.includes(step));
  // (An unpaid offer is never a row of these two tabs, also while offers are off; it is left
  // out here so no page comes back short.)
  const askedSteps = withoutUnpaidOffers(everyStep);
  const lastTransitionsMaybe = {
    lastTransitions: isOrders
      ? withoutUnfinishedCheckoutSteps(askedSteps)
      : withoutNeverPaidSteps(askedSteps),
  };

  const apiQueryParams = {
    only: onlyFilter,
    processNames,
    ...lastTransitionsMaybe,
    include: ROW_INCLUDES,
    ...ROW_FIELDS,
    page,
    perPage: INBOX_PAGE_SIZE,
    ...getValidInboxSort(sort),
  };

  const rows = sdk.transactions.query(apiQueryParams);
  const unfinished = isOrders ? countUnfinishedCheckouts(sdk, processNames) : Promise.resolve(0);

  return Promise.all([rows, unfinished])
    .then(([response, unfinishedCount]) => {
      dispatch(addMarketplaceEntities(response));
      return { ...response, unfinishedCount };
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
