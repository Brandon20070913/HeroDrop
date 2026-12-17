import goldSettings from '../config/configHeroDropGold';
import moneySettings from '../config/configMoney';
import * as core from './heroDropGoldCore';
import * as moneyCore from './capeswapMoneyCore';
import { emailOf, getStripeLink, userIdOf, withParams } from './heroDropPremium';

/**
 * HeroDrop Gold, as the website uses it.
 *
 * The settings are in config/configHeroDropGold.js and the rules and math in
 * heroDropGoldCore.js (the server reads those two files as well). This file adds what only
 * the website needs: the prices as text, the Stripe links for one user, and which texts show.
 *
 * Nothing in this file decides what a buyer pays. The server works out the Gold savings by
 * itself, from the buyer's own account at Sharetribe. The website only shows what the server
 * answered, and sentences made from config/configMoney.js.
 *
 * Every function takes the settings as its last argument, so tests can pass their own. Without
 * that argument the real settings are used.
 */

// The place of the Gold card on the membership page: its address ends with "#gold"
export const GOLD_ANCHOR = 'gold';

// ================ Switch and member ================ //

/**
 * Is Gold switched on? While it is off the site shows nothing about Gold.
 *
 * @param {Object?} settings the Gold settings
 * @returns {boolean} true when the switch is on and the Gold fee can be read
 */
export const isGoldOn = (settings = goldSettings) => core.isGoldOn(settings);

/**
 * Is this user a Gold member? Read only from the user's "metadata", which only the
 * marketplace owner can set. The website uses the answer for what it SHOWS (the member line on
 * the membership page, "Your Gold price" on an item). The savings are decided by the server.
 *
 * @param {Object?} user a user or the signed-in user, as Sharetribe sends it
 * @param {Object?} settings the Gold settings
 * @returns {boolean} true for a member, while Gold is switched on
 */
export const isGoldMember = (user, settings = goldSettings) => core.isGoldMember(user, settings);

/**
 * HeroDrop Rewards and Gold: a Gold member earns no rewards. CapeSwap Rewards (new 12, 12) asks
 * this through util/capeswapRewardsCore.js (memberStatusOf, earningFor).
 *
 * @param {Object?} user a user, as Sharetribe sends it
 * @param {Object?} settings the Gold settings
 * @returns {boolean} false for a Gold member
 */
export const canEarnRewards = (user, settings = goldSettings) =>
  core.canEarnRewards(user, settings);

// ================ Numbers the site shows ================ //

/**
 * The percent a Gold member gets off the item price, for the texts.
 *
 * @param {Object?} settings the Gold settings
 * @returns {{ gold: number|null }} for example { gold: 3 }
 */
export const getGoldPercents = (settings = goldSettings) => ({ gold: core.goldPercent(settings) });

/**
 * The price of Gold as the site shows it, in cents of a US dollar.
 *
 * Gold is paid once a year. The site also shows the price per month, but only when the yearly
 * price divides into 12 months without a rest of less than a cent, so the sentence stays true
 * if the price is changed.
 *
 * @param {Object?} settings the Gold settings
 * @returns {{ yearlyInCents: number|null, monthlyInCents: number|null }} for example
 *   { yearlyInCents: 30000, monthlyInCents: 2500 }
 */
export const getGoldPrices = (settings = goldSettings) => {
  const yearlyUsd = settings?.yearlyPriceUsd;
  const yearlyInCents = typeof yearlyUsd === 'number' ? Math.round(yearlyUsd * 100) : null;
  if (!(yearlyInCents > 0)) {
    return { yearlyInCents: null, monthlyInCents: null };
  }
  const monthlyInCents = yearlyInCents / 12;
  return {
    yearlyInCents,
    monthlyInCents: Number.isInteger(monthlyInCents) ? monthlyInCents : null,
  };
};

/**
 * What a Gold member saves on an item, in cents: the Gold percent of the item price, never
 * more than CapeSwap's fee on it (the same rule the server follows).
 *
 * @param {number} itemPriceInCents the item price in whole cents
 * @param {Object?} settings the Gold settings
 * @param {Object?} money the money settings, config/configMoney.js
 * @returns {number} whole cents, 0 while Gold is off
 */
