// HeroDrop: the shared way a short list of listing IDs is saved on the signed-in user's own
// account. Two lists use it: the favorites (the heart) and the shopping cart.
//
// Each list has its own name in the user's private data. A list only ever writes its own name,
// so saving the cart can never change the favorites, and the other way round.
//
// The list itself lives on the account. The store only holds what is on its way: clicks that are
// not saved yet, so the page can change at once, and the last thing that went wrong.
import { createSlice, createSelector } from '@reduxjs/toolkit';

import { denormalisedResponseEntities } from '../util/data';
import * as log from '../util/log';
import { applyFavoriteChanges, cleanIdList } from '../util/heroDropFavorites';
import { announceInterestChange } from '../util/capeswapInterest';

import { clearCurrentUser, setCurrentUser } from './user.duck';

export const SAVED_LIST_ERROR_SAVE = 'save';
export const SAVED_LIST_ERROR_LIMIT = 'limit';

/**
 * Make the store part, the readers and the actions for one saved list.
 *
 * @param {Object} options
 * @param {string} options.name the list's name in the store, e.g. "favorites"
 * @param {string} options.privateDataKey the list's name in the user's private data
 * @param {number} options.max the most listings the list may hold
 * @param {string} options.logLabel the label a failed save gets in the error log
 */
export const createSavedList = ({ name, privateDataKey, max, logLabel }) => {
  const idsOf = currentUser =>
    cleanIdList(currentUser?.attributes?.profile?.privateData?.[privateDataKey], max);
  const applyChanges = (ids, changes) => applyFavoriteChanges(ids, changes, max);

  const slice = createSlice({
    name,
    initialState: {
      // clicks that are not saved yet, oldest first: { listingId, save }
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
      // Nothing in the queue was saved: forget it, so the page goes back to what is really saved
      saveFailed: (state, action) => {
        state.queue = [];
        state.saveInProgress = false;
        state.error = action.payload;
      },
      errorShown: (state, action) => {
        state.error = action.payload;
      },
      errorCleared: state => {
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

  const {
    changeQueued,
    saveStarted,
    changesSaved,
    saveFinished,
    saveFailed,
    errorShown,
    errorCleared,
  } = slice.actions;

  // ================ Selectors ================ //

  // The listing IDs the page should show as saved right now: the list saved on the account, with
  // the clicks that are still on their way already counted.
  const selectIds = createSelector(
    [state => state.user.currentUser, state => state[name].queue],
    (currentUser, queue) => applyChanges(idsOf(currentUser), queue)
  );

  const selectIdSet = createSelector(
    [selectIds],
    ids => new Set(ids)
  );

  const selectHas = (state, listingId) =>
    typeof listingId === 'string' && selectIdSet(state).has(listingId.toLowerCase());

  const selectError = state => state[name].error;

  // ================ Thunks ================ //

  // The signed-in user as the store holds it, with this list (and nothing else) replaced
  const withSavedIds = (user, ids) => ({
    ...user,
    attributes: {
      ...user.attributes,
      profile: {
        ...user.attributes?.profile,
        privateData: { ...user.attributes?.profile?.privateData, [privateDataKey]: ids },
      },
    },
  });

  // Saves the clicks in the queue, one round at a time. Each round reads the newest list from
  // the account first, so a click on another device or in another tab is not lost, then writes
  // the list back with the clicks applied. Only this list's own key is written.
  const saveQueuedChanges = () => (dispatch, getState, sdk) => {
    if (getState()[name].saveInProgress) {
      // The save that is running picks up the new click when its round ends
      return Promise.resolve();
    }
    dispatch(saveStarted());
    let somethingSaved = false;

    const saveRound = () => {
      const batch = getState()[name].queue;
      if (batch.length === 0) {
        dispatch(saveFinished());
        if (somethingSaved) {
          // CapeSwap: the item page's "3 hearts" and "in their cart" totals follow
          announceInterestChange();
        }
        return Promise.resolve();
      }
      let sent = [];
      let refused = [];
      return sdk.currentUser
        .show()
        .then(response => {
          const [freshUser] = denormalisedResponseEntities(response);
          sent = applyChanges(idsOf(freshUser), batch);
          refused = batch.filter(c => c.save && !sent.includes(c.listingId));
          return sdk.currentUser.updateProfile(
            { privateData: { [privateDataKey]: sent } },
            { expand: true }
          );
        })
        .then(response => {
          const [savedUser] = denormalisedResponseEntities(response);
          const storeUser = getState().user.currentUser;
          if (storeUser?.id) {
            // Only this list is put in the store. If the other list is being saved at the same
            // moment, its answer and this one can arrive in any order without undoing each other.
            const savedIds = savedUser?.id ? idsOf(savedUser) : sent;
            dispatch(setCurrentUser(withSavedIds(storeUser, savedIds)));
          }
          dispatch(changesSaved({ count: batch.length }));
          somethingSaved = true;
          if (refused.length > 0) {
            // The list filled up somewhere else in the meantime
            const listingId = refused[refused.length - 1].listingId;
            dispatch(errorShown({ listingId, type: SAVED_LIST_ERROR_LIMIT }));
          }
          return saveRound();
        })
        .catch(e => {
          log.error(e, logLabel);
          const listingId = batch[batch.length - 1].listingId;
          dispatch(saveFailed({ listingId, type: SAVED_LIST_ERROR_SAVE }));
        });
    };

    return saveRound();
  };

  /**
   * Take several listings off the list in one go.
   *
   * @param {Array<string>} listingIds the listings' IDs
   */
  const removeMany = listingIds => (dispatch, getState) => {
    const saved = selectIds(getState());
    const ids = cleanIdList(listingIds, Infinity).filter(id => saved.includes(id));
    if (ids.length === 0) {
      return Promise.resolve();
    }
    ids.forEach(id => dispatch(changeQueued({ listingId: id, save: false })));
    return dispatch(saveQueuedChanges());
  };

  /**
   * Put a listing on the list. The page changes at once. If the save fails, it goes back and an
   * error is kept for the page to show. A listing that is on the list already stays as it is.
   *
   * @param {string} listingId the listing's ID
   */
  const add = listingId => (dispatch, getState) => {
    const [id] = cleanIdList([listingId]);
    if (!id) {
      return Promise.resolve();
    }
    const ids = selectIds(getState());
    if (ids.includes(id)) {
      return Promise.resolve();
    }
    if (ids.length >= max) {
      dispatch(errorShown({ listingId: id, type: SAVED_LIST_ERROR_LIMIT }));
      return Promise.resolve();
    }
    dispatch(changeQueued({ listingId: id, save: true }));
    return dispatch(saveQueuedChanges());
  };

  /**
   * Put a listing on the list, or take it off if it is on it already.
   *
   * @param {string} listingId the listing's ID
   */
  const toggle = listingId => (dispatch, getState) => {
    const [id] = cleanIdList([listingId]);
    if (!id) {
      return Promise.resolve();
    }
    return selectIds(getState()).includes(id) ? dispatch(removeMany([id])) : dispatch(add(id));
  };

  return {
    reducer: slice.reducer,
    idsOf,
    selectIds,
    selectHas,
    selectError,
    add,
    toggle,
    removeMany,
    showError: errorShown,
    clearError: errorCleared,
  };
};
