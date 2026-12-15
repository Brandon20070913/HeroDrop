/**
 * CapeSwap 20 Firsts: the rules, with nothing that needs a browser, so the website, the server
 * and the tests share them.
 *
 * - Retail Check (3): how a price compares with the retail price.
 * - In-Hand Promise (8): the words that mean "not in hand yet", and the ship-by date.
 * - Delivery Heads-Up (9): the box line in both units, and its tags.
 * - Box Condition Map (1): checking the dots a seller placed.
 *
 * It is a plain "module.exports" file with no imports, like capeswapPhotoCore.js, so the server
 * can read it without a build step. Money is always in whole cents.
 */

// ================ Retail Check (3) ================ //

/**
 * How the price compares with the retail price.
 *
 * @param {number} priceCents the listing's price, in cents
 * @param {number} retailCents the original retail price, in cents
 * @param {number} aboutPercent within this many percent either way it is "about" retail
 * @returns {{ kind: 'above'|'below'|'about', percent: number }|null} null without both prices
 */
const retailCompare = (priceCents, retailCents, aboutPercent = 2) => {
  const isCents = n => typeof n === 'number' && Number.isFinite(n) && n > 0;
  if (!isCents(priceCents) || !isCents(retailCents)) {
    return null;
  }
  const difference = priceCents - retailCents;
  const exactPercent = (Math.abs(difference) / retailCents) * 100;
  if (exactPercent <= aboutPercent) {
    return { kind: 'about', percent: 0 };
  }
  return {
    kind: difference > 0 ? 'above' : 'below',
    percent: Math.round(exactPercent),
  };
};

/**
 * Retail Check (3): does the second line ("This one is 15% above retail.") show? Not for an
 * item released more than maxYearsAgo years ago, and not when the price is more than maxPercent
 * above retail: a percent against a decades-old price says nothing useful. Then only the first
 * line shows: "Released at $1.50 in 1991."
 *
 * @param {Object?} compare what retailCompare() answered
 * @param {number|string?} releaseYear the release year the seller gave, if any
 * @param {Object} rules { maxYearsAgo: 5, maxPercent: 300, thisYear: 2026 }
 * @returns {boolean}
 */
const showsRetailPercent = (compare, releaseYear, rules = {}) => {
  if (!compare) {
    return false;
  }
  const { maxYearsAgo, maxPercent, thisYear } = rules;
  const hasYear = /^\d{4}$/.test(`${releaseYear == null ? '' : releaseYear}`.trim());
  if (
    hasYear &&
    Number.isInteger(maxYearsAgo) &&
    Number.isInteger(thisYear) &&
    thisYear - Number(releaseYear) > maxYearsAgo
  ) {
    return false;
  }
  if (compare.kind === 'above' && Number.isFinite(maxPercent) && compare.percent > maxPercent) {
    return false;
  }
  return true;
};

// ================ In-Hand Promise (8) ================ //

const escapeForPattern = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A pattern that finds the words, upper or lower case, with or without a hyphen or space
 * between their parts ("pre-order", "preorder", "pre order").
 */
const preorderPattern = words => {
  // "pre-order" becomes pre[\s-]?order, which also finds "preorder" and "pre order". The end
  // is left open, so "preorders" and "pre-ordered" are found too.
  const parts = (words || [])
    .map(w => `${w}`.trim().toLowerCase())
    .filter(Boolean)
    .map(w =>
      escapeForPattern(w)
        .replace(/-/g, '[\\s-]?')
        .replace(/\s+/g, '\\s+')
    );
  return parts.length > 0 ? new RegExp(`(^|[^a-z0-9])(${parts.join('|')})`, 'i') : null;
};

/**
 * The first "not in hand" word in a title or description, or null.
 *
 * @param {string} text
 * @param {Array<string>} words from configFirsts.preorderWords
 * @returns {string|null} the words as found in the text
 */
const findPreorderWords = (text, words) => {
  const pattern = preorderPattern(words);
  if (!pattern || typeof text !== 'string' || !text) {
    return null;
  }
  const match = text.match(pattern);
  return match ? match[2] : null;
};

const pad = n => `${n}`.padStart(2, '0');

