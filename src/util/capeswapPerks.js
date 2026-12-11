import { getPremiumRewards, isPremiumRewardsOn } from './heroDropPremium';
import { getMoneyPercents } from './capeswapMoney';
import { SALES_FOR_TRUSTED_BADGE } from './capeswapSellerStats';
import { SHIP_DAYS } from './capeswapShop';
import configCapeSwapTrust from '../config/configCapeSwapTrust';

/**
 * CapeSwap perks: the four shown in "Why collectors pick CapeSwap" on the home page and,
 * with more words, on the /why-capeswap page.
 *
 * The numbers come from the rules the site already follows, so the words never promise more
 * than the site does:
 * - Rewards percent: config/configHeroDropPremium.js. The rewards perk shows only while
 *   Rewards is switched on there; while it is off, "Free to list" takes its place.
 * - Seller fee ("Free to list"): config/configMoney.js.
 * - Trusted Seller seal: the sales count in util/capeswapSellerStatsCore.js.
 * - Shipping: the longest ship time a seller may promise (util/capeswapShop.js).
 *
 * Each perk's words are text keys: "HeroDrop.perks.<id>.title", ".text" and, on the perks
 * page, ".more".
 */

export const PERK_GUARANTEE = 'guarantee';
export const PERK_REWARDS = 'rewards';
export const PERK_FREE_TO_LIST = 'freeToList';
export const PERK_TRUSTED = 'trusted';
export const PERK_SHIPPING = 'shipping';

/**
 * The most business days a seller may take to ship.
 *
 * @returns {number}
 */
export const maxShipDays = () => Math.max(...SHIP_DAYS);

/**
 * The four perks, in order, with the numbers their words use. "textKey", when there, names the
 * perk's words in place of its id.
 *
 * @param {Object?} premiumConfig the Premium settings. Defaults to configHeroDropPremium.js
 * @returns {Array<{ id: string, values: Object }>}
 */
export const perksToShow = premiumConfig => {
  const rewardsOn = isPremiumRewardsOn(premiumConfig);
  const { premiumPercent } = getPremiumRewards(premiumConfig);
  const showRewards = rewardsOn && premiumPercent > 0;

  return [
    { id: PERK_GUARANTEE, values: {} },
    showRewards
      ? { id: PERK_REWARDS, values: { percent: premiumPercent } }
      : { id: PERK_FREE_TO_LIST, values: { sellerFee: getMoneyPercents().sellerFee } },
    // Trust rebuild 3-1 (decision 8): with the Trusted Seller badge retired, this perk tells
    // about the seller badges instead (text keys "HeroDrop.perks.sellerBadges.*")
    configCapeSwapTrust.switches?.retireTrustedSeller === true
      ? { id: PERK_TRUSTED, textKey: 'sellerBadges', values: {} }
      : { id: PERK_TRUSTED, values: { sales: SALES_FOR_TRUSTED_BADGE } },
    { id: PERK_SHIPPING, values: { days: maxShipDays() } },
  ];
};
