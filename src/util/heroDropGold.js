import goldSettings from '../config/configHeroDropGold';
import * as core from './heroDropGoldCore';
import { emailOf, getStripeLink, userIdOf, withParams } from './heroDropPremium';

/**
 * HeroDrop Gold, as the website uses it.
 *
 * The settings are in config/configHeroDropGold.js and the rules and math in
 * heroDropGoldCore.js (the server reads those two files as well). This file adds what only
 * the website needs: the prices as text, the Stripe links for one user, and which texts show.
 *
 * Nothing in this file decides what a buyer pays. The server works out the fee by itself, from
 * the buyer's own account at Sharetribe. The website only shows what the server answered.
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
 * the membership page). The fee is decided by the server.
 *
 * @param {Object?} user a user or the signed-in user, as Sharetribe sends it
 * @param {Object?} settings the Gold settings
 * @returns {boolean} true for a member, while Gold is switched on
 */
export const isGoldMember = (user, settings = goldSettings) => core.isGoldMember(user, settings);

/**
 * HeroDrop Rewards and Gold: a Gold member earns no rewards. Rewards is not built yet;
 * whoever builds it must ask this first.
 *
 * @param {Object?} user a user, as Sharetribe sends it
 * @param {Object?} settings the Gold settings
 * @returns {boolean} false for a Gold member
 */
export const canEarnRewards = (user, settings = goldSettings) =>
  core.canEarnRewards(user, settings);

// ================ Numbers the site shows ================ //

/**
 * The buyer fee of a Gold member and of everybody else, in percent, for the texts.
 *
 * @param {Object?} settings the Gold settings
 * @returns {{ gold: number|null, regular: number|null }} for example { gold: 2, regular: 5 }
 */
export const getGoldPercents = (settings = goldSettings) => {
  const regular = settings?.regularBuyerFeePercent;
  return {
    gold: core.goldPercent(settings),
    regular: typeof regular === 'number' && regular >= 0 && regular < 100 ? regular : null,
  };
};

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
 * The smallest buyer fee, in cents, for the sentence "The smallest fee stays $2".
 *
 * @param {Object?} settings the Gold settings
 * @returns {number|null} for example 200, or null when there is none
 */
export const getGoldMinimumFeeInCents = (settings = goldSettings) => {
  const minimum = settings?.minimumBuyerFeeInCents;
  return typeof minimum === 'number' && minimum > 0 ? minimum : null;
};

/**
 * What a Gold member saves on an item against the normal fee, in cents.
 *
 * @param {number} itemPriceInCents the item price in whole cents
 * @param {Object?} settings the Gold settings
 * @returns {number} whole cents, 0 while Gold is off
 */
export const getGoldSavingInCents = (itemPriceInCents, settings = goldSettings) =>
  core.goldSavingInCents(settings, itemPriceInCents);

/**
 * Does the item page show its Gold sentence for an item of this price?
 * Only while Gold is on, from the price set in the settings, and when there is a saving to name.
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
    core.goldSavingInCents(settings, itemPriceInCents) > 0
  );
};

/**
 * The example on the membership page: one item price with both fees and the saving, in cents.
 *
 * @param {Object?} settings the Gold settings
 * @returns {{ priceInCents: number, regularFeeInCents: number, goldFeeInCents: number,
 *   savingInCents: number }|null} null when there is no true example to show
 */
export const getGoldExample = (settings = goldSettings) => {
  const priceUsd = settings?.examplePriceUsd;
  if (!core.isGoldOn(settings) || typeof priceUsd !== 'number' || !(priceUsd > 0)) {
    return null;
  }
  const priceInCents = Math.round(priceUsd * 100);
  const savingInCents = core.goldSavingInCents(settings, priceInCents);
  return savingInCents > 0
    ? {
        priceInCents,
        regularFeeInCents: core.regularFeeInCents(settings, priceInCents),
        goldFeeInCents: core.goldFeeInCents(settings, priceInCents),
        savingInCents,
      }
    : null;
};

/**
 * Is this fee line of an order the Gold fee? Then the line reads "HeroDrop fee (Gold 2%)".
 *
 * The answer comes from the order's own price line, as the server wrote it: the line carries
 * the percent it was worked out with. It does not depend on who is looking at the order.
 *
 * A line at the smallest fee (today $2) carries no percent, so it keeps its normal name: on
 * such an order the fee is not 2% of the item, and the line should not say so.
 *
 * @param {Object?} lineItem the buyer's fee line of an order
 * @param {Object?} settings the Gold settings
 * @returns {boolean}
 */
export const isGoldFeeLine = (lineItem, settings = goldSettings) => {
  const { gold, regular } = getGoldPercents(settings);
  if (!core.isGoldOn(settings) || gold === null || lineItem?.percentage == null) {
    return false;
  }
  // Without a normal fee to compare with, or with one that is not higher, no line is "Gold"
  if (regular === null || !(regular > gold)) {
    return false;
  }
  // The percent arrives as a number or as Sharetribe's decimal type: both turn into a number
  return Number(lineItem.percentage) === gold;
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
