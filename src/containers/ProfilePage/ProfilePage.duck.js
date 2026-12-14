import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import { fetchCurrentUser } from '../../ducks/user.duck';
import { types as sdkTypes, createImageVariantConfig } from '../../util/sdkLoader';
import { PROFILE_PAGE_PENDING_APPROVAL_VARIANT } from '../../util/urlHelpers';
import { denormalisedResponseEntities } from '../../util/data';
import { storableError } from '../../util/errors';
import { hasPermissionToViewData, isUserAuthorized } from '../../util/userHelpers';
import {
  COLLECTION_LISTING_TYPE,
  isActiveItem,
  validListingTypeParams,
} from '../../util/capeswapCollection';

const { UUID } = sdkTypes;

// ================ Async Thunks ================ //

///////////////
// Show User //
///////////////
const showUserPayloadCreator = ({ userId, config }, { dispatch, rejectWithValue, extra: sdk }) => {
  return sdk.users
    .show({
      id: userId,
      include: ['profileImage'],
      'fields.image': ['variants.square-small', 'variants.square-small2x'],
    })
    .then(response => {
      const userFields = config?.user?.userFields;
      const sanitizeConfig = { userFields };
      dispatch(addMarketplaceEntities(response, sanitizeConfig));
      return response;
    })
    .catch(e => {
      return rejectWithValue(storableError(e));
    });
};

export const showUserThunk = createAsyncThunk('ProfilePage/showUser', showUserPayloadCreator);

// Backward compatible wrapper for the thunk
export const showUser = (userId, config) => dispatch => {
  return dispatch(showUserThunk({ userId, config }));
};

/////////////////////////
// Query User Listings //
/////////////////////////
const queryUserListingsPayloadCreator = (
  { userId, config, ownProfileOnly = false },
  { dispatch, rejectWithValue, extra: sdk }
) => {
  const {
    aspectWidth = 1,
    aspectHeight = 1,
    variantPrefix = 'listing-card',
  } = config.layout.listingImage;
  const aspectRatio = aspectHeight / aspectWidth;

  const queryParams = {
    // currentStock: user friction #22, a sold item is not "for sale"
    include: ['author', 'images', 'currentStock'],
    'fields.image': [`variants.${variantPrefix}`, `variants.${variantPrefix}-2x`],
    ...createImageVariantConfig(`${variantPrefix}`, 400, aspectRatio),
    ...createImageVariantConfig(`${variantPrefix}-2x`, 800, aspectRatio),
  };

  // CapeSwap: only the listing types in Console are "for sale". Collection items are a listing
  // type of their own and are loaded by queryCollection.
  const forSaleTypes = validListingTypeParams(config.listing?.listingTypes);

  const listingsPromise = ownProfileOnly
    ? sdk.ownListings.query({
        states: ['published'],
        ...forSaleTypes,
        ...queryParams,
      })
    : sdk.listings.query({
        author_id: userId,
        ...forSaleTypes,
        // User friction #22: sold items are left out, as in search (and the count follows)
        minStock: 1,
        stockMode: 'match-undefined',
        ...queryParams,
      });

  return listingsPromise
    .then(response => {
      // Pick only the id and type properties from the response listings
      const listings = response.data.data;
      // User friction #22: the owner's own copy can't be asked for stock only, so a sold item
      // (none left) is left out here, and taken off the count
      const stockById = new Map(
        (response.data.included || [])
          .filter(i => i.type === 'stock')
          .map(i => [i.id?.uuid, i.attributes?.quantity])
      );
      const isSold = l => stockById.get(l.relationships?.currentStock?.data?.id?.uuid) === 0;
      const soldCount = listings.filter(isSold).length;
      const listingRefs = listings
        .filter(l => !l.attributes.deleted && l.attributes.state === 'published')
        .filter(l => l.attributes.publicData?.listingType !== COLLECTION_LISTING_TYPE)
        .filter(l => !isSold(l))
        .map(({ id, type }) => ({ id, type }));
      dispatch(addMarketplaceEntities(response));
      const totalItems = response.data.meta?.totalItems;
      return {
        listingRefs,
        forSaleCount: Number.isInteger(totalItems)
          ? Math.max(totalItems - soldCount, listingRefs.length)
          : listingRefs.length,
      };
    })
    .catch(e => {
      return rejectWithValue(storableError(e));
    });
};

