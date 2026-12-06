// HeroDrop: the cart page. Loads the listings in the cart: the signed-in user's, or the one kept
// in this browser for a visitor who is not signed in.
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';

import { createImageVariantConfig, types as sdkTypes } from '../../util/sdkLoader';
import { storableError } from '../../util/errors';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import { fetchCurrentUser } from '../../ducks/user.duck';
import { selectCartIds } from '../../ducks/cart.duck';
import { ensureGuestCartLoaded } from '../../ducks/guestCart.duck';

const { UUID } = sdkTypes;

// ================ Async Thunks ================ //

const loadCartListingsPayloadCreator = (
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
  const sanitizeConfig = { listingFields: config?.listing?.listingFields };

  // What the item page loads with a listing too (seller, photo, stock), because "Buy now" hands
  // the listing on to checkout just like the item page does.
  const listingParams = {
    include: ['author', 'author.profileImage', 'images', 'currentStock'],
    'fields.image': [
      `variants.${variantPrefix}`,
      `variants.${variantPrefix}-2x`,
      'variants.square-small',
      'variants.square-small2x',
    ],
    ...createImageVariantConfig(`${variantPrefix}`, 400, aspectRatio),
    ...createImageVariantConfig(`${variantPrefix}-2x`, 800, aspectRatio),
  };

  // One call for the whole cart. Sharetribe hands back the listings that are published.
  // "currentStock" tells if one has sold.
  return sdk.listings
    .query({ ids, ...listingParams, 'limit.images': 1, perPage: 100 })
    .then(response => {
      dispatch(addMarketplaceEntities(response, sanitizeConfig));
      const found = response.data.data.map(l => l.id.uuid).filter(id => ids.includes(id));

      // A listing its seller closed is not in that answer, but it can still be read one at a
      // time. The cart shows it as "Sold". A deleted listing cannot be read at all.
      const missing = ids.filter(id => !found.includes(id));
      const readOne = id =>
        sdk.listings
          .show({ id: new UUID(id), ...listingParams })
          .then(r => {
            if (r.data.data?.attributes?.deleted) {
              return null;
            }
            dispatch(addMarketplaceEntities(r, sanitizeConfig));
            return id;
          })
          .catch(() => null);

      return Promise.all(missing.map(readOne)).then(extra => ({
        askedIds: ids,
        listingIds: [...found, ...extra.filter(id => !!id)],
      }));
    })
    .catch(e => rejectWithValue(storableError(e)));
};

export const loadCartListingsThunk = createAsyncThunk(
  'CartPage/loadCartListings',
  loadCartListingsPayloadCreator
);

// ================ Slice ================ //

const cartPageSlice = createSlice({
  name: 'CartPage',
  initialState: {
    loadInProgress: false,
    loadError: null,
    // true once the cart was loaded at least one time
    loaded: false,
    // the cart's IDs that were asked for, as plain texts
    askedIds: [],
    // the IDs of the listings that could be read, as plain texts, in no special order
    listingIds: [],
  },
  reducers: {
    loadStarted: state => {
      state.loadInProgress = true;
      state.loadError = null;
    },
    loadFailed: (state, action) => {
      state.loadInProgress = false;
      state.loadError = action.payload;
    },
  },
  extraReducers: builder => {
    builder
      .addCase(loadCartListingsThunk.pending, state => {
        state.loadInProgress = true;
        state.loadError = null;
      })
      .addCase(loadCartListingsThunk.fulfilled, (state, action) => {
        state.loadInProgress = false;
        state.loaded = true;
        state.askedIds = action.payload.askedIds;
        state.listingIds = action.payload.listingIds;
      })
      .addCase(loadCartListingsThunk.rejected, (state, action) => {
        state.loadInProgress = false;
        state.loadError = action.payload;
      });
  },
});

export default cartPageSlice.reducer;

const { loadStarted, loadFailed } = cartPageSlice.actions;

// ================ Load data ================ //

export const loadData = (params, search, config) => (dispatch, getState) => {
  // The cart lives on the user's account, so the account is read first.
  // (The two extra checks that usually ride along are not needed for this page.)
  // Nobody signed in: the cart is the one in this browser. On the server it is not known, so the
  // page loads its items in the browser.
  dispatch(loadStarted());
  return dispatch(fetchCurrentUser({ updateHasListings: false, updateNotifications: false }))
    .then(() => {
      dispatch(ensureGuestCartLoaded());
      const ids = selectCartIds(getState());
      return dispatch(loadCartListingsThunk({ ids, config }));
    })
    .catch(e => {
      // Reading the account failed
      dispatch(loadFailed(storableError(e)));
    });
};
