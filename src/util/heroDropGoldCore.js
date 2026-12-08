/**
 * CapeSwap Gold: who is a member, and whether Gold is on. The money math (how much a Gold
 * member saves) is in capeswapMoneyCore.js, with the rest of the money rules.
 *
 * This file is read by the website (through util/heroDropGold.js) and by the server
 * (through server/api-util/heroDropGold.js), so both always get the same answers.
 * The settings themselves are in config/configHeroDropGold.js.
 *
 * It is written as a plain "module.exports" file with simple syntax on purpose: that is the
 * form the server can read without a build step. Keep it free of imports and of React.
 */

/**
 * A percent the settings may hold: a number from 0 up to, but not including, 100.
 *
 * @param {*} value what the settings file holds
 * @returns {number|null} the percent, or null when it cannot be used
 */
function readPercent(value) {
  return typeof value === 'number' && value >= 0 && value < 100 ? value : null;
}

/**
 * The percent a Gold member gets off the item price, or null when the settings have none.
 * The number itself is kept in config/configMoney.js; the Gold settings carry a copy of it.
 *
 * @param {Object?} settings the Gold settings
 * @returns {number|null} for example 3
 */
function goldPercent(settings) {
  return readPercent(settings ? settings.goldDiscountPercent : null);
}

/**
 * Is Gold switched on?
 *
 * It is on only when the switch is true AND the Gold percent can be read. A missing or
 * mistyped percent keeps Gold off, so a typing mistake never changes what anyone pays.
 *
 * @param {Object?} settings the Gold settings
 * @returns {boolean}
 */
function isGoldOn(settings) {
  return !!settings && settings.goldOn === true && goldPercent(settings) !== null;
}

/**
 * Is this user a Gold member?
 *
 * The answer is read from one place only: the user's "metadata", which the marketplace owner
 * sets in Sharetribe Console. Sharetribe does not let a user write their own metadata, so a
 * user cannot make themselves a member. Nothing the user can edit (public, protected or
 * private data) is looked at.
 *
 * The value counts when it is true. Console may save what the owner types as the word
 * "true", so that word counts as well.
 *
 * @param {Object?} user a user or the signed-in user, as Sharetribe sends it
 * @param {Object?} settings the Gold settings
 * @returns {boolean} true for a member, while Gold is switched on
 */
function isGoldMember(user, settings) {
  var key = settings ? settings.memberMetadataKey : null;
  if (!isGoldOn(settings) || typeof key !== 'string' || key === '') {
    return false;
  }
  var attributes = user ? user.attributes : null;
  var profile = attributes ? attributes.profile : null;
  var metadata = profile ? profile.metadata : null;
  if (!metadata || !Object.prototype.hasOwnProperty.call(metadata, key)) {
    return false;
  }
  var value = metadata[key];
  return value === true || (typeof value === 'string' && value.trim().toLowerCase() === 'true');
}

/**
 * HeroDrop Rewards and Gold: a Gold member earns no rewards.
 *
 * Rewards is not built yet. Whoever builds it must ask this function before giving a user
 * rewards, so the rule is kept in one place.
 *
 * @param {Object?} user a user, as Sharetribe sends it
 * @param {Object?} settings the Gold settings
 * @returns {boolean} false for a Gold member, true for everybody else
 */
function canEarnRewards(user, settings) {
  return !isGoldMember(user, settings);
}

module.exports = {
  goldPercent: goldPercent,
  isGoldOn: isGoldOn,
  isGoldMember: isGoldMember,
  canEarnRewards: canEarnRewards,
};
