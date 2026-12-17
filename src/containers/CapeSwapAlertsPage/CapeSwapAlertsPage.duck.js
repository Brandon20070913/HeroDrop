// CapeSwap alerts (Build 7, switch ALERTS): the Alerts page. Loads the listings that were found
// for the signed-in member, for their cards.
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';

import { createImageVariantConfig } from '../../util/sdkLoader';
import { storableError } from '../../util/errors';
import { alertsOfUser } from '../../util/capeswapAlerts';
import { isBuyingOnInState } from '../../util/capeswapBuying';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import { fetchCurrentUser } from '../../ducks/user.duck';

/**
 * The listings a member's finds name, the newest find first, each listing once.
 *
 * @param {Object?} currentUser
 * @returns {Array<string>}
 */
export const findListingIds = currentUser =>
  alertsOfUser(currentUser)
    .matches.map(match => match.l)
    .reverse()
    .filter((id, i, all) => all.indexOf(id) === i);

// ================ Async Thunks ================ //

const queryFindsPayloadCreator = ({ ids, config }, { dispatch, rejectWithValue, extra: sdk }) => {
  if (ids.length === 0) {
    return Promise.resolve({ askedIds: [], listingIds: [] });
  }
  const {
    aspectWidth = 1,
    aspectHeight = 1,
    variantPrefix = 'listing-card',
  } = config.layout.listingImage;
  const aspectRatio = aspectHeight / aspectWidth;

  // One call for all of them. Sharetribe hands back the listings that are published: one that
  // was closed or deleted since it was found is simply not in the answer.
  return sdk.listings
    .query({
      ids,
      include: ['author', 'images', 'currentStock'],
      'fields.image': [`variants.${variantPrefix}`, `variants.${variantPrefix}-2x`],
      ...createImageVariantConfig(`${variantPrefix}`, 400, aspectRatio),
      ...createImageVariantConfig(`${variantPrefix}-2x`, 800, aspectRatio),
      'limit.images': 1,
      perPage: 100,
    })
    .then(response => {
      dispatch(addMarketplaceEntities(response));
      return { askedIds: ids, listingIds: response.data.data.map(l => l.id) };
    })
    .catch(e => rejectWithValue(storableError(e)));
};

export const queryFindsThunk = createAsyncThunk(
  'CapeSwapAlertsPage/queryFinds',
  queryFindsPayloadCreator
);

// ================ Slice ================ //

const alertsPageSlice = createSlice({
  name: 'CapeSwapAlertsPage',
  initialState: {
    queryInProgress: false,
    queryError: null,
    // true once the finds were loaded at least one time
    queried: false,
    // the listings that were asked for, as plain texts
    askedIds: [],
    // the listings that came back
    listingIds: [],
  },
  reducers: {
    loadStarted: state => {
      state.queryInProgress = true;
      state.queryError = null;
    },
    loadFailed: (state, action) => {
      state.queryInProgress = false;
      state.queryError = action.payload;
    },
  },
  extraReducers: builder => {
    builder
      .addCase(queryFindsThunk.pending, state => {
        state.queryInProgress = true;
        state.queryError = null;
      })
      .addCase(queryFindsThunk.fulfilled, (state, action) => {
        state.queryInProgress = false;
        state.queried = true;
        state.askedIds = action.payload.askedIds;
        state.listingIds = action.payload.listingIds;
      })
      .addCase(queryFindsThunk.rejected, (state, action) => {
        state.queryInProgress = false;
        state.queryError = action.payload;
      });
  },
});

export default alertsPageSlice.reducer;

const { loadStarted, loadFailed } = alertsPageSlice.actions;

// ================ Load data ================ //

export const loadData = (params, search, config) => (dispatch, getState) => {
  if (!isBuyingOnInState(getState(), 'alerts')) {
    return Promise.resolve();
  }
  // The finds are kept in the member's account, so the account is read first, fresh
  dispatch(loadStarted());
  return dispatch(
    fetchCurrentUser({ enforce: true, updateHasListings: false, updateNotifications: false })
  )
    .then(() => {
      const ids = findListingIds(getState().user.currentUser);
      return dispatch(queryFindsThunk({ ids, config }));
    })
    .catch(e => {
      dispatch(loadFailed(storableError(e)));
    });
};
