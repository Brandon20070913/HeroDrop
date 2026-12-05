/**
 * HeroDrop Gold: the rules and the math.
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
 * The buyer fee of a Gold member in percent, or null when the settings have none.
 *
 * @param {Object?} settings the Gold settings
 * @returns {number|null} for example 2
 */
function goldPercent(settings) {
  return readPercent(settings ? settings.goldBuyerFeePercent : null);
}

/**
 * Is Gold switched on?
 *
 * It is on only when the switch is true AND the Gold fee can be read. A missing or mistyped
 * fee keeps Gold off, so a typing mistake never changes what anyone pays.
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
 * The buyer's commission settings for a Gold member.
 *
 * Only the percent changes, and only downwards: when the normal percent from Console is
 * higher than the Gold percent, the Gold percent takes its place. Everything else, the
 * smallest fee ("minimum_amount") included, is passed on as it came from Console.
 *
 * When Console has no buyer fee, or one that is already as low as Gold's, nothing changes:
 * Gold never adds a fee and never raises one.
 *
 * This does not check who the buyer is. Call it only for a buyer the server itself has
 * found to be a Gold member.
 *
 * @param {Object?} customerCommission from Console, for example { percentage: 5, minimum_amount: 200 }
 * @param {Object?} settings the Gold settings
 * @returns {Object?} the commission settings to use for this buyer
 */
function goldCustomerCommission(customerCommission, settings) {
  var percent = goldPercent(settings);
  if (!isGoldOn(settings) || !customerCommission) {
    return customerCommission;
  }
  var normal = customerCommission.percentage;
  if (typeof normal !== 'number' || !(normal > percent)) {
    return customerCommission;
  }
  var copy = {};
  Object.keys(customerCommission).forEach(function(name) {
    copy[name] = customerCommission[name];
  });
  copy.percentage = percent;
  return copy;
}

/**
 * A fee in cents, worked out the way the server does it: the percent of the item price,
 * rounded to the nearest cent (a half goes up), or the smallest fee when that is more.
 * Shipping is not part of it: hand in the item price only.
 *
 * The website uses this only to SHOW a fee or a saving. What a buyer pays is worked out by
 * the server at checkout.
 *
 * @param {number} itemTotalInCents the item price times the quantity, in whole cents
 * @param {number} percent for example 5
 * @param {number?} minimumInCents the smallest fee, for example 200. Leave out for none
 * @returns {number} the fee in whole cents (0 when it cannot be worked out)
 */
function feeInCents(itemTotalInCents, percent, minimumInCents) {
  var isWholeCents =
    typeof itemTotalInCents === 'number' && Math.floor(itemTotalInCents) === itemTotalInCents;
  if (!isWholeCents || itemTotalInCents <= 0 || readPercent(percent) === null) {
    return 0;
  }
  // The percent is used in thousandths, so the sum below is done in whole numbers
  var byPercent = Math.round((itemTotalInCents * Math.round(percent * 1000)) / 100000);
  var minimum = typeof minimumInCents === 'number' && minimumInCents > 0 ? minimumInCents : 0;
  return minimum > byPercent ? minimum : byPercent;
}

/**
 * The fee a buyer without Gold is shown for an item, in cents.
 *
 * @param {Object?} settings the Gold settings
 * @param {number} itemTotalInCents the item price in whole cents
 * @returns {number} the fee in whole cents
 */
function regularFeeInCents(settings, itemTotalInCents) {
  if (!settings) {
    return 0;
  }
  return feeInCents(
    itemTotalInCents,
    settings.regularBuyerFeePercent,
    settings.minimumBuyerFeeInCents
  );
}

/**
 * The fee a Gold member is shown for an item, in cents.
 *
 * @param {Object?} settings the Gold settings
 * @param {number} itemTotalInCents the item price in whole cents
 * @returns {number} the fee in whole cents
 */
function goldFeeInCents(settings, itemTotalInCents) {
  var percent = goldPercent(settings);
  if (!settings || percent === null) {
    return 0;
  }
  return feeInCents(itemTotalInCents, percent, settings.minimumBuyerFeeInCents);
}

/**
 * What a Gold member saves on an item against the normal fee, in cents.
 *
 * @param {Object?} settings the Gold settings
 * @param {number} itemTotalInCents the item price in whole cents
 * @returns {number} the saving in whole cents, never less than 0
 */
function goldSavingInCents(settings, itemTotalInCents) {
  if (!isGoldOn(settings)) {
    return 0;
  }
  var saving =
    regularFeeInCents(settings, itemTotalInCents) - goldFeeInCents(settings, itemTotalInCents);
  return saving > 0 ? saving : 0;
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
  goldCustomerCommission: goldCustomerCommission,
  feeInCents: feeInCents,
  regularFeeInCents: regularFeeInCents,
  goldFeeInCents: goldFeeInCents,
  goldSavingInCents: goldSavingInCents,
  canEarnRewards: canEarnRewards,
};