export const getGoldSavingInCents = (
  itemPriceInCents,
  settings = goldSettings,
  money = moneySettings
) => {
  const percent = core.goldPercent(settings);
  if (!core.isGoldOn(settings) || typeof itemPriceInCents !== 'number') {
    return 0;
  }
  const choice = moneyCore.chooseDiscount(
    { ...money, goldDiscountPercent: percent },
    {
      itemTotalInCents: itemPriceInCents,
      feeInCents: moneyCore.sellerFeeInCents(money, itemPriceInCents),
      isGold: true,
      grandOpening: false,
    }
  );
  return choice.amountInCents;
};

/**
 * Does the item page show its Gold sentence ("Gold members get 3% off this item") for an item
 * of this price? Only while Gold is on, from the price set in the settings, and when there is a
 * saving to name.
 *
 * @param {number} itemPriceInCents the item price in whole cents
 * @param {Object?} settings the Gold settings
 * @returns {boolean}
 */
export const showsGoldItemNote = (itemPriceInCents, settings = goldSettings) => {
  const fromUsd = settings?.itemNoteFromPriceUsd;
  if (!core.isGoldOn(settings) || typeof fromUsd !== 'number' || !(fromUsd > 0)) {
    return false;
  }
  return (
    typeof itemPriceInCents === 'number' &&
    itemPriceInCents >= Math.round(fromUsd * 100) &&
    getGoldSavingInCents(itemPriceInCents, settings) > 0
  );
};

/**
 * The example on the membership page: one item price, the saving and the Gold price, in cents.
 *
 * @param {Object?} settings the Gold settings
 * @returns {{ priceInCents: number, savingInCents: number, goldPriceInCents: number }|null}
 *   null when there is no true example to show
 */
export const getGoldExample = (settings = goldSettings) => {
  const priceUsd = settings?.examplePriceUsd;
  if (!core.isGoldOn(settings) || typeof priceUsd !== 'number' || !(priceUsd > 0)) {
    return null;
  }
  const priceInCents = Math.round(priceUsd * 100);
  const savingInCents = getGoldSavingInCents(priceInCents, settings);
  return savingInCents > 0
    ? { priceInCents, savingInCents, goldPriceInCents: priceInCents - savingInCents }
    : null;
};

// ================ Links to Stripe ================ //

/**
 * Has the owner pasted the Stripe payment link for Gold?
 * This does not depend on who is looking, so the server and the browser agree on it.
 *
 * @param {Object?} settings the Gold settings
 * @returns {boolean} true when Gold can be joined
 */
export const hasGoldJoinLink = (settings = goldSettings) =>
  core.isGoldOn(settings) && !!getStripeLink(settings?.joinUrl);

/**
 * The Stripe payment link for Gold, made ready for the signed-in user: their HeroDrop user ID
 * (Stripe calls it "client_reference_id") and their email address are added, so the owner can
 * match the payment to the account. Both go to Stripe only.
 *
 * There is no link while Gold is off, when the owner has not pasted the link, or when nobody
 * is signed in: a payment without an account could not be matched to anyone.
 *
 * @param {Object?} currentUser the signed-in user
 * @param {Object?} settings the Gold settings
 * @returns {string|null} the address to open, or null
 */
export const getGoldJoinUrl = (currentUser, settings = goldSettings) => {
  const link = hasGoldJoinLink(settings) ? getStripeLink(settings?.joinUrl) : null;
  const userId = userIdOf(currentUser);
  if (!link || !userId) {
    return null;
  }
  const emailName =
    settings?.lockEmailAtStripe === false ? 'prefilled_email' : 'locked_prefilled_email';
  return withParams(link, { client_reference_id: userId, [emailName]: emailOf(currentUser) });
};

/**
 * The "manage or cancel" link from Stripe, or null when it is not set.
 *
 * @param {Object?} settings the Gold settings
 * @returns {string|null} the address
 */
export const getGoldManageUrl = (settings = goldSettings) =>
  core.isGoldOn(settings) ? getStripeLink(settings?.manageUrl) : null;

/**
 * The "manage or cancel" link for the signed-in user: the owner's link with the user's email
 * address filled in, so Stripe can send them their sign-in link right away.
 *
 * @param {Object?} currentUser the signed-in user, if any
 * @param {Object?} settings the Gold settings
 * @returns {string|null} the address, or null when the link is not set
 */
export const getGoldManageUrlFor = (currentUser, settings = goldSettings) => {
  const link = getGoldManageUrl(settings);
  return link ? withParams(link, { prefilled_email: emailOf(currentUser) }) : null;
};

// ================ What Gold is worth (fix #27 of the "50 fixes" job) ================ //