export const queryUserListingsThunk = createAsyncThunk(
  'ProfilePage/queryUserListings',
  queryUserListingsPayloadCreator
);

// Backward compatible wrapper for the thunk
export const queryUserListings = (userId, config, ownProfileOnly = false) => dispatch => {
  return dispatch(queryUserListingsThunk({ userId, config, ownProfileOnly }));
};

//////////////////////////
// Query User's Reviews //
//////////////////////////
const queryUserReviewsPayloadCreator = ({ userId }, { rejectWithValue, extra: sdk }) => {
  return sdk.reviews
    .query({
      subject_id: userId,
      state: 'public',
      // CapeSwap: the item the reviewer bought is named with each review
      include: ['author', 'author.profileImage', 'listing'],
      'fields.image': ['variants.square-small', 'variants.square-small2x'],
      perPage: 100,
    })
    .then(response => {
      const reviews = denormalisedResponseEntities(response);
      return reviews;
    })
    .catch(e => {
      return rejectWithValue(storableError(e));
    });
};

export const queryUserReviewsThunk = createAsyncThunk(
  'ProfilePage/queryUserReviews',
  queryUserReviewsPayloadCreator
);

// Backward compatible wrapper for the thunk
export const queryUserReviews = userId => dispatch => {
  return dispatch(queryUserReviewsThunk({ userId }));
};

////////////////////////////////
// CapeSwap: collection items //
////////////////////////////////

// The photo sizes of a collection item card: the same as the listing cards
export const collectionImageParams = config => {
  const {
    aspectWidth = 1,
    aspectHeight = 1,
    variantPrefix = 'listing-card',
  } = config.layout.listingImage;
  const aspectRatio = aspectHeight / aspectWidth;
  return {
    'fields.image': [`variants.${variantPrefix}`, `variants.${variantPrefix}-2x`],
    ...createImageVariantConfig(`${variantPrefix}`, 400, aspectRatio),
    ...createImageVariantConfig(`${variantPrefix}-2x`, 800, aspectRatio),
  };
};

// At most this many collection items are shown (Sharetribe sends at most 100 at a time)
export const COLLECTION_PAGE_SIZE = 100;

// Everyone: the collection as anyone can read it (no values, unless the owner shows them)
const queryCollectionPayloadCreator = (
  { userId, config },
  { dispatch, rejectWithValue, extra: sdk }
) =>
  sdk.listings
    .query({
      author_id: userId,
      pub_listingType: COLLECTION_LISTING_TYPE,
      include: ['images'],
      perPage: COLLECTION_PAGE_SIZE,
      ...collectionImageParams(config),
    })
    .then(response => {
      dispatch(addMarketplaceEntities(response));
      const inCollection = response.data.data.filter(isActiveItem);
      const refs = inCollection.map(({ id, type }) => ({ id, type }));
      const totalItems = response.data.meta?.totalItems;
      const leftOut = response.data.data.length - inCollection.length;
      return {
        refs,
        count: Number.isInteger(totalItems) ? Math.max(0, totalItems - leftOut) : refs.length,
      };
    })
    .catch(e => rejectWithValue(storableError(e)));

export const queryCollectionThunk = createAsyncThunk(
  'ProfilePage/queryCollection',
  queryCollectionPayloadCreator
);

export const queryCollection = (userId, config) => dispatch =>
  dispatch(queryCollectionThunk({ userId, config }));

