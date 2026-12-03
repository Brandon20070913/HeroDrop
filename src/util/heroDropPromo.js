import configHeroDrop from '../config/configHeroDrop';

// The end date must be typed as 'YYYY-MM-DD', for example '2027-01-15'.
const END_DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The calendar day of a moment in one fixed time zone, as 'YYYY-MM-DD'.
 *
 * The answer does not depend on the clock settings of the machine that asks,
 * so the server and every visitor's browser get the same day.
 *
 * @param {Date} date the moment to look at
 * @param {string?} timeZone a time zone name such as 'America/Los_Angeles'. Defaults to UTC.
 * @returns {string} for example '2027-01-15'
 */
export const dayInTimeZone = (date, timeZone) => {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      // Never leave this empty: without a time zone the machine's own clock would be used.
      timeZone: timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const part = type => parts.find(p => p.type === type).value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  } catch (e) {
    // Unknown time zone name: use the UTC day, which is also the same everywhere.
    return date.toISOString().slice(0, 10);
  }
};

/**
 * Is the grand opening promo showing right now?
 *
 * It shows when the switch in configHeroDrop.js is on and today is not after the end date.
 * "Today" is the day in the promo's own time zone, so the server-rendered page
 * and the page in the browser always agree.
 *
 * @param {Object?} config HeroDrop settings. Defaults to configHeroDrop.js
 * @param {Date?} now the moment to check. Defaults to the current time
 * @returns {boolean} true when the announcement bar and promo notes should show
 */
export const isGrandOpeningPromoOn = (config = configHeroDrop, now = new Date()) => {
  const { grandOpeningPromo, grandOpeningEndDate, grandOpeningTimeZone } = config || {};

  if (grandOpeningPromo !== true) {
    return false;
  }

  const endDate = typeof grandOpeningEndDate === 'string' ? grandOpeningEndDate.trim() : '';
  if (endDate === '') {
    // No end date: the promo shows until the switch is turned off.
    return true;
  }
  if (!END_DATE_FORMAT.test(endDate)) {
    // The date cannot be read, so nobody can tell whether the promo is over. Keep it hidden.
    return false;
  }

  // Both are 'YYYY-MM-DD', so comparing the text compares the dates.
  return dayInTimeZone(now, grandOpeningTimeZone) <= endDate;
};