/**
 * How much a year of item prices makes Gold pay for itself: the yearly price divided by the
 * Gold percent. With $300 a year and 3% off, that is $10,000.
 *
 * @param {Object?} settings the Gold settings
 * @returns {number|null} cents of a US dollar, or null while Gold is off or has no price
 */
export const getGoldBreakEvenInCents = (settings = goldSettings) => {
  const percent = core.goldPercent(settings);
  const { yearlyInCents } = getGoldPrices(settings);
  if (!core.isGoldOn(settings) || !(percent > 0) || !yearlyInCents) {
    return null;
  }
  return Math.ceil((yearlyInCents * 100) / percent);
};

// The last steps of an order that was paid and not cancelled or disputed: only those count
export const GOLD_COUNTED_TRANSITIONS = [
  'transition/confirm-payment',
  // CapeSwap offers (Build 6): the payment of an accepted offer
  'transition/confirm-offer-payment',
  // Build 6B: the same payment, made with the buyer's saved card
  'transition/autopay-offer',
  // Klarna at checkout (CHECKOUT_KLARNA): a Klarna payment, by the buyer or finished by
  // CapeSwap's server
  'transition/confirm-klarna-payment',
  'transition/operator-confirm-klarna-payment',
  'transition/mark-delivered',
  'transition/operator-mark-delivered',
  'transition/mark-received-from-purchased',
  'transition/mark-received',
  'transition/auto-mark-received',
  'transition/mark-received-from-disputed',
  // Launch basics Build 5: the carrier's tracking showed it delivered, and what can follow
  'transition/operator-mark-carrier-delivered',
  'transition/mark-received-after-carrier-delivered',
  'transition/auto-mark-received-after-carrier-delivered',
  'transition/auto-complete',
  'transition/review-1-by-provider',
  'transition/review-2-by-provider',
  'transition/review-1-by-customer',
  'transition/review-2-by-customer',
  'transition/expire-review-period',
  'transition/expire-provider-review-period',
  'transition/expire-customer-review-period',
];

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const LINE_ITEM_ITEM = 'line-item/item';

/**
 * What Gold would have saved a buyer on their orders of the last 12 months: the Gold saving
 * of each order's item price (shipping is never discounted), added up. Only paid orders that
 * weren't cancelled or disputed, in US dollars, count.
 *
 * @param {Array<Object>} orders the buyer's transactions, with their line items
 * @param {Object} options
 * @param {Date} options.now
 * @param {Object?} options.settings the Gold settings
 * @returns {{ orderCount: number, savingInCents: number }}
 */
export const goldSavingsFromOrders = (orders, { now, settings = goldSettings } = {}) => {
  const since = now.getTime() - YEAR_MS;
  return (orders || []).reduce(
    (total, tx) => {
      const { createdAt, lastTransition, lineItems = [] } = tx?.attributes || {};
      const created = createdAt instanceof Date ? createdAt.getTime() : Date.parse(createdAt);
      if (!(created >= since) || !GOLD_COUNTED_TRANSITIONS.includes(lastTransition)) {
        return total;
      }
      const itemCents = lineItems
        .filter(
          li =>
            li?.code === LINE_ITEM_ITEM &&
            (li.includeFor || []).includes('customer') &&
            li.lineTotal?.currency === 'USD'
        )
        .reduce((sum, li) => sum + li.lineTotal.amount, 0);
      if (!(itemCents > 0)) {
        return total;
      }
      return {
        orderCount: total.orderCount + 1,
        savingInCents: total.savingInCents + getGoldSavingInCents(itemCents, settings),
      };
    },
    { orderCount: 0, savingInCents: 0 }
  );
};

/**
 * The signed-in buyer's counted orders, newest first, up to 500. A thunk: the store hands it
 * the SDK. Read with the buyer's own account, so only their own orders come back.
 *
 * @returns {Function} a thunk that answers the orders
 */
export const loadGoldOrders = () => async (dispatch, getState, sdk) => {
  const orders = [];
  for (let page = 1; page <= 5; page += 1) {
    const res = await sdk.transactions.query({
      only: 'order',
      lastTransitions: GOLD_COUNTED_TRANSITIONS,
      'fields.transaction': ['createdAt', 'lastTransition', 'lineItems'],
      perPage: 100,
      page,
    });
    orders.push(...(res?.data?.data || []));
    const totalPages = res?.data?.meta?.totalPages || 1;
    if (page >= totalPages) {
      break;
    }
  }
  return orders;
};
