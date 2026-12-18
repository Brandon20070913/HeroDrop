/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): the website's side.
 *
 * Who a member follows is read from their own account (the private data only they can read).
 * It is changed through this site's server only (server/api/capeswapFollows.js). The rules are
 * in capeswapFollowsCore.js, which the server reads too.
 */
import { firstsFetch } from './capeswapFirsts';
import { useBuying } from './capeswapBuying';
import * as core from './capeswapFollowsCore';

export const FLAG_ID = 'followSellers';

/**
 * React hook: is Follow a seller on? (The server setting FOLLOW_SELLERS is the word "true".)
 */
export const useFollowsOn = () => useBuying(FLAG_ID);

export const followSeller = userId => firstsFetch('/api/capeswap/follows/follow', { userId });
export const unfollowSeller = userId => firstsFetch('/api/capeswap/follows/unfollow', { userId });
/** The signed-in member's own follower count: { ok, followers } (followers can be null). */
export const fetchFollowerCount = () => firstsFetch('/api/capeswap/follows/mine');

/**
 * The sellers the signed-in member follows, the newest last, without anyone they have a block
 * with.
 *
 * @param {Object?} currentUser
 * @returns {Array<string>} seller IDs in small letters
 */
export const followingOfUser = currentUser =>
  core.shownFollowingOf(currentUser?.attributes?.profile?.privateData);

/**
 * Which sentence says why a follow did not work.
 *
 * @param {Object?} answer the server's answer
 * @returns {'limit'|'cannot'|'login'|'failed'}
 */
export const followProblemOf = answer =>
  answer?.error === 'limit'
    ? 'limit'
    : answer?.error === 'cannot-follow'
    ? 'cannot'
    : answer?.error === 'login'
    ? 'login'
    : 'failed';

export { core as followsCore };
