/**
 * CapeSwap trust rebuild (6-3): read a member's saved rank.
 *
 * The server job (server/api-util/capeswapSellerStats) works it out every day from the last
 * 12 months and saves it in the member's metadata as "rank": { level, seller, buyer }. Members
 * can't write metadata, so pages only ever read what the server saved.
 */
import configCapeSwapTrust from '../config/configCapeSwapTrust';

const RANK_KEY = 'rank';
export const ROOKIE = 'rookie';
export const HERO = 'hero';
export const LEGEND = 'legend';
// The ranks that draw a frame around the profile photo
export const FRAMED_RANKS = [HERO, LEGEND];
// The member's own setting (publicData): show their name as a buyer in the Hall of Fame
export const SHOW_NAME_KEY = 'showNameOnBoards';

export const isRanksOn = () => configCapeSwapTrust.switches?.ranks === true;

// 6-4 This month's leaderboards live on the Hall of Fame page, so they need the ranks on too
export const isLeaderboardsOn = () =>
  isRanksOn() && configCapeSwapTrust.switches?.leaderboards === true;

const rankOrder = () => configCapeSwapTrust.ranks?.order || [ROOKIE, HERO, LEGEND];

/**
 * The member's rank.
 *
 * @param {Object?} user a user (or current user) with attributes.profile.metadata
 * @returns {string|null} 'rookie', 'hero' or 'legend'; null when nothing is saved or the switch
 *   is off
 */
export const savedRankOf = user => {
  const saved = user?.attributes?.profile?.metadata?.[RANK_KEY];
  if (!isRanksOn() || !saved || typeof saved !== 'object') {
    return null;
  }
  return rankOrder().includes(saved.level) ? saved.level : null;
};

export const isLegend = user => savedRankOf(user) === LEGEND;

/** Days as whole months, for "the last 12 months" */
export const monthsOf = days => Math.max(1, Math.round(days / 30.4));

/** The months a rank looks back over */
export const rankMonths = () => monthsOf(configCapeSwapTrust.ranks?.days || 365);

/**
 * The numbers each rank's rule names, read from the config so the words follow the rules
 * (util/capeswapRanksCore.js). For the badge guide and the Sell page.
 *
 * @returns {Object} one entry for each rank
 */
export const rankRuleValues = () => {
  const r = configCapeSwapTrust.ranks || {};
  return {
    [ROOKIE]: { sales: r.hero?.sellerSales, orders: r.hero?.buyerOrders },
    [HERO]: {
      sales: r.hero?.sellerSales,
      percent: r.hero?.sellerMinPositivePercent,
      orders: r.hero?.buyerOrders,
    },
    [LEGEND]: {
      sales: r.legend?.sellerSales,
      percent: r.legend?.sellerMinPositivePercent,
      fakes: r.legend?.sellerMaxConfirmedFakes,
      orders: r.legend?.buyerOrders,
    },
  };
};
