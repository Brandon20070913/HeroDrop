// HeroDrop favorites: saving and removing listings with the heart.
//
// The saved list lives on the signed-in user's own account (see src/util/heroDropFavorites.js).
// This file holds only what is on its way: clicks that are not saved yet, so the heart can fill
// or empty at once, and the last thing that went wrong.
import { createSlice, createSelector } from '@reduxjs/toolkit';

import { denormalisedResponseEntities } from '../util/data';
import * as log from '../util/log';
import {
  MAX_FAVORITES,
  applyFavoriteChanges,
  cleanIdList,
  favoriteIdsOf,
} from '../util/heroDropFavorites';

import { clearCurrentUser, setCurrentUser } from './user.duck';

export const FAVORITE_ERROR_SAVE = 'save';
export const FAVORITE_ERROR_LIMIT = 'limit';

const favoritesSlice = createSlice({
  name: 'favorites',
  initialState: {
    // heart clicks that are not saved yet, oldest first: { listingId, save }
    queue: [],
    saveInProgress: false,
    // the last thing that went wrong: { listingId, type }
    error: null,
  },
  reducers: {
    changeQueued: (state, action) => {
      state.queue.push(action.payload);
      state.error = null;
    },
    saveStarted: state => {
      state.saveInProgress = true;
    },
    // The first "count" clicks in the queue are saved now
    changesSaved: (state, action) => {
      state.queue = state.queue.slice(action.payload.count);
    },
    saveFinished: state => {
      state.saveInProgress = false;
    },
    // Nothing in the queue was saved: forget it, so the hearts go back to what is really saved
    saveFailed: (state, action) => {
      state.queue = [];
      state.saveInProgress = false;
      state.error = action.payload;
    },
    favoriteErrorShown: (state, action) => {
      state.error = action.payload;
    },
    clearFavoriteError: state => {
      state.error = null;
    },
  },
  extraReducers: builder => {
    // Signing out (or a session that ended) drops clicks that were still on their way
    builder.addCase(clearCurrentUser, state => {
      state.queue = [];
      state.error = null;
    });
  },
});

export default favoritesSlice.reducer;

export const { clearFavoriteError } = favoritesSlice.actions;
const {
  changeQueued,
  saveStarted,
  changesSaved,
  saveFinished,
  saveFailed,
  favoriteErrorShown,
} = favoritesSlice.actions;

// ================ Selectors ================ //

/**
 * The listing IDs the heart should show as saved right now: the list saved on the account, with
 * the clicks that are still on their way already counted.
 */
export const selectFavoriteIds = createSelector(
  [state => state.user.currentUser, state => state.favorites.queue],
  (currentUser, queue) => applyFavoriteChanges(favoriteIdsOf(currentUser), queue)
);

const selectFavoriteIdSet = createSelector(
  [selectFavoriteIds],
  ids => new Set(ids)
);

export const selectIsFavorite = (state, listingId) =>
  typeof listingId === 'string' && selectFavoriteIdSet(state).has(listingId.toLowerCase());

export const selectFavoriteError = state => state.favorites.error;

// ================ Thunks ================ //

// Saves the clicks in the queue, one round at a time. Each round reads the newest list from the
// account first, so a heart clicked on another device or in another tab is not lost, then
// writes the list back with the clicks applied. Only the "favorites" key is written.
const saveQueuedChanges = () => (dispatch, getState, sdk) => {
  if (getState().favorites.saveInProgress) {
    // The save that is running picks up the new click when its round ends
    return Promise.resolve();
  }
  dispatch(saveStarted());

  const saveRound = () => {
    const batch = getState().favorites.queue;
    if (batch.length === 0) {
      dispatch(saveFinished());
      return Promise.resolve();
    }
    let refused = [];
    return sdk.currentUser
      .show()
      .then(response => {
        const [freshUser] = denormalisedResponseEntities(response);
        const ids = applyFavoriteChanges(favoriteIdsOf(freshUser), batch);
        refused = batch.filter(c => c.save && !ids.includes(c.listingId));
        return sdk.currentUser.updateProfile({ privateData: { favorites: ids } }, { expand: true });
      })
      .then(response => {
        const [savedUser] = denormalisedResponseEntities(response);
        dispatch(setCurrentUser(savedUser));
        dispatch(changesSaved({ count: batch.length }));
        if (refused.length > 0) {
          // The list filled up somewhere else in the meantime
          const listingId = refused[refused.length - 1].listingId;
          dispatch(favoriteErrorShown({ listingId, type: FAVORITE_ERROR_LIMIT }));
        }
        return saveRound();
      })
      .catch(e => {
        log.error(e, 'herodrop-save-favorites-failed');
        const listingId = batch[batch.length - 1].listingId;
        dispatch(saveFailed({ listingId, type: FAVORITE_ERROR_SAVE }));
      });
  };

  return saveRound();
};

/**
 * Take several listings off the saved list in one go (the Favorites page uses this for saved
 * listings that are no longer on the site).
 *
 * @param {Array<string>} listingIds the listings' IDs
 */
export const removeFavorites = listingIds => (dispatch, getState) => {
  const saved = selectFavoriteIds(getState());
  const ids = cleanIdList(listingIds).filter(id => saved.includes(id));
  if (ids.length === 0) {
    return Promise.resolve();
  }
  ids.forEach(id => dispatch(changeQueued({ listingId: id, save: false })));
  return dispatch(saveQueuedChanges());
};

/**
 * Save a listing with the heart, or remove it if it is saved already. The heart changes at
 * once. If the save fails, it goes back and an error is kept for the heart to show.
 * For signed-in users only: the heart button sends everyone else to the sign-in page.
 *
 * @param {string} listingId the listing's ID
 */
export const toggleFavorite = listingId => (dispatch, getState) => {
  const [id] = cleanIdList([listingId]);
  if (!id) {
    return Promise.resolve();
  }
  const ids = selectFavoriteIds(getState());
  const isSaved = ids.includes(id);
  if (!isSaved && ids.length >= MAX_FAVORITES) {
    dispatch(favoriteErrorShown({ listingId: id, type: FAVORITE_ERROR_LIMIT }));
    return Promise.resolve();
  }
  dispatch(changeQueued({ listingId: id, save: !isSaved }));
  return dispatch(saveQueuedChanges());
};
