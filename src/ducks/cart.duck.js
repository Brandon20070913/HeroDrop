// HeroDrop shopping cart: adding and removing items.
//
// The cart lives on the signed-in user's own account (see src/util/heroDropCart.js).
// How a list is saved is shared with the favorites: see src/ducks/heroDropSavedList.js.
// Only the "cart" key of the user's private data is ever written from here.
//
// A visitor who is not signed in has a cart too. It is kept in this browser only (see
// src/ducks/guestCart.duck.js). When they log in or create an account, mergeGuestCart below
// moves its items into the cart on their account.
//
// The cart is only a list. Nothing here pays for anything: every item is still bought one at a
// time through the normal checkout.
import { MAX_CART_ITEMS, canBeAddedToCart, justBoughtListingId } from '../util/heroDropCart';
import { bundleItemIdOf } from '../util/capeswapDeals';

import {
  SAVED_LIST_ERROR_LIMIT,
  SAVED_LIST_ERROR_SAVE,
  createSavedList,
} from './heroDropSavedList';
import {
  GUEST_CART_FULL,
  addToGuestCart,
  ensureGuestCartLoaded,
  removeFromGuestCart,
  selectGuestCartIds,
} from './guestCart.duck';

const cart = createSavedList({
  name: 'cart',
  privateDataKey: 'cart',
  max: MAX_CART_ITEMS,
  logLabel: 'herodrop-save-cart-failed',
});

export default cart.reducer;

export const CART_ERROR_SAVE = SAVED_LIST_ERROR_SAVE;
export const CART_ERROR_LIMIT = SAVED_LIST_ERROR_LIMIT;

export const clearCartError = cart.clearError;

// ================ Selectors ================ //

// Nobody is signed in: the cart is the one kept in this browser. (Signed in, but the user data
// still on its way, counts as signed in, as it always did.)
const isGuest = state => !state.auth?.isAuthenticated && !state.user?.currentUser?.id;

/**
 * The listing IDs in the cart right now, oldest first. For a signed-in user: the list saved on
 * the account, with the clicks that are still on their way already counted. For a visitor who
 * is not signed in: the list kept in this browser.
 */
export const selectCartIds = state =>
  isGuest(state) ? selectGuestCartIds(state) : cart.selectIds(state);

export const selectIsInCart = (state, listingId) =>
  isGuest(state)
    ? typeof listingId === 'string' && selectGuestCartIds(state).includes(listingId.toLowerCase())
    : cart.selectHas(state, listingId);

// The number on the header's cart button. It comes from the user data the site has loaded
// already, so it needs no call of its own.
export const selectCartCount = state => selectCartIds(state).length;

export const selectCartError = cart.selectError;

// ================ Thunks ================ //

/**
 * Take items out of the cart in one go.
 *
 * @param {Array<string>} listingIds the listings' IDs
 */
export const removeFromCart = listingIds => (dispatch, getState) => {
  if (isGuest(getState())) {
    dispatch(removeFromGuestCart(listingIds));
    return Promise.resolve();
  }
  return dispatch(cart.removeMany(listingIds));
};

/**
 * Put a listing in the cart: on the account for a signed-in user, in this browser for a visitor
 * who is not signed in. Nothing happens for the user's own listing, or for a listing that cannot
 * be bought (sold, closed, or not a "Buy now" listing).
 *
 * @param {Object} listing the listing, loaded with its author and its stock
 */
export const addToCart = listing => (dispatch, getState) => {
  const state = getState();
  const userId = state.user.currentUser?.id?.uuid;
  const authorId = listing?.author?.id?.uuid;
  const isOwnListing = !!authorId && authorId === userId;
  if (!authorId || isOwnListing || !canBeAddedToCart(listing)) {
    return Promise.resolve();
  }
  if (isGuest(state)) {
    const listingId = listing.id.uuid;
    const result = dispatch(addToGuestCart(listingId));
    if (result === GUEST_CART_FULL) {
      dispatch(cart.showError({ listingId, type: SAVED_LIST_ERROR_LIMIT }));
    } else if (state.cart?.error) {
      dispatch(cart.clearError());
    }
    return Promise.resolve();
  }
  if (!userId) {
    // Signed in, but the user data is still on its way
    return Promise.resolve();
  }
  return dispatch(cart.add(listing.id.uuid));
};

let mergeInProgress = false;

/**
 * Move the items of the cart kept in this browser into the cart on the signed-in user's account,
 * so nothing a visitor added before logging in or signing up is lost. An item that is in both
 * carts is kept once.
 *
 * The browser's list is emptied only of the items that are now saved on the account. If saving
 * fails, the rest stays in the browser and is moved the next time. If the account's cart is
 * full, the items that do not fit are dropped, the newest ones being kept.
 *
 * Nothing happens when nobody is signed in or the browser's cart is empty, so a signed-in buyer
 * without such items sees no change and no extra call is made.
 */
export const mergeGuestCart = () => (dispatch, getState) => {
  dispatch(ensureGuestCartLoaded());
  const state = getState();
  const guestIds = selectGuestCartIds(state);
  if (mergeInProgress || isGuest(state) || !state.user.currentUser?.id || guestIds.length === 0) {
    return Promise.resolve();
  }

  const inCart = cart.selectIds(state);
  const room = Math.max(0, MAX_CART_ITEMS - inCart.length);
  const newIds = guestIds.filter(id => !inCart.includes(id));
  const toAdd = room > 0 ? newIds.slice(-room) : [];
  const dropped = newIds.filter(id => !toAdd.includes(id));

  mergeInProgress = true;
  return Promise.all(toAdd.map(id => dispatch(cart.add(id))))
    .then(() => {
      const saved = cart.idsOf(getState().user.currentUser);
      const moved = guestIds.filter(id => saved.includes(id) || dropped.includes(id));
      if (moved.length > 0) {
        dispatch(removeFromGuestCart(moved));
      }
    })
    .finally(() => {
      mergeInProgress = false;
    });
};

// Orders whose item was taken out of the cart already, since the site was opened
const handledOrders = new Set();

/**
 * When the buyer lands on the order page right after paying, take the item they bought out of
 * their cart. It is done once per order, so an item the buyer puts back in the cart later
 * stays there.
 *
 * @param {Object} transaction the order, as the order page loads it
 */
export const removeBoughtItemFromCart = transaction => (dispatch, getState) => {
  const orderId = transaction?.id?.uuid;
  const listingId = justBoughtListingId(transaction, getState().user.currentUser);
  if (!orderId || !listingId || handledOrders.has(orderId)) {
    return Promise.resolve();
  }
  handledOrders.add(orderId);
  // CapeSwap Bundle and save (7): the bundle's other items were bought in the same order
  const bundleIds = (transaction.attributes?.lineItems || [])
    .map(item => bundleItemIdOf(item.code))
    .filter(Boolean);
  return dispatch(removeFromCart([listingId, ...bundleIds]));
};
