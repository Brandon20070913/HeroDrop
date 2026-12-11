/**
 * CapeSwap trust rebuild (6-2): read a member's saved buyer badges.
 *
 * The server job (server/api-util/capeswapSellerStats) works them out and saves only whether
 * each is held, in the member's metadata as "buyerBadges". Members can't write metadata, so
 * pages only ever read what the server saved. Nothing is worked out in the browser.
 */
import configCapeSwapTrust from '../config/configCapeSwapTrust';

const BUYER_BADGES_KEY = 'buyerBadges';

export const isBuyerBadgesOn = () => configCapeSwapTrust.switches?.buyerBadges === true;

/**
 * The buyer badges the member holds, in the config's order.
 *
 * @param {Object?} user a user with attributes.profile.metadata
 * @returns {Array<string>} badge IDs; empty when none is held, nothing is saved or the switch
 *   is off
 */
export const heldBuyerBadgesOf = user => {
  const saved = user?.attributes?.profile?.metadata?.[BUYER_BADGES_KEY];
  if (!isBuyerBadgesOn() || !saved || typeof saved !== 'object') {
    return [];
  }
  const order = configCapeSwapTrust.buyerBadges?.order || [];
  return order.filter(id => saved[id] === true);
};
