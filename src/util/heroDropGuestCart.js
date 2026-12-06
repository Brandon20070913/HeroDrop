// HeroDrop: the cart of a visitor who is not signed in.
//
// It is kept in this browser only (in localStorage), as a short list of listing IDs under one
// name. Nothing else is kept and nothing is sent anywhere. When the visitor logs in or creates an
// account, the site moves the items into the cart on their account and empties this list (see
// mergeGuestCart in src/ducks/cart.duck.js).
import { cleanIdList } from './heroDropFavorites';
import { MAX_CART_ITEMS } from './heroDropCart';

export const GUEST_CART_STORAGE_KEY = 'herodrop.guestCart';

// The browser's storage, or null on the server and in a browser that refuses it (for example
// because of its privacy settings)
const browserStorage = () => {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch (e) {
    return null;
  }
};

/**
 * Can this browser keep a cart for a visitor who is not signed in?
 *
 * @returns {boolean}
 */
export const canKeepGuestCart = () => !!browserStorage();

/**
 * The listing IDs in this browser's cart. What is read is tidied first: anybody can write into
 * their own browser's storage, so it is never trusted as it comes.
 *
 * @returns {Array<string>} listing IDs, oldest first
 */
export const readGuestCart = () => {
  const storage = browserStorage();
  if (!storage) {
    return [];
  }
  try {
    const raw = storage.getItem(GUEST_CART_STORAGE_KEY);
    return raw ? cleanIdList(JSON.parse(raw), MAX_CART_ITEMS) : [];
  } catch (e) {
    return [];
  }
};

/**
 * Keep these listing IDs as this browser's cart. An empty list removes the cart.
 *
 * @param {Array<string>} ids listing IDs, oldest first
 * @returns {boolean} true when the browser kept them
 */
export const writeGuestCart = ids => {
  const storage = browserStorage();
  if (!storage) {
    return false;
  }
  try {
    const clean = cleanIdList(ids, MAX_CART_ITEMS);
    if (clean.length === 0) {
      storage.removeItem(GUEST_CART_STORAGE_KEY);
    } else {
      storage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(clean));
    }
    return true;
  } catch (e) {
    return false;
  }
};
