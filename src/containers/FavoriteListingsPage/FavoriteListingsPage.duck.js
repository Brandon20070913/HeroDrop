// HeroDrop: the Favorites page. Loads the listings the signed-in user saved with the heart.
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';

import { createImageVariantConfig } from '../../util/sdkLoader';
import { storableError } from '../../util/errors';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import { fetchCurrentUser } from '../../ducks/user.duck';
import { selectFavoriteIds } from '../../ducks/favorites.duck';

// ================ Async Thunks ================ //

const queryFavoriteListingsPayloadCreator = (
  { ids, config },
  { dispatch, rejectWithValue, extra: sdk }
) => {
  if (ids.length === 0) {
    return Promise.resolve({ askedIds: [], listingIds: [] });
  }

  const {
    aspectWidth = 1,
    aspectHeight = 1,
    variantPrefix = 'listing-card',
  } = config.layout.listingImage;
  const aspectRatio = aspectHeight / aspectWidth;

  // One call for the whole list. Sharetribe hands back listings that are published: a listing
  // that was closed or deleted is simply not in the answer. "currentStock" tells if one sold.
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
      // The page shows the listing saved last first
      const place = id => ids.indexOf(id.uuid);
      const listingIds = response.data.data
        .map(l => l.id)
        .filter(id => place(id) !== -1)
        .sort((a, b) => place(b) - place(a));
      return { askedIds: ids, listingIds };
    })
    .catch(e => rejectWithValue(storableError(e)));
};

export const queryFavoriteListingsThunk = createAsyncThunk(
  'FavoriteListingsPage/queryFavoriteListings',
  queryFavoriteListingsPayloadCreator
);

// ================ Slice ================ //

const favoriteListingsPageSlice = createSlice({
  name: 'FavoriteListingsPage',
  initialState: {
    queryInProgress: false,
    queryError: null,
    // true once the list was loaded at least one time
    queried: false,
    // the saved IDs that were asked for, as plain texts
    askedIds: [],
    // the listings that came back, in the order the page shows them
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
      .addCase(queryFavoriteListingsThunk.pending, state => {
        state.queryInProgress = true;
        state.queryError = null;
      })
      .addCase(queryFavoriteListingsThunk.fulfilled, (state, action) => {
        state.queryInProgress = false;
        state.queried = true;
        state.askedIds = action.payload.askedIds;
        state.listingIds = action.payload.listingIds;
      })
      .addCase(queryFavoriteListingsThunk.rejected, (state, action) => {
        state.queryInProgress = false;
        state.queryError = action.payload;
      });
  },
});

export default favoriteListingsPageSlice.reducer;

const { loadStarted, loadFailed } = favoriteListingsPageSlice.actions;

// ================ Load data ================ //

export const loadData = (params, search, config) => (dispatch, getState) => {
  // The saved list lives on the user's account, so the account is read first.
  // (The two extra checks that usually ride along are not needed for this page.)
  dispatch(loadStarted());
  return dispatch(fetchCurrentUser({ updateHasListings: false, updateNotifications: false }))
    .then(() => {
      const ids = selectFavoriteIds(getState());
      return dispatch(queryFavoriteListingsThunk({ ids, config }));
    })
    .catch(e => {
      // Reading the account failed
      dispatch(loadFailed(storableError(e)));
    });
};
