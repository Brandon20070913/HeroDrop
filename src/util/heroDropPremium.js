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
 * Rewards has one switch: the new 12 feature "rewards" (config/configNew12.js; on Render
 * NEW12_REWARDS_ENABLED). The settings file has no rewardsOn of its own: a page adds the
 * switch's answer with withRewardsSwitch() (or usePremiumSettings() in util/capeswapRewards.js).
 * Settings without it count as off.
 *
 * @param {Object?} config the Premium settings
 * @returns {boolean} true when the rewards perk may be shown
 */
export const isPremiumRewardsOn = (config = configHeroDropPremium) =>
  isPremiumOn(config) && config?.rewardsOn === true;

/**
 * The Premium settings with the Rewards switch's answer added (rewardsOn).
 *
 * @param {Object?} config the Premium settings
 * @param {boolean} rewardsSwitchOn the new 12 "rewards" switch (useNew12('rewards'))
 * @returns {Object} a copy of the settings
 */
export const withRewardsSwitch = (config, rewardsSwitchOn) => ({
  ...(config || {}),
  rewardsOn: rewardsSwitchOn === true,
});

/**
 * May the site name the "First look at new listings" email? Only once it is sent (user
 * friction Q8).
 *
 * @param {Object?} config the Premium settings
 * @returns {boolean} true when the first-look perk may be shown
 */
export const isPremiumFirstLookOn = (config = configHeroDropPremium) =>
  isPremiumOn(config) && config?.firstLookEmailOn === true;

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
 * The rewards perk is on the list only while Rewards is switched on, and the first-look email
 * only once it is sent.
 *
 * @param {Object?} config the Premium settings
 * @returns {Array<string>} the names of the perks
 */
export const getPremiumPerks = (config = configHeroDropPremium) => [
  ...(isPremiumRewardsOn(config) ? ['rewards'] : []),
  ...(isPremiumFirstLookOn(config) ? ['firstLook'] : []),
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
// (Exported because HeroDrop Gold, util/heroDropGold.js, reads its Stripe links the same way.)
export const getStripeLink = value => {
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

/**
 * The address of the "thank you" page Stripe sends a new member back to.
 *
 * @param {Object?} config the Premium settings
 * @returns {string} a path that starts with one "/"
 */
export const getPremiumWelcomePath = (config = configHeroDropPremium) => {
  const path = typeof config?.welcomePath === 'string' ? config.welcomePath.trim() : '';
  return /^\/(?!\/)\S*$/.test(path) ? path : '/premium/welcome';
};

// ================ Links to Stripe for one user ================ //

// The two kinds of membership, in the order the page shows them
export const PREMIUM_PLANS = ['monthly', 'yearly'];

// Stripe takes a reference of letters, numbers, dashes and underscores, at most 200 long.
// It drops anything else without a word, so a value that does not fit is not sent at all.
const cleanReference = value =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(value) ? value : null;

// An email address as far as a link needs to know: one "@", no spaces
const cleanEmail = value =>
  typeof value === 'string' && /^[^\s@]+@[^\s@]+$/.test(value.trim()) ? value.trim() : null;

// (The next three are exported for HeroDrop Gold, which builds its Stripe links the same way.)
export const userIdOf = user => cleanReference(user?.id?.uuid);
export const emailOf = user => cleanEmail(user?.attributes?.email);

// A copy of a Stripe link with more values added to its address. Values already on the link
// the owner pasted (for example a promo code) are kept.
export const withParams = (link, params) => {
  try {
    const url = new URL(link);
    Object.entries(params).forEach(([name, value]) => {
      if (value) {
        url.searchParams.set(name, value);
      }
    });
    return url.toString();
  } catch (e) {
    return link;
  }
};

/**
 * The Stripe payment link of one kind of membership, made ready for the signed-in user.
 *
 * Two things are added to the link the owner pasted, so he can match the payment to the
 * HeroDrop account: the user's HeroDrop ID (Stripe calls it "client_reference_id") and the
 * user's email address. Both belong to the user who clicks, and they go to Stripe only.
 *
 * There is no link when Premium is off, when the join buttons are hidden, when the owner has
 * not pasted that link, or when nobody is signed in: a payment without an account could not
 * be matched to anyone.
 *
 * @param {'monthly'|'yearly'} plan the kind of membership
 * @param {Object?} currentUser the signed-in user
 * @param {Object?} config the Premium settings
 * @returns {string|null} the address to open, or null
 */
export const getPremiumJoinUrl = (plan, currentUser, config = configHeroDropPremium) => {
  if (!canShowPremiumJoinButtons(config) || !PREMIUM_PLANS.includes(plan)) {
    return null;
  }
  const link = getStripeLink(plan === 'yearly' ? config?.yearlyJoinUrl : config?.monthlyJoinUrl);
  const userId = userIdOf(currentUser);
  if (!link || !userId) {
    return null;
  }
  const emailName =
    config?.lockEmailAtStripe === false ? 'prefilled_email' : 'locked_prefilled_email';
  return withParams(link, { client_reference_id: userId, [emailName]: emailOf(currentUser) });
};

/**
 * Has the owner pasted the Stripe payment link of this kind of membership, and may it show?
 * This does not depend on who is looking, so the server and the browser agree on it.
 *
 * @param {'monthly'|'yearly'} plan the kind of membership
 * @param {Object?} config the Premium settings
 * @returns {boolean} true when that kind can be joined
 */
export const hasPremiumJoinLink = (plan, config = configHeroDropPremium) =>
  canShowPremiumJoinButtons(config) &&
  !!getStripeLink(plan === 'yearly' ? config?.yearlyJoinUrl : config?.monthlyJoinUrl);

/**
 * The "manage or cancel membership" link for the signed-in user: the owner's link with the
 * user's email address filled in, so Stripe can send them their sign-in link right away.
 *
 * @param {Object?} currentUser the signed-in user, if any
 * @param {Object?} config the Premium settings
 * @returns {string|null} the address, or null when the link is not set
 */
export const getPremiumManageUrlFor = (currentUser, config = configHeroDropPremium) => {
  const link = getPremiumManageUrl(config);
  return link ? withParams(link, { prefilled_email: emailOf(currentUser) }) : null;
};

/**
 * How many months the yearly price saves against paying monthly for a year: 12 minus the
 * number of monthly payments the yearly price equals. With $10 and $100 that is 2.
 * The site says "2 months free" only when this comes out as a whole number of 1 or more, so
 * the sentence stays true if a price is changed.
 *
 * @param {Object?} config the Premium settings
 * @returns {number} whole months, or 0 when there is nothing true to say
 */
export const getPremiumMonthsFree = (config = configHeroDropPremium) => {
  const monthly = cleanAmount(config?.monthlyPriceUsd);
  const yearly = cleanAmount(config?.yearlyPriceUsd);
  if (!monthly || !yearly) {
    return 0;
  }
  const months = 12 - yearly / monthly;
  return Number.isInteger(months) && months >= 1 ? months : 0;
};
