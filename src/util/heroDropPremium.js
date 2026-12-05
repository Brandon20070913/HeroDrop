import configHeroDropPremium from '../config/configHeroDropPremium';
import { sanitizeUrl } from './sanitize';

/**
 * HeroDrop Premium: what the settings in config/configHeroDropPremium.js mean for the site.
 *
 * Every function takes the settings as its last argument, so tests can pass their own. Without
 * that argument the real settings are used.
 */

// ================ Switches ================ //

/**
 * Is Premium switched on? While it is off the site shows nothing about Premium.
 *
 * @param {Object?} config the Premium settings
 * @returns {boolean} true when the main switch is on
 */
export const isPremiumOn = (config = configHeroDropPremium) => config?.premiumOn === true;

/**
 * May the site talk about HeroDrop Rewards? Only when both Premium and Rewards are switched on.
 *
 * @param {Object?} config the Premium settings
 * @returns {boolean} true when the rewards perk may be shown
 */
export const isPremiumRewardsOn = (config = configHeroDropPremium) =>
  isPremiumOn(config) && config?.rewardsOn === true;

/**
 * May the site show its "Join Premium" buttons? One switch hides them all (for the phone app).
 *
 * @param {Object?} config the Premium settings
 * @returns {boolean} true when join buttons may be shown
 */
export const canShowPremiumJoinButtons = (config = configHeroDropPremium) =>
  isPremiumOn(config) && config?.showJoinButtons !== false;

// ================ Who is a member ================ //

/**
 * Is this user a Premium member?
 *
 * The answer is read from one place only: the user's "metadata", which the marketplace owner
 * sets in Sharetribe Console. Sharetribe does not let a user write their own metadata, so a
 * user cannot make themselves a member from the browser. Nothing the user can edit (public,
 * protected or private data) is looked at.
 *
 * The value counts when it is true. Console may save what the owner types as the word "true",
 * so that word counts as well.
 *
 * @param {Object?} user a user or the signed-in user, as Sharetribe sends it
 * @param {Object?} config the Premium settings
 * @returns {boolean} true for a member, while Premium is switched on
 */
export const isPremiumMember = (user, config = configHeroDropPremium) => {
  const key = config?.memberMetadataKey;
  if (!isPremiumOn(config) || !key) {
    return false;
  }
  const value = user?.attributes?.profile?.metadata?.[key];
  return value === true || (typeof value === 'string' && value.trim().toLowerCase() === 'true');
};

// ================ Perks ================ //

/**
 * The perks the site may name today, in the order they are shown. Each name is part of the
 * text keys "HeroDrop.premium.perk.<name>.title" and "HeroDrop.premium.perk.<name>.text".
 * The rewards perk is on the list only while Rewards is switched on.
 *
 * @param {Object?} config the Premium settings
 * @returns {Array<string>} the names of the perks
 */
export const getPremiumPerks = (config = configHeroDropPremium) => [
  ...(isPremiumRewardsOn(config) ? ['rewards'] : []),
  'firstLook',
  'badge',
  'featured',
];

// ================ Prices and rates ================ //

// A number that is zero or more, or else null
const cleanAmount = value => (typeof value === 'number' && value >= 0 ? value : null);

/**
 * An amount of US dollars as the site writes it: "$10", or "$10.50" when there are cents.
 * Premium is charged in US dollars by Stripe, so these prices are never changed into the
 * visitor's display currency.
 *
 * @param {number} amount dollars
 * @returns {string} the amount with a dollar sign, or an empty text when it is not a number
 */
export const formatPremiumUsd = amount => {
  const dollars = cleanAmount(amount);
  if (dollars == null) {
    return '';
  }
  return Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`;
};

/**
 * The two prices as the site shows them.
 *
 * @param {Object?} config the Premium settings
 * @returns {{ monthly: string, yearly: string }} for example { monthly: '$10', yearly: '$100' }
 */
export const getPremiumPrices = (config = configHeroDropPremium) => ({
  monthly: formatPremiumUsd(config?.monthlyPriceUsd),
  yearly: formatPremiumUsd(config?.yearlyPriceUsd),
});

/**
 * The rewards numbers, for the rewards perk and for HeroDrop Rewards once it is built.
 *
 * @param {Object?} config the Premium settings
 * @returns {{ premiumPercent: number, freePercent: number, monthlyCap: string }}
 */
export const getPremiumRewards = (config = configHeroDropPremium) => ({
  premiumPercent: cleanAmount(config?.rewardsRatePercent?.premium) ?? 0,
  freePercent: cleanAmount(config?.rewardsRatePercent?.free) ?? 0,
  monthlyCap: formatPremiumUsd(config?.rewardsMonthlyCapUsd),
});

// ================ Addresses ================ //

/**
 * The address of the Premium page on this site, for example "/premium".
 *
 * @param {Object?} config the Premium settings
 * @returns {string} a path that starts with one "/"
 */
export const getPremiumPagePath = (config = configHeroDropPremium) => {
  const path = typeof config?.pagePath === 'string' ? config.pagePath.trim() : '';
  return /^\/(?!\/)\S*$/.test(path) ? path : '/premium';
};

// A link pasted from Stripe counts only when it is a full, safe web address (https://...).
// Anything else is treated as "not set", so the site never shows a button that leads nowhere.
const getStripeLink = value => {
  const url = typeof value === 'string' ? value.trim() : '';
  if (!/^https:\/\/\S+$/i.test(url)) {
    return null;
  }
  const cleanUrl = sanitizeUrl(url);
  return cleanUrl === 'about:blank' ? null : cleanUrl;
};

/**
 * The "manage or cancel membership" link from Stripe, or null when it is not set.
 *
 * @param {Object?} config the Premium settings
 * @returns {string|null} the address
 */
export const getPremiumManageUrl = (config = configHeroDropPremium) =>
  isPremiumOn(config) ? getStripeLink(config?.manageUrl) : null;
