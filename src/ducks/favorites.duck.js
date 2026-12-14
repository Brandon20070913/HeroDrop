// HeroDrop favorites: saving and removing listings with the heart.
//
// The saved list lives on the signed-in user's own account (see src/util/heroDropFavorites.js).
// How a list is saved is shared with the shopping cart: see src/ducks/heroDropSavedList.js.
// Only the "favorites" key of the user's private data is ever written from here.
import { MAX_FAVORITES } from '../util/heroDropFavorites';

import {
  SAVED_LIST_ERROR_LIMIT,
  SAVED_LIST_ERROR_SAVE,
  createSavedList,
} from './heroDropSavedList';

const favorites = createSavedList({
  name: 'favorites',
  privateDataKey: 'favorites',
  max: MAX_FAVORITES,
  logLabel: 'herodrop-save-favorites-failed',
});

export default favorites.reducer;

export const FAVORITE_ERROR_SAVE = SAVED_LIST_ERROR_SAVE;
export const FAVORITE_ERROR_LIMIT = SAVED_LIST_ERROR_LIMIT;

export const clearFavoriteError = favorites.clearError;

// ================ Selectors ================ //

/**
 * The listing IDs the heart should show as saved right now: the list saved on the account, with
 * the clicks that are still on their way already counted.
 */
export const selectFavoriteIds = favorites.selectIds;

export const selectIsFavorite = favorites.selectHas;

export const selectFavoriteError = favorites.selectError;

// ================ Thunks ================ //

/**
 * Take several listings off the saved list in one go (the Favorites page uses this for saved
 * listings that are no longer on the site).
 *
 * @param {Array<string>} listingIds the listings' IDs
 */
export const removeFavorites = favorites.removeMany;

/**
 * Save a listing with the heart. One that is saved already stays saved (used for a heart tapped
 * before signing in, user friction #21).
 *
 * @param {string} listingId the listing's ID
 */
export const addFavorite = favorites.add;

/**
 * Save a listing with the heart, or remove it if it is saved already. The heart changes at
 * once. If the save fails, it goes back and an error is kept for the heart to show.
 * For signed-in users only: the heart button sends everyone else to the sign-in page.
 *
 * @param {string} listingId the listing's ID
 */
export const toggleFavorite = favorites.toggle;