// The owner only: their own items with what they paid and what they are worth (private data).
// Removed and sold items (closed) come too: the chip keeps their past price changes. The page
// shows only the items in the collection now.
const queryOwnCollectionPayloadCreator = ({ config }, { dispatch, rejectWithValue, extra: sdk }) =>
  sdk.ownListings
    .query({
      states: ['published', 'closed'],
      pub_listingType: COLLECTION_LISTING_TYPE,
      include: ['images'],
      perPage: COLLECTION_PAGE_SIZE,
      ...collectionImageParams(config),
    })
    .then(response => {
      dispatch(addMarketplaceEntities(response));
      return response.data.data
        .filter(l => l.attributes.publicData?.listingType === COLLECTION_LISTING_TYPE)
        .map(({ id, type }) => ({ id, type }));
    })
    .catch(e => rejectWithValue(storableError(e)));

export const queryOwnCollectionThunk = createAsyncThunk(
  'ProfilePage/queryOwnCollection',
  queryOwnCollectionPayloadCreator
);

export const queryOwnCollection = config => dispatch =>
  dispatch(queryOwnCollectionThunk({ config }));

// ================ Slice ================ //

const initialState = {
  userId: null,
  userListingRefs: [],
  userShowError: null,
  queryListingsError: null,
  reviews: [],
  queryReviewsError: null,
  // CapeSwap
  forSaleCount: 0,
  collectionRefs: [],
  collectionCount: 0,
  collectionLoaded: false,
  queryCollectionError: null,
  ownCollectionRefs: [],
  ownCollectionLoaded: false,
};

const profilePageSlice = createSlice({
  name: 'ProfilePage',
  initialState,
  reducers: {
    setInitialState: () => initialState,
    setUserId: (state, action) => {
      state.userId = action.payload;
    },
    // CapeSwap: the owner added, changed or removed a collection item
    ownCollectionItemAdded: (state, action) => {
      const ref = action.payload;
      state.ownCollectionRefs = [
        ref,
        ...state.ownCollectionRefs.filter(r => r.id.uuid !== ref.id.uuid),
      ];
      state.collectionRefs = [
        { id: ref.id, type: 'listing' },
        ...state.collectionRefs.filter(r => r.id.uuid !== ref.id.uuid),
      ];
      state.collectionCount = state.collectionRefs.length;
    },
    // The owner's own list keeps the removed (closed) item: the chip keeps its past price
    // changes. The page shows only items in the collection now.
    ownCollectionItemRemoved: (state, action) => {
      const uuid = action.payload;
      state.collectionRefs = state.collectionRefs.filter(r => r.id.uuid !== uuid);
      state.collectionCount = state.collectionRefs.length;
    },
  },
  extraReducers: builder => {
    builder
      // showUser cases
      .addCase(showUserThunk.pending, (state, action) => {
        state.userShowError = null;
        state.userId = action.meta.arg.userId;
      })
      .addCase(showUserThunk.fulfilled, state => {
        // No state changes needed on success
      })
      .addCase(showUserThunk.rejected, (state, action) => {
        state.userShowError = storableError(action.payload);
      })
      // queryUserListings cases
      .addCase(queryUserListingsThunk.pending, (state, action) => {
        const userId = action.meta.arg.userId;
        // Empty listings only when user id changes
        state.userListingRefs = userId === state.userId ? state.userListingRefs : [];
        state.queryListingsError = null;
      })
      .addCase(queryUserListingsThunk.fulfilled, (state, action) => {
        state.userListingRefs = action.payload.listingRefs;
        state.forSaleCount = action.payload.forSaleCount;
      })
      .addCase(queryUserListingsThunk.rejected, (state, action) => {
        state.userListingRefs = [];
        state.queryListingsError = storableError(action.payload);
      })
      // queryUserReviews cases
      .addCase(queryUserReviewsThunk.pending, state => {
        state.queryReviewsError = null;
      })
      .addCase(queryUserReviewsThunk.fulfilled, (state, action) => {
        state.reviews = action.payload;
      })
      .addCase(queryUserReviewsThunk.rejected, (state, action) => {
        state.reviews = [];
        state.queryReviewsError = action.payload;
      })
      // CapeSwap: the collection
      .addCase(queryCollectionThunk.pending, state => {
        state.queryCollectionError = null;
      })
      .addCase(queryCollectionThunk.fulfilled, (state, action) => {
        state.collectionRefs = action.payload.refs;
        state.collectionCount = action.payload.count;
        state.collectionLoaded = true;
      })
      .addCase(queryCollectionThunk.rejected, (state, action) => {
        state.collectionRefs = [];
        state.collectionCount = 0;
        state.collectionLoaded = true;
        state.queryCollectionError = action.payload;
      })
      .addCase(queryOwnCollectionThunk.fulfilled, (state, action) => {
        state.ownCollectionRefs = action.payload;
        state.ownCollectionLoaded = true;
      })
      .addCase(queryOwnCollectionThunk.rejected, state => {
        state.ownCollectionLoaded = true;
      });
  },
});

