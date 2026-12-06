// HeroDrop: the cart of a visitor who is not signed in, kept in this browser only.
// (See src/util/heroDropGuestCart.js.)
//
// The cart buttons do not use this file directly: they go through src/ducks/cart.duck.js, which
// picks this list for a visitor who is not signed in and the account's list for everyone else.
import { createSlice } from '@reduxjs/toolkit';

import { cleanIdList } from '../util/heroDropFavorites';
import { MAX_CART_ITEMS } from '../util/heroDropCart';
import { canKeepGuestCart, readGuestCart, writeGuestCart } from '../util/heroDropGuestCart';

export const GUEST_CART_ADDED = 'added';
export const GUEST_CART_ALREADY_IN = 'already-in';
export const GUEST_CART_FULL = 'full';
export const GUEST_CART_NOT_ADDED = 'not-added';

const guestCartSlice = createSlice({
  name: 'guestCart',
  initialState: {
    // listing IDs, oldest first
    ids: [],
    // true once the list was read from the browser. It never is on the server.
    loaded: false,
  },
  reducers: {
    guestCartRead: (state, action) => {
      state.ids = action.payload;
      state.loaded = true;
    },
  },
});

export default guestCartSlice.reducer;

const { guestCartRead } = guestCartSlice.actions;

// ================ Selectors ================ //

const NO_IDS = [];

export const selectGuestCartIds = state => state.guestCart?.ids || NO_IDS;

export const selectGuestCartLoaded = state => !!state.guestCart?.loaded;

// ================ Thunks ================ //

/**
 * Read the list from the browser again, for example after another tab changed it.
 * Does nothing on the server.
 */
export const loadGuestCart = () => dispatch => {
  if (typeof window === 'undefined') {
    return;
  }
  dispatch(guestCartRead(readGuestCart()));
};

/**
 * Read the list from the browser, unless that was done already.
 */
export const ensureGuestCartLoaded = () => (dispatch, getState) => {
  if (!selectGuestCartLoaded(getState())) {
    dispatch(loadGuestCart());
  }
};

// The newest list: the one in the browser (another tab may have changed it), or the one in the
// store when the browser keeps nothing
const freshIds = getState =>
  canKeepGuestCart() ? readGuestCart() : selectGuestCartIds(getState());

const keep = ids => dispatch => {
  const clean = cleanIdList(ids, MAX_CART_ITEMS);
  // If the browser refuses to keep it, the cart still works until the page is closed
  writeGuestCart(clean);
  dispatch(guestCartRead(clean));
};

/**
 * Put a listing in the list.
 *
 * @param {string} listingId the listing's ID
 * @returns {string} GUEST_CART_ADDED, GUEST_CART_ALREADY_IN, GUEST_CART_FULL or
 * GUEST_CART_NOT_ADDED
 */
export const addToGuestCart = listingId => (dispatch, getState) => {
  const [id] = cleanIdList([listingId], MAX_CART_ITEMS);
  if (!id || typeof window === 'undefined') {
    return GUEST_CART_NOT_ADDED;
  }
  const ids = freshIds(getState);
  if (ids.includes(id)) {
    dispatch(guestCartRead(ids));
    return GUEST_CART_ALREADY_IN;
  }
  if (ids.length >= MAX_CART_ITEMS) {
    dispatch(guestCartRead(ids));
    return GUEST_CART_FULL;
  }
  dispatch(keep([...ids, id]));
  return GUEST_CART_ADDED;
};

/**
 * Take listings out of the list.
 *
 * @param {Array<string>} listingIds the listings' IDs
 */
export const removeFromGuestCart = listingIds => (dispatch, getState) => {
  if (typeof window === 'undefined') {
    return;
  }
  const gone = cleanIdList(listingIds, Infinity);
  dispatch(keep(freshIds(getState).filter(id => !gone.includes(id))));
};
