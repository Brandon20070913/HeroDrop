// CapeSwap Seller invite reward (22 features, 29): the browser's side.
//
// A seller's invite link is the sign-up page with their user ID: /signup?invite=<id>.
// A visitor who opens it has that ID remembered in this browser (nothing else is stored, and
// nothing is sent anywhere). After they sign up, the server is asked once to save who invited
// them (server/api-util/capeswapDeals/invites.js decides whether it counts).
import { parse } from './urlHelpers';

const STORAGE_KEY = 'capeswap.invite';
const KEEP_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const INVITE_PARAM = 'invite';

/**
 * A seller's invite link.
 *
 * @param {string} rootUrl the site's address, without a slash at the end
 * @param {string} userId the seller's user ID
 * @returns {string}
 */
export const inviteLinkFor = (rootUrl, userId) =>
  `${`${rootUrl || ''}`.replace(/\/+$/, '')}/signup?${INVITE_PARAM}=${userId}`;

/**
 * The inviter's user ID in a page address, or null.
 *
 * @param {string} search the address's query, for example '?invite=...'
 * @returns {string|null}
 */
export const inviteInAddress = search => {
  const value = parse(search || '')[INVITE_PARAM];
  return typeof value === 'string' && UUID_PATTERN.test(value) ? value.toLowerCase() : null;
};

// The three below need the browser: call them only from effects and event handlers.

export const readStoredInvite = (now = Date.now()) => {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null');
    const fresh = saved && UUID_PATTERN.test(saved.by) && now - saved.at < KEEP_DAYS * DAY_MS;
    return fresh ? saved.by : null;
  } catch (e) {
    return null;
  }
};

export const storeInvite = (by, now = Date.now()) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ by, at: now }));
  } catch (e) {
    // A browser that can't store it: the invite is simply not remembered
  }
};

export const clearStoredInvite = () => {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (e) {
    // Nothing to clear
  }
};
