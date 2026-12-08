import moneySettings from '../config/configMoney';
import premiumSettings from '../config/configHeroDropPremium';
import goldSettings from '../config/configHeroDropGold';
import { types as sdkTypes } from './sdkLoader';
import * as core from './capeswapMoneyCore';
import { canEarnRewards } from './heroDropGold';
import { isPremiumMember, isPremiumRewardsOn } from './heroDropPremium';

const { Money } = sdkTypes;

// The lines that hold the item price (not shipping, not discounts)
const ITEM_LINE_CODES = ['line-item/item', 'line-item/offer'];

/**
 * CapeSwap money, as the website uses it.
 *
 * The numbers are in config/configMoney.js and the math in capeswapMoneyCore.js (the server
 * reads those two files as well). This file only hands them to the pages, for what they SHOW:
 * sentences such as "CapeSwap fee (10%)", the sell form's breakdown, the Gold price on an item.
 *
 * Nothing here decides what anybody pays. The server works out every order by itself.
 *
 * Every function takes the settings as its last argument, so tests can pass their own.
 */

/**
 * The percents the site names in its sentences.
 *
 * @param {Object?} settings defaults to config/configMoney.js
 * @returns {{ sellerFee: number, buyerFee: number, gold: number, premiumRewards: number,
 *   grandOpening: number }}
 */
export const getMoneyPercents = (settings = moneySettings) => ({
  sellerFee: settings.sellerFeePercent,
  buyerFee: settings.buyerFeePercent,
  gold: settings.goldDiscountPercent,
  premiumRewards: settings.premiumRewardsPercent,
  grandOpening: settings.grandOpeningPercentOff,
});

/**
 * CapeSwap's fee on an item price, in cents (shipping is never part of it).
 *
 * @param {number} itemPriceInCents
 * @param {Object?} settings
 * @returns {number}
 */
export const sellerFeeInCents = (itemPriceInCents, settings = moneySettings) =>
  core.sellerFeeInCents(settings, itemPriceInCents);

/**
 * The sell form's breakdown for a price: what buyers pay, CapeSwap's fee, what the seller
 * gets (shipping not included).
 *
 * @param {number} priceInCents
 * @param {Object?} settings
 * @returns {{ buyerPaysInCents: number, feeInCents: number, sellerGetsInCents: number }}
 */
export const getSellerBreakdown = (priceInCents, settings = moneySettings) =>
  core.sellerBreakdown(settings, priceInCents);

/**
 * The price to list at so the seller takes home at least this much after CapeSwap's fee.
 *
 * @param {number} takeHomeInCents
 * @param {Object?} settings
 * @returns {number|null}
 */
export const getListPriceForTakeHome = (takeHomeInCents, settings = moneySettings) =>
  core.listPriceForTakeHome(settings, takeHomeInCents);

/**
 * The price a Gold member pays for an item, shipping not included.
 *
 * @param {number} itemPriceInCents
 * @param {Object?} settings
 * @returns {number}
 */
export const getGoldPriceInCents = (itemPriceInCents, settings = moneySettings) =>
  core.goldPriceInCents(settings, itemPriceInCents);

/**
 * What a Gold member saves on an item, in cents.
 *
 * @param {number} itemPriceInCents
 * @param {Object?} settings
 * @returns {number}
 */
export const getGoldSavingInCents = (itemPriceInCents, settings = moneySettings) =>
  itemPriceInCents - core.goldPriceInCents(settings, itemPriceInCents);

/**
 * The price with the grand opening discount, shipping not included. This does not check the
 * date, the code or the buyer: the server does.
 *
 * @param {number} itemPriceInCents
 * @param {Object?} settings
 * @returns {number}
 */
export const getGrandOpeningPriceInCents = (itemPriceInCents, settings = moneySettings) =>
  core.grandOpeningPriceInCents(settings, itemPriceInCents);

/**
 * The rewards a buyer earns on an item price, in cents.
 *
 * @param {number} itemPriceInCents
 * @param {boolean} isPremium
 * @param {Object?} settings
 * @returns {number}
 */
export const getRewardsInCents = (itemPriceInCents, isPremium, settings = moneySettings) =>
  core.rewardsInCents(settings, itemPriceInCents, isPremium);

/**
 * CapeSwap Premium: the rewards a buyer earns on an order, for "You'll earn $2.10 back."
 *
 * Only while Rewards is switched on (config/configHeroDropPremium.js), only for a Premium
 * member, and never for a Gold member (Gold members earn no rewards). The rewards are the
 * Premium percent of the item price (shipping is not part of it), never more than the monthly
 * cap.
 *
 * This is a sentence on the page. Rewards themselves are not built yet: nothing is paid out.
 *
 * @param {Object?} currentUser the signed-in buyer
 * @param {Array<Object>?} lineItems the order's line items
 * @param {Object?} options settings for tests: { money, premium, gold }
 * @returns {Money|null} the rewards, or null when there are none to show
 */
export const getBuyerRewards = (currentUser, lineItems, options = {}) => {
  const money = options.money || moneySettings;
  const premium = options.premium || premiumSettings;
  const gold = options.gold || goldSettings;
  if (
    !isPremiumRewardsOn(premium) ||
    !isPremiumMember(currentUser, premium) ||
    !canEarnRewards(currentUser, gold)
  ) {
    return null;
  }
  const itemLines = (lineItems || []).filter(
    item =>
      ITEM_LINE_CODES.includes(item.code) &&
      !item.reversal &&
      (item.includeFor || []).includes('customer')
  );
  if (itemLines.length === 0) {
    return null;
  }
  const currency = itemLines[0].lineTotal?.currency;
  const itemTotal = itemLines.reduce((sum, item) => sum + Number(item.lineTotal?.amount || 0), 0);
  const capUsd = premium?.rewardsMonthlyCapUsd;
  const capInCents = typeof capUsd === 'number' && capUsd > 0 ? Math.round(capUsd * 100) : null;
  const rewards = core.rewardsInCents(money, itemTotal, true);
  const amount = capInCents === null ? rewards : Math.min(rewards, capInCents);
  return currency === 'USD' && amount > 0 ? new Money(amount, currency) : null;
};