export const {
  setInitialState,
  setUserId,
  ownCollectionItemAdded,
  ownCollectionItemRemoved,
} = profilePageSlice.actions;
export default profilePageSlice.reducer;

// ================ Load data ================ //

const isCurrentUser = (userId, cu) => userId?.uuid === cu?.id?.uuid;

export const loadData = (params, search, config) => (dispatch, getState, sdk) => {
  const userId = new UUID(params.id);
  const isPreviewForCurrentUser = params.variant === PROFILE_PAGE_PENDING_APPROVAL_VARIANT;
  const currentUser = getState()?.user?.currentUser;
  const fetchCurrentUserOptions = {
    updateHasListings: false,
    updateNotifications: false,
  };

  // Clear state so that previously loaded data is not visible
  // in case this page load fails.
  dispatch(setInitialState());

  if (isPreviewForCurrentUser) {
    return dispatch(fetchCurrentUser(fetchCurrentUserOptions)).then(() => {
      if (isCurrentUser(userId, currentUser) && isUserAuthorized(currentUser)) {
        // Scenario: 'active' user somehow tries to open a link for "variant" profile
        return Promise.all([
          dispatch(showUser(userId, config)),
          dispatch(queryUserListings(userId, config)),
          dispatch(queryUserReviews(userId)),
          dispatch(queryCollection(userId, config)),
        ]);
      } else if (isCurrentUser(userId, currentUser)) {
        // Handle a scenario, where user (in pending-approval state)
        // tries to see their own profile page.
        // => just set userId to state
        return dispatch(setUserId(userId));
      } else {
        return Promise.resolve({});
      }
    });
  }

  // Fetch data for plain profile page.
  // Note 1: returns 404s if user is not 'active'.
  // Note 2: In private marketplace mode, this page won't fetch data if the user is unauthorized
  const isAuthorized = currentUser && isUserAuthorized(currentUser);
  const isPrivateMarketplace = config.accessControl.marketplace.private === true;
  const hasNoViewingRights = currentUser && !hasPermissionToViewData(currentUser);
  const canFetchData = !isPrivateMarketplace || (isPrivateMarketplace && isAuthorized);
  // On a private marketplace, show active (approved) current user's own page
  // even if they don't have viewing rights
  const canFetchOwnProfileOnly =
    isPrivateMarketplace &&
    isAuthorized &&
    hasNoViewingRights &&
    isCurrentUser(userId, currentUser);

  if (!canFetchData) {
    return Promise.resolve();
  } else if (canFetchOwnProfileOnly) {
    return Promise.all([
      dispatch(fetchCurrentUser(fetchCurrentUserOptions)),
      dispatch(queryUserListings(userId, config, canFetchOwnProfileOnly)),
      dispatch(setUserId(userId)),
    ]);
  }

  return Promise.all([
    dispatch(fetchCurrentUser(fetchCurrentUserOptions)),
    dispatch(showUser(userId, config)),
    dispatch(queryUserListings(userId, config)),
    dispatch(queryUserReviews(userId)),
    dispatch(queryCollection(userId, config)),
  ]);
};
