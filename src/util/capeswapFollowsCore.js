/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): the rules the website and the server share.
 *
 * Who a member follows is one short list in the private part of their own account
 * (privateData.capeswapFollowing: the sellers' IDs, the newest last, 100 at most). Only the
 * member and the marketplace's operator can read private data, so nobody can look up who
 * follows a seller. Only this site's server writes the list
 * (server/api-util/capeswapFollows/).
 *
 * A seller's follower count is counted by the server from every member's list. It is a number
 * only: no list of followers exists anywhere, and none is ever sent to a browser.
 *
 * A block between two people (either way) ends a follow between them, and neither can follow
 * the other while it stands. A follow that is still written down next to a block is never
 * counted, listed or emailed about.
 *
 * This file is read by the website and by the server: plain CommonJS, no React.
 */
const settings = require('../config/configCapeSwapBuying');

const rules = () => settings.follows || {};

const FOLLOWING_KEY = 'capeswapFollowing';
const BLOCKED_KEY = 'capeswapBlocked';
const BLOCKED_BY_KEY = 'capeswapBlockedBy';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const maxFollowing = () =>
  Number.isInteger(rules().maxFollowing) && rules().maxFollowing > 0 ? rules().maxFollowing : 100;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;
const isId = value => typeof value === 'string' && UUID.test(value);
const lower = value => `${value}`.toLowerCase();

const idsOf = value =>
  (Array.isArray(value) ? value : [])
    .filter(isId)
    .map(lower)
    .filter((id, i, all) => all.indexOf(id) === i);

/**
 * The sellers a member follows, the newest last, whatever was saved.
 *
 * @param {Object?} privateData the member's own private data
 * @returns {Array<string>} seller IDs in small letters, each once
 */
const followingOf = privateData => idsOf(privateData?.[FOLLOWING_KEY]).slice(-maxFollowing());

/**
 * Everyone this member has a block with, either way (the member blocked them, or they blocked
 * the member).
 *
 * @param {Object?} privateData the member's own private data
 * @returns {Array<string>}
 */
const blockedWith = privateData => [
  ...idsOf(privateData?.[BLOCKED_KEY]),
  ...idsOf(privateData?.[BLOCKED_BY_KEY]),
];

/**
 * The sellers a member follows, without anyone they have a block with.
 */
const shownFollowingOf = privateData => {
  const blocked = blockedWith(privateData);
  return followingOf(privateData).filter(id => !blocked.includes(id));
};

/**
 * The list with one more seller.
 *
 * @param {Array<string>} list from followingOf
 * @param {string} sellerId
 * @returns {{ list: Array<string>, existed: boolean }|{ problem: 'limit'|'nothing' }}
 */
const withFollow = (list, sellerId) => {
  if (!isId(sellerId)) {
    return { problem: 'nothing' };
  }
  const id = lower(sellerId);
  if (list.includes(id)) {
    return { list, existed: true };
  }
  if (list.length >= maxFollowing()) {
    return { problem: 'limit' };
  }
  return { list: [...list, id], existed: false };
};

/**
 * The list without a seller. The same list comes back when the seller was not on it.
 */
const withoutFollow = (list, sellerId) => {
  const id = isId(sellerId) ? lower(sellerId) : null;
  return id && list.includes(id) ? list.filter(other => other !== id) : list;
};

/**
 * Who follows whom, counted from every member's list.
 *
 * Left out: a banned or deleted follower, a banned or deleted seller, someone following
 * themself, and any pair with a block between them (read from both people's lists, so one
 * missing copy does not let a blocked follow count).
 *
 * @param {Array<Object>} users every member, as the Integration API returns them
 * @returns {Map<string, Set<string>>} seller ID -> the IDs of their followers. Kept in the
 *   server's memory for counting only.
 */
const followersBySeller = users => {
  const live = new Map();
  (users || []).forEach(user => {
    const id = idOf(user?.id);
    const { banned, deleted, profile } = user?.attributes || {};
    if (isId(id) && !banned && !deleted) {
      live.set(lower(id), profile?.privateData || {});
    }
  });
  const followers = new Map();
  live.forEach((privateData, followerId) => {
    const mine = blockedWith(privateData);
    followingOf(privateData).forEach(sellerId => {
      const seller = live.get(sellerId);
      if (
        !seller ||
        sellerId === followerId ||
        mine.includes(sellerId) ||
        blockedWith(seller).includes(followerId)
      ) {
        return;
      }
      if (!followers.has(sellerId)) {
        followers.set(sellerId, new Set());
      }
      followers.get(sellerId).add(followerId);
    });
  });
  return followers;
};

module.exports = {
  FOLLOWING_KEY,
  maxFollowing,
  isId,
  followingOf,
  blockedWith,
  shownFollowingOf,
  withFollow,
  withoutFollow,
  followersBySeller,
};
