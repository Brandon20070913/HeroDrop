/**
 * CapeSwap safety (22 features, batch 1): what the pages need.
 *
 *   - Block (5): who the signed-in member blocked and who blocked them. Both lists are in the
 *     member's own private data, written by the server (server/api-util/capeswapSafety/blocks.js).
 *   - The answers a page reads from the server's "blocked" refusal at checkout.
 */
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { formatMoney } from './currency';
import { useFeature22 } from './capeswapFeatures22';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BLOCKED_ERROR = 'capeswapSafety/blocked';

const idsOf = value =>
  Array.isArray(value) ? value.filter(id => typeof id === 'string' && UUID_PATTERN.test(id)) : [];

/**
 * A price for a sentence: "$500", not "$500.00" (cents show only when there are some).
 *
 * @param {Object} intl
 * @param {Money} money
 * @returns {string}
 */
export const plainMoney = (intl, money) => formatMoney(intl, money).replace(/([.,])00(?=\D*$)/, '');

/**
 * @param {Object?} currentUser the signed-in member
 * @returns {{ blocked: Array<string>, blockedBy: Array<string>, names: Object }}
 */
export const blockListsOf = currentUser => {
  const privateData = currentUser?.attributes?.profile?.privateData || {};
  const names = privateData.capeswapBlockedNames;
  return {
    blocked: idsOf(privateData.capeswapBlocked),
    blockedBy: idsOf(privateData.capeswapBlockedBy),
    names: names && typeof names === 'object' ? names : {},
  };
};

/**
 * Is there a block between the signed-in member and this person, either way?
 */
export const isBlockBetween = (currentUser, otherId) => {
  if (!otherId) {
    return false;
  }
  const { blocked, blockedBy } = blockListsOf(currentUser);
  return blocked.includes(otherId) || blockedBy.includes(otherId);
};

/**
 * React hook: true once the page runs in the browser. The server draws every page signed out,
 * so anything that depends on who is signed in waits for this.
 */
export const useMounted = () => {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  return mounted;
};

/**
 * React hook: the block lists of the signed-in member, empty until the page runs in the
 * browser and while Block and report is switched off.
 *
 * @returns {{ on: boolean, blocked: Array<string>, blockedBy: Array<string>, names: Object,
 *   hides: Function }} hides(userId) is true when that person's listings are hidden
 */
export const useBlockLists = () => {
  const on = useFeature22('blockReport');
  const mounted = useMounted();
  const currentUser = useSelector(state => state?.user?.currentUser);
  const lists =
    on && mounted && currentUser?.id
      ? blockListsOf(currentUser)
      : { blocked: [], blockedBy: [], names: {} };
  return {
    on,
    ...lists,
    hides: userId =>
      !!userId && (lists.blocked.includes(userId) || lists.blockedBy.includes(userId)),
  };
};

/**
 * Did the server refuse an order because the seller blocked the buyer?
 *
 * @param {Object?} error a stored API error
 * @returns {boolean}
 */
export const isBlockedOrderError = error =>
  !!error &&
  (error.statusText === BLOCKED_ERROR ||
    error.message === BLOCKED_ERROR ||
    error.data?.capeswapSafetyError === 'blocked');
