/**
 * HeroDrop grand opening offer: the rules and the math.
 *
 * This file is read by the website (through util/heroDropPromo.js) and by the server
 * (through server/api-util/heroDropPromo.js), so both always get the same answers.
 * The settings themselves are in config/heroDropPromo.js.
 *
 * It is written as a plain "module.exports" file with simple syntax on purpose: that is the
 * form the server can read without a build step. Keep it free of imports and of React.
 */

// The end date must be typed as 'YYYY-MM-DD', for example '2027-07-31'.
var END_DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The calendar day of a moment in one fixed time zone, as 'YYYY-MM-DD'.
 *
 * The answer does not depend on the clock settings of the machine that asks,
 * so the server and every visitor's browser get the same day.
 *
 * @param {Date} date the moment to look at
 * @param {string?} timeZone a time zone name such as 'America/Los_Angeles'. Defaults to UTC.
 * @returns {string} for example '2027-07-31'
 */
function dayInTimeZone(date, timeZone) {
  try {
    var parts = new Intl.DateTimeFormat('en-US', {
      // Never leave this empty: without a time zone the machine's own clock would be used.
      timeZone: timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    var part = function(type) {
      return parts.find(function(p) {
        return p.type === type;
      }).value;
    };
    return part('year') + '-' + part('month') + '-' + part('day');
  } catch (e) {
    // Unknown time zone name: use the UTC day, which is also the same everywhere.
    return date.toISOString().slice(0, 10);
  }
}

/**
 * The offer's last day, or null when the settings have none that can be read.
 *
 * @param {Object?} settings the offer settings
 * @returns {string|null} 'YYYY-MM-DD' or null
 */
function readEndDate(settings) {
  var raw = settings && typeof settings.endDate === 'string' ? settings.endDate.trim() : '';
  return END_DATE_FORMAT.test(raw) ? raw : null;
}

/**
 * Are the settings complete enough to run an offer at all?
 * A missing or unreadable value keeps the offer off, so a typing mistake never gives money away.
 *
 * @param {Object?} settings the offer settings
 * @returns {boolean}
 */
function hasCompleteSettings(settings) {
  if (!settings || settings.on !== true) {
    return false;
  }
  var hasCode = typeof settings.code === 'string' && settings.code.trim() !== '';
  var percent = settings.percentOff;
  var hasPercent = typeof percent === 'number' && percent > 0 && percent <= 100;
  var cap = settings.maxDiscountInCents;
  var hasCap = typeof cap === 'number' && Math.floor(cap) === cap && cap > 0;
  return hasCode && hasPercent && hasCap && readEndDate(settings) !== null;
}

/**
 * Where the offer stands at a given moment.
 *
 * - 'on': the code works and the offer is shown.
 * - 'ended': the last day is over.
 * - 'off': the switch is off, or a setting is missing or cannot be read.
 *
 * "Today" is the day in the offer's own time zone.
 *
 * @param {Object?} settings the offer settings
 * @param {Date?} now the moment to check. Defaults to the current time
 * @returns {'on'|'ended'|'off'}
 */
function promoState(settings, now) {
  if (!hasCompleteSettings(settings)) {
    return 'off';
  }
  var today = dayInTimeZone(now || new Date(), settings.timeZone);
  // Both are 'YYYY-MM-DD', so comparing the text compares the dates.
  return today <= readEndDate(settings) ? 'on' : 'ended';
}

/**
 * @param {Object?} settings the offer settings
 * @param {Date?} now the moment to check. Defaults to the current time
 * @returns {boolean} true while the code works and the offer is shown
 */
function isPromoOn(settings, now) {
  return promoState(settings, now) === 'on';
}

/**
 * A typed code without the spaces around it and in capital letters.
 *
 * @param {*} input what the buyer typed
 * @returns {string} '' when nothing usable was typed
 */
function normalizeCode(input) {
  return typeof input === 'string' ? input.trim().toUpperCase() : '';
}

/**
 * Is this the offer's code? Capital letters and spaces around it do not matter.
 *
 * @param {Object?} settings the offer settings
 * @param {*} input what the buyer typed
 * @returns {boolean}
 */
function matchesPromoCode(settings, input) {
  var typed = normalizeCode(input);
  return typed !== '' && !!settings && typed === normalizeCode(settings.code);
}

/**
 * The discount on an item, in cents.
 *
 * It is the offer's percent of the item price, rounded to the nearest cent, and never more
 * than the offer's cap. Shipping is not part of it: hand in the item price only.
 *
 * This does not check the date or the buyer. It only does the math.
 *
 * @param {Object?} settings the offer settings
 * @param {number} itemTotalInCents the item price times the quantity, in cents
 * @returns {number} the discount in whole cents (0 when there is none)
 */
function discountInCents(settings, itemTotalInCents) {
  var isWholeCents =
    typeof itemTotalInCents === 'number' && Math.floor(itemTotalInCents) === itemTotalInCents;
  if (!settings || !isWholeCents || itemTotalInCents <= 0) {
    return 0;
  }
  var percent = settings.percentOff;
  var cap = settings.maxDiscountInCents;
  if (typeof percent !== 'number' || !(percent > 0) || percent > 100) {
    return 0;
  }
  if (typeof cap !== 'number' || !(cap > 0)) {
    return 0;
  }
  var byPercent = Math.round((itemTotalInCents * percent) / 100);
  return Math.max(0, Math.min(byPercent, Math.floor(cap), itemTotalInCents));
}

/**
 * A short text that names this one offer (its code and last day).
 * The browser stores it to remember that a visitor closed the bar or copied the code,
 * so a later, different offer starts fresh.
 *
 * @param {Object?} settings the offer settings
 * @returns {string} for example 'GRANDOPENING|2027-07-31'
 */
function promoKey(settings) {
  return normalizeCode(settings && settings.code) + '|' + (readEndDate(settings) || '');
}

module.exports = {
  dayInTimeZone: dayInTimeZone,
  readEndDate: readEndDate,
  promoState: promoState,
  isPromoOn: isPromoOn,
  normalizeCode: normalizeCode,
  matchesPromoCode: matchesPromoCode,
  discountInCents: discountInCents,
  promoKey: promoKey,
};
