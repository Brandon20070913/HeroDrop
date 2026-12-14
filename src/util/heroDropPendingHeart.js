/**
 * User friction #21: a heart tapped by someone who isn't signed in. The tap sends them to sign
 * in; the listing is remembered in this browser tab, and saved to their hearts once they are
 * signed in (see components/FavoriteButton/PendingHeartKeeper.js).
 *
 * Kept for 30 minutes, in this tab only.
 */
const KEY = 'herodrop.pendingHeart';
const KEEP_MS = 30 * 60 * 1000;

const storage = () => {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch (e) {
    return null;
  }
};

/**
 * Remember the listing whose heart was tapped.
 *
 * @param {string} listingId
 * @param {number} [now]
 */
export const rememberPendingHeart = (listingId, now = Date.now()) => {
  const s = storage();
  if (!s || !listingId) {
    return;
  }
  try {
    s.setItem(KEY, JSON.stringify({ listingId, at: now }));
  } catch (e) {
    // Storage blocked: the heart just isn't saved after sign-in, as before
  }
};

/**
 * The remembered listing, once. It is forgotten as it is read.
 *
 * @param {number} [now]
 * @returns {string|null}
 */
export const takePendingHeart = (now = Date.now()) => {
  const s = storage();
  if (!s) {
    return null;
  }
  try {
    const pending = JSON.parse(s.getItem(KEY));
    s.removeItem(KEY);
    const fresh = pending && typeof pending.listingId === 'string' && now - pending.at < KEEP_MS;
    return fresh ? pending.listingId : null;
  } catch (e) {
    return null;
  }
};
