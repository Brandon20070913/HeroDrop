/**
 * CapeSwap: the item or set number printed in the seller's photos wins over a number the AI
 * remembers.
 *
 * In December 2026 a LEGO box printed with "76348" (Epic Battle: Avengers: Doomsday, a new set)
 * was listed as "76131 Avengers Compound Battle", an older Avengers set the AI knew. Snap and
 * list now also reports every item or set number it can read in the photos, and these helpers
 * check a title, a description or a number field against that list.
 *
 * A "set number" here is a whole number of 4 to 7 digits that is not a year (1930 to 2039), a
 * price, a size or a count ("846 pcs", "33 cm"). Shorter numbers (a comic's #300, a figure's
 * #01) are left alone: too many other things look like them.
 *
 * This file is read by the website and by the server. It is a plain CommonJS file with
 * simple syntax on purpose: keep it free of imports and of React.
 */

var MAX_PRINTED = 8;

// Prices, sizes, counts and grades come out before numbers are looked for
var NOT_NUMBERS = [
  /\$\s*\d[\d,]*(\.\d+)?/g,
  /\b\d[\d,]*\.\d+\b/g,
  /\b\d+\s*\/\s*\d+\b/g,
  /\b\d[\d,]*\s*(cm|mm|in|inch|inches|ft|"|%|scale|pcs|pieces|piece|pack|years?|yrs?|dollars?|usd)(?![a-z])/gi,
  /\b\d{1,3}(,\d{3})+\b/g,
];
var SET_NUMBER = /\b\d{4,7}\b/g;

/**
 * The same number, written in any way: "76348", " 76348 ", "No. 76348" all give "76348".
 *
 * @param {*} value
 * @returns {string} lower case letters and digits only, or ''
 */
function normalizeNumber(value) {
  if (value == null) {
    return '';
  }
  return String(value)
    .toLowerCase()
    .replace(/^\s*(no\.?|number|set|item|#)\s*/i, '')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 20);
}

function isYear(digits) {
  var n = Number(digits);
  return digits.length === 4 && n >= 1930 && n <= 2039;
}

/**
 * The set numbers a text mentions, each once, in the order they appear.
 *
 * @param {string} text
 * @returns {Array<string>}
 */
function setNumbersIn(text) {
  var rest = typeof text === 'string' ? text : '';
  NOT_NUMBERS.forEach(function(pattern) {
    rest = rest.replace(pattern, ' ');
  });
  var found = [];
  var match;
  SET_NUMBER.lastIndex = 0;
  while ((match = SET_NUMBER.exec(rest)) !== null) {
    var digits = match[0];
    if (!isYear(digits) && found.indexOf(digits) < 0) {
      found.push(digits);
    }
  }
  return found;
}

/**
 * The numbers the AI read in the photos, cleaned: strings, short, each once, at most 8.
 *
 * @param {Array} list
 * @returns {Array<string>} as printed (trimmed)
 */
function cleanPrintedNumbers(list) {
  var seen = [];
  var result = [];
  (Array.isArray(list) ? list : []).forEach(function(item) {
    if (typeof item !== 'string') {
      return;
    }
    var value = item.trim().slice(0, 20);
    var key = normalizeNumber(value);
    if (key.length < 2 || seen.indexOf(key) >= 0 || result.length >= MAX_PRINTED) {
      return;
    }
    seen.push(key);
    result.push(value);
  });
  return result;
}

/**
 * Is this number one of the numbers printed in the photos?
 *
 * @param {*} value
 * @param {Array<string>} printed
 * @returns {boolean}
 */
function isPrinted(value, printed) {
  var key = normalizeNumber(value);
  if (!key) {
    return false;
  }
  return (printed || []).some(function(p) {
    var printedKey = normalizeNumber(p);
    if (printedKey === key) {
      return true;
    }
    // "76348-1" and "76348" are the same set: a short variant ending on a number of 4+ digits
    var shorter = printedKey.length < key.length ? printedKey : key;
    var longer = printedKey.length < key.length ? key : printedKey;
    return (
      shorter.length >= 4 && longer.length - shorter.length <= 2 && longer.indexOf(shorter) === 0
    );
  });
}

/**
 * The set numbers in a text that are not printed in the photos: numbers from memory.
 *
 * @param {string} text
 * @param {Array<string>} printed
 * @returns {Array<string>}
 */
function numbersNotPrinted(text, printed) {
  return setNumbersIn(text).filter(function(n) {
    return !isPrinted(n, printed);
  });
}

module.exports = {
  normalizeNumber: normalizeNumber,
  setNumbersIn: setNumbersIn,
  cleanPrintedNumbers: cleanPrintedNumbers,
  isPrinted: isPrinted,
  numbersNotPrinted: numbersNotPrinted,
};
