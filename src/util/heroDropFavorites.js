// HeroDrop favorites: the heart on a listing.
//
// What is saved: a short list of listing IDs on the signed-in user's own account, in the user's
// private data under the name "favorites". Nothing else is saved and no other key is written.
// Newest saved listing is last in the list.
import configHeroDrop from '../config/configHeroDrop';

// Sharetribe hands back at most 100 listings for one list of IDs.
const HARD_LIMIT = 100;
const wanted = Number(configHeroDrop.maxFavorites);
export const MAX_FAVORITES =
  Number.isInteger(wanted) && wanted > 0 ? Math.min(wanted, HARD_LIMIT) : HARD_LIMIT;

const ID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Tidy a list read from a user's account: keep only real listing IDs, each one once, and no
 * more than the limit. A user can write anything into their own private data, so the list is
 * never trusted as it comes.
 *
 * @param {*} list what was read
 * @param {number} [max] the most IDs to keep
 * @returns {Array<string>} listing IDs, oldest first
 */
export const cleanIdList = (list, max = MAX_FAVORITES) => {
  if (!Array.isArray(list)) {
    return [];
  }
  const seen = new Set();
  const ids = [];
  list.forEach(item => {
    const id = typeof item === 'string' ? item.toLowerCase() : null;
    if (id && ID_SHAPE.test(id) && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  });
  // If the list is too long, the newest ones (at the end) are the ones kept
  return ids.slice(-max);
};

/**
 * The listing IDs a user has saved with the heart.
 *
 * @param {Object} currentUser the signed-in user, as the site loads it
 * @returns {Array<string>} listing IDs, oldest first
 */
export const favoriteIdsOf = currentUser =>
  cleanIdList(currentUser?.attributes?.profile?.privateData?.favorites);

/**
 * Apply heart clicks to a list.
 *
 * @param {Array<string>} ids the list before
 * @param {Array<{listingId: string, save: boolean}>} changes clicks in the order they happened
 * @param {number} [max] the most IDs the list may hold
 * @returns {Array<string>} the list after. A listing that would go over the limit is left out.
 */
export const applyFavoriteChanges = (ids, changes, max = MAX_FAVORITES) =>
  (changes || []).reduce((list, change) => {
    const id = typeof change?.listingId === 'string' ? change.listingId.toLowerCase() : null;
    if (!id || !ID_SHAPE.test(id)) {
      return list;
    }
    const without = list.filter(x => x !== id);
    if (!change.save) {
      return without;
    }
    if (without.length !== list.length) {
      // already saved: keep its place
      return list;
    }
    return list.length >= max ? list : [...list, id];
  }, cleanIdList(ids, Infinity));