// A calendar day as a Date at midnight UTC (only the year, month and day count)
const dayUtc = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const keyOf = date =>
  `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
const addDays = (date, n) => new Date(date.getTime() + n * 24 * 60 * 60 * 1000);

// The nth weekday (0 = Sunday) of a month; n = -1 for the last one
const nthWeekday = (year, month, weekday, n) => {
  if (n > 0) {
    const first = dayUtc(year, month, 1);
    const offset = (weekday - first.getUTCDay() + 7) % 7;
    return dayUtc(year, month, 1 + offset + (n - 1) * 7);
  }
  const last = dayUtc(year, month + 1, 0);
  const offset = (last.getUTCDay() - weekday + 7) % 7;
  return addDays(last, -offset);
};

// A fixed-date holiday on a weekend is observed on the Friday before or the Monday after
const observed = date => {
  const day = date.getUTCDay();
  return day === 6 ? addDays(date, -1) : day === 0 ? addDays(date, 1) : date;
};

/**
 * The US federal holidays of a year, as observed (the days federal offices close), as
 * "YYYY-MM-DD". New Year's Day of the next year can be observed on December 31.
 *
 * @param {number} year
 * @returns {Set<string>}
 */
const usFederalHolidays = year => {
  const days = [
    observed(dayUtc(year, 1, 1)), // New Year's Day
    nthWeekday(year, 1, 1, 3), // Martin Luther King Jr. Day
    nthWeekday(year, 2, 1, 3), // Washington's Birthday
    nthWeekday(year, 5, 1, -1), // Memorial Day
    observed(dayUtc(year, 6, 19)), // Juneteenth
    observed(dayUtc(year, 7, 4)), // Independence Day
    nthWeekday(year, 9, 1, 1), // Labor Day
    nthWeekday(year, 10, 1, 2), // Columbus Day
    observed(dayUtc(year, 11, 11)), // Veterans Day
    nthWeekday(year, 11, 4, 4), // Thanksgiving
    observed(dayUtc(year, 12, 25)), // Christmas
    observed(dayUtc(year + 1, 1, 1)), // next New Year's Day, when it falls on Dec 31
  ];
  return new Set(days.map(keyOf).filter(k => k.startsWith(`${year}-`)));
};

const isBusinessDay = date => {
  const weekday = date.getUTCDay();
  if (weekday === 0 || weekday === 6) {
    return false;
  }
  return !usFederalHolidays(date.getUTCFullYear()).has(keyOf(date));
};

/**
 * The day that is this many business days after a day (weekends and US federal holidays
 * skipped). The day itself does not count.
 *
 * @param {string} fromDay "YYYY-MM-DD"
 * @param {number} businessDays
 * @returns {string} "YYYY-MM-DD"
 */
const addBusinessDays = (fromDay, businessDays) => {
  const [y, m, d] = fromDay.split('-').map(Number);
  let date = dayUtc(y, m, d);
  let left = businessDays;
  while (left > 0) {
    date = addDays(date, 1);
    if (isBusinessDay(date)) {
      left -= 1;
    }
  }
  return keyOf(date);
};

/**
 * The date and time on the wall clock of a time zone.
 *
 * @param {Date} now
 * @param {string?} timeZone e.g. "America/Los_Angeles"; without one, UTC
 * @returns {{ day: string, minutesIntoDay: number }}
 */
const wallClock = (now, timeZone) => {
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
  } catch (e) {
    return wallClock(now, 'UTC');
  }
  const get = type => Number((parts.find(p => p.type === type) || {}).value);
  return {
    day: `${get('year')}-${pad(get('month'))}-${pad(get('day'))}`,
    minutesIntoDay: (get('hour') % 24) * 60 + get('minute'),
  };
};

/**
 * In-Hand Promise: the ship-by date for an order placed now, in the buyer's time zone, and
 * whether to show the countdown (fewer than `countdownHours` before the date moves).
 *
 * @param {Object} params
 * @param {Date} params.now
 * @param {string?} params.timeZone the buyer's time zone
 * @param {number} params.businessDays
 * @param {number} params.countdownHours
 * @param {string?} params.shipAfterDay "YYYY-MM-DD" when the buyer asked to ship later (12)
 * @returns {{ shipBy: string, minutesLeft: number|null }} minutesLeft only when the countdown shows
 */
const shipByDate = ({ now, timeZone, businessDays, countdownHours, shipAfterDay }) => {
  const { day, minutesIntoDay } = wallClock(now, timeZone);
  const startDay = shipAfterDay && shipAfterDay > day ? shipAfterDay : day;
  const shipBy = addBusinessDays(startDay, businessDays);
  if (startDay !== day) {
    return { shipBy, minutesLeft: null };
  }
  const tomorrow = keyOf(addDays(dayUtc(...day.split('-').map(Number)), 1));
  const movesAtMidnight = addBusinessDays(tomorrow, businessDays) !== shipBy;
  const minutesLeft = 24 * 60 - minutesIntoDay;
  return {
    shipBy,
    minutesLeft: movesAtMidnight && minutesLeft < countdownHours * 60 ? minutesLeft : null,
  };
};

/**
 * Arrival estimate (fix #21 of the "50 fixes" job): the ship-by date for an order placed now,
 * or after the buyer's "Ship after" day, then a few business days in transit. It is for orders
 * inside the United States only, and the site always labels it an estimate.
 *
 * @param {Object} params
 * @param {Date} params.now
 * @param {string?} params.timeZone the buyer's time zone
 * @param {number} params.shipDays business days the seller has to ship
 * @param {number} params.minTransitDays business days in transit, at least
 * @param {number} params.maxTransitDays business days in transit, at most
 * @param {string?} params.shipAfterDay "YYYY-MM-DD" when the buyer asked to ship later (12)
 * @returns {{ shipBy: string, from: string, to: string }} "YYYY-MM-DD" days
 */
const arrivalWindow = ({
  now,
  timeZone,
  shipDays,
  minTransitDays,
  maxTransitDays,
  shipAfterDay,
}) => {
  const { day } = wallClock(now, timeZone);
  const startDay = shipAfterDay && shipAfterDay > day ? shipAfterDay : day;
  const shipBy = addBusinessDays(startDay, shipDays);
  return {
    shipBy,
    from: addBusinessDays(shipBy, minTransitDays),
    to: addBusinessDays(shipBy, maxTransitDays),
  };
};

// ================ Pick Your Arrival (12) ================ //

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A calendar day plus (or minus) some days.
 *
 * @param {string} day "YYYY-MM-DD"
 * @param {number} days
 * @returns {string} "YYYY-MM-DD"
 */
const addCalendarDays = (day, days) => {
  const [y, m, d] = day.split('-').map(Number);
  return keyOf(addDays(dayUtc(y, m, d), days));
};

/**
 * Is this a real calendar day written "YYYY-MM-DD"?
 */
const isCalendarDay = day => {
  if (typeof day !== 'string' || !DAY_PATTERN.test(day)) {
    return false;
  }
  const [y, m, d] = day.split('-').map(Number);
  return keyOf(dayUtc(y, m, d)) === day;
};

/**
 * The days a buyer may pick for "Ship after": from tomorrow to the latest day whose ship-by
 * date (that day + the business days to ship) is still at least `marginDays` before the order
 * process cancels an order that wasn't marked shipped (`cancelDays` after it was placed), and
 * never more than `maxDays` ahead.
 *
 * @param {Object} params
 * @param {string} params.today "YYYY-MM-DD", the buyer's today
 * @param {number} params.maxDays the spec's limit (14)
 * @param {number} params.cancelDays the order process's automatic cancel (14)
 * @param {number} params.marginDays room left before that cancel (1)
 * @param {number} params.businessDays business days to ship (3)
 * @returns {{ first: string, last: string }|null} null when no later day fits
 */
const shipAfterRange = ({ today, maxDays, cancelDays, marginDays, businessDays }) => {
  const first = addCalendarDays(today, 1);
  const shipByLimit = addCalendarDays(today, cancelDays - marginDays);
  let last = addCalendarDays(today, maxDays);
  while (last >= first && addBusinessDays(last, businessDays) > shipByLimit) {
    last = addCalendarDays(last, -1);
  }
  return last >= first ? { first, last } : null;
};

/**
 * May the buyer ask for this "Ship after" day? `today` may be a day off (time zones), so
 * the server passes the range of days the buyer's today can be.
 *
 * @param {string} day "YYYY-MM-DD"
 * @param {Object} rules as shipAfterRange, with `today`
 * @returns {boolean}
 */
const isShipAfterAllowed = (day, rules) => {
  if (!isCalendarDay(day)) {
    return false;
  }
  const range = shipAfterRange(rules);
  return !!range && day >= range.first && day <= range.last;
};

/**
 * "Mon, Dec 21" for a calendar day, in English (the order emails are in English).
 *
 * @param {string} day "YYYY-MM-DD"
 * @returns {string}
 */
const dayLabel = day => {
  const [y, m, d] = day.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dayUtc(y, m, d));
};

// ================ Add a Protector (13) ================ //

const PROTECTOR_LINE_CODE = 'line-item/protector';

/**
 * The protector a listing offers: { type, priceCents }, or null when it offers none or the
 * saved values aren't valid (a type from the list, a price of 1 cent up to maxCents).
 *
 * @param {Object?} publicData the listing's public data (protectorType, protectorPrice)
 * @param {Object} rules { types: Array<string>, maxCents: number } from configFirsts.js
 * @returns {{ type: string, priceCents: number }|null}
 */
const protectorOf = (publicData, { types, maxCents }) => {
  const { protectorType, protectorPrice } = publicData || {};
  const isValid =
    types.includes(protectorType) &&
    Number.isInteger(protectorPrice) &&
    protectorPrice > 0 &&
    protectorPrice <= maxCents;
  return isValid ? { type: protectorType, priceCents: protectorPrice } : null;
};

// ================ Delivery Heads-Up (9) ================ //

const KG_PER_LB = 0.45359237;
const CM_PER_IN = 2.54;

/**
 * The box line's numbers in both units, and its tags.
 *
 * @param {Object} box { weightLb, lengthIn, widthIn, heightIn }
 * @param {number} priceCents the item price, for "Signature needed"
 * @param {Object} rules { liftPounds, liftLongestInches, signatureOverCents }: the signature
 *   rule is the site's shipping rule (configCapeSwapShipping.js), "over" that price
 * @returns {Object|null} null when any of the four numbers is missing
 */
const boxHeadsUp = (box, priceCents, rules) => {
  const { weightLb, lengthIn, widthIn, heightIn } = box || {};
  const ok = n => typeof n === 'number' && Number.isFinite(n) && n > 0;
  if (![weightLb, lengthIn, widthIn, heightIn].every(ok)) {
    return null;
  }
  const sides = [lengthIn, widthIn, heightIn];
  const longest = Math.max(...sides);
  const roundTo1 = n => Math.round(n * 10) / 10;
  return {
    weightLb: roundTo1(weightLb),
    weightKg: roundTo1(weightLb * KG_PER_LB),
    inches: sides.map(roundTo1),
    centimeters: sides.map(s => Math.round(s * CM_PER_IN)),
    twoPersonLift: weightLb >= rules.liftPounds || longest >= rules.liftLongestInches,
    signatureNeeded:
      typeof priceCents === 'number' &&
      typeof rules.signatureOverCents === 'number' &&
      priceCents > rules.signatureOverCents,
  };
};

// ================ Box Condition Map (1) ================ //

const BOX_FACES = ['front', 'side', 'top'];
const BOX_FLAW_TYPES = ['dent', 'crease', 'tear', 'window-scratch', 'sticker', 'fading', 'other'];

/**
 * The dots, checked and tidied before they are saved: known faces and flaw types, places
 * between 0 and 1 (three decimals), a photo number or none, a note of at most `noteMax`
 * characters, and at most `maxDots` dots. Anything else is dropped.
 *
 * @param {Array} flaws
 * @param {Object} limits { maxDots, noteMax, imageCount }
 * @returns {Array<{ face, x, y, type, imageIndex, note }>}
 */
const cleanBoxFlaws = (flaws, { maxDots = 12, noteMax = 60, imageCount = Infinity } = {}) => {
  if (!Array.isArray(flaws)) {
    return [];
  }
  const place = n =>
    typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1
      ? Math.round(n * 1000) / 1000
      : null;
  return flaws
    .map(f => {
      if (!f || !BOX_FACES.includes(f.face) || !BOX_FLAW_TYPES.includes(f.type)) {
        return null;
      }
      const x = place(f.x);
      const y = place(f.y);
      if (x == null || y == null) {
        return null;
      }
      const imageIndex =
        Number.isInteger(f.imageIndex) && f.imageIndex >= 0 && f.imageIndex < imageCount
          ? f.imageIndex
          : null;
      const note = typeof f.note === 'string' ? f.note.trim().slice(0, noteMax) : '';
      return { face: f.face, x, y, type: f.type, imageIndex, note };
    })
    .filter(Boolean)
    .slice(0, maxDots);
};

// The reading order of the dots: front, then side, then top; top to bottom, left to right
const sortBoxFlaws = flaws =>
  [...(flaws || [])].sort(
    (a, b) =>
      BOX_FACES.indexOf(a.face) - BOX_FACES.indexOf(b.face) ||
      Math.round(a.y * 10) - Math.round(b.y * 10) ||
      a.x - b.x
  );

module.exports = {
  retailCompare,
  showsRetailPercent,
  findPreorderWords,
  usFederalHolidays,
  addBusinessDays,
  wallClock,
  shipByDate,
  arrivalWindow,
  addCalendarDays,
  isCalendarDay,
  shipAfterRange,
  isShipAfterAllowed,
  dayLabel,
  PROTECTOR_LINE_CODE,
  protectorOf,
  boxHeadsUp,
  BOX_FACES,
  BOX_FLAW_TYPES,
  cleanBoxFlaws,
  sortBoxFlaws,
};
