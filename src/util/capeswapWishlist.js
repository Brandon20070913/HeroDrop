/**
 * CapeSwap: the wishlist on the owner's profile. What they are hunting for: a title, a category
 * and the most they would pay. Only the owner sees it, so it lives in their private data.
 *
 * CapeSwap alerts (Build 7, switch ALERTS): while alerts are on, the server reads the wishes
 * and tells the owner when a new listing fits one (server/api-util/capeswapAlerts/).
 */

// A short random ID for a wish (the browser's own random IDs when it has them)
const newWishId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `w${Date.now().toString(36)}${Math.random()
        .toString(36)
        .slice(2, 10)}`;

export const WISHLIST_KEY = 'wishlist';
export const MAX_WISHLIST_ITEMS = 50;
export const MAX_WISH_TITLE_LENGTH = 120;

const isWish = w =>
  typeof w?.id === 'string' &&
  w.id.length > 0 &&
  w.id.length <= 64 &&
  typeof w?.title === 'string' &&
  w.title.trim().length > 0;

const cleanWish = w => ({
  id: w.id,
  title: w.title.trim().slice(0, MAX_WISH_TITLE_LENGTH),
  category: typeof w.category === 'string' && w.category ? w.category : null,
  maxPrice:
    Number.isInteger(w.maxPrice?.amount) &&
    w.maxPrice.amount >= 0 &&
    typeof w.maxPrice.currency === 'string'
      ? { amount: w.maxPrice.amount, currency: w.maxPrice.currency }
      : null,
});

/**
 * The wishlist, cleaned: a user can write anything into their own private data, so anything
 * that is not a wish is dropped.
 *
 * @param {Object?} currentUser
 * @returns {Array<Object>} newest last, at most 50
 */
export const wishlistOf = currentUser => {
  const raw = currentUser?.attributes?.profile?.privateData?.[WISHLIST_KEY];
  return (Array.isArray(raw) ? raw : [])
    .filter(isWish)
    .map(cleanWish)
    .slice(-MAX_WISHLIST_ITEMS);
};

/**
 * The list with one more wish, or null when it is full or the wish has no title.
 */
export const withWish = (list, { title, category, maxAmount, currency }, makeId = newWishId) => {
  if (!title || !title.trim() || list.length >= MAX_WISHLIST_ITEMS) {
    return null;
  }
  const wish = cleanWish({
    id: makeId(),
    title,
    category,
    maxPrice: Number.isInteger(maxAmount) ? { amount: maxAmount, currency } : null,
  });
  return [...list, wish];
};

export const withoutWish = (list, id) => list.filter(w => w.id !== id);
