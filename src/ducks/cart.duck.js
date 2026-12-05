// HeroDrop shopping cart: adding and removing items.
//
// The cart lives on the signed-in user's own account (see src/util/heroDropCart.js).
// How a list is saved is shared with the favorites: see src/ducks/heroDropSavedList.js.
// Only the "cart" key of the user's private data is ever written from here.
//
// The cart is only a list. Nothing here pays for anything: every item is still bought one at a
// time through the normal checkout.
import { MAX_CART_ITEMS, canBeAddedToCart, justBoughtListingId } from '../util/heroDropCart';

import {
  SAVED_LIST_ERROR_LIMIT,
  SAVED_LIST_ERROR_SAVE,
  createSavedList,
} from './heroDropSavedList';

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

/**
 * The listing IDs in the cart right now, oldest first: the list saved on the account, with the
 * clicks that are still on their way already counted.
 */
export const selectCartIds = cart.selectIds;

export const selectIsInCart = cart.selectHas;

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
export const removeFromCart = cart.removeMany;

/**
 * Put a listing in the cart. For signed-in users only: the button sends everyone else to the
 * sign-in page. Nothing happens for the user's own listing, or for a listing that cannot be
 * bought (sold, closed, or not a "Buy now" listing).
 *
 * @param {Object} listing the listing, loaded with its author and its stock
 */
export const addToCart = listing => (dispatch, getState) => {
  const userId = getState().user.currentUser?.id?.uuid;
  const authorId = listing?.author?.id?.uuid;
  const isOwnListing = !!authorId && authorId === userId;
  if (!userId || !authorId || isOwnListing || !canBeAddedToCart(listing)) {
    return Promise.resolve();
  }
  return dispatch(cart.add(listing.id.uuid));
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
  return dispatch(removeFromCart([listingId]));
};
