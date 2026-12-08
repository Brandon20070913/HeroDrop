/**
 * CapeSwap Exactly this item (AI feature 2): finding an item or set number in a search.
 *
 *   "lego 75192"                    clear: a 5 to 7 digit number is a set or item number
 *   "set 6080", "item no 1234"      clear: the word in front says so
 *   "batman 1989", "pop batman #01" not sure: a year, an issue number or a figure number?
 *                                   The AI reads these, when it is on. Otherwise no toggle.
 *   "under 400", "$1500", "9.8", "1/6 scale"   never: prices, grades, sizes
 *
 * The search then filters on the item number listing field (ITEM_NUMBER_FIELD). That field
 * must exist in Console and be searchable: see CONSOLE-TODO.md. Until it does, nothing shows.
 *
 * This file is read by the website and by the server. It is a plain CommonJS file with
 * simple syntax on purpose: keep it free of imports and of React.
 */

var ITEM_NUMBER_FIELD = 'itemNumber';
var EXACT_PARAM = 'exact';
var MAX_LENGTH = 12;

// Prices ("under 400", "$1500", "between 100 and 200", "400 dollars") come out first
var PRICE_SPANS = [
  /\$\s*\d[\d,]*(\.\d+)?/g,
  /\b(under|over|below|above|less than|more than|up to|upto|max|min|maximum|minimum|between|cheaper than|around|about)\s+\$?\s*\d[\d,]*(\.\d+)?(\s*(and|to|-)\s*\$?\s*\d[\d,]*(\.\d+)?)?/gi,
  /\b\d[\d,]*(\.\d+)?\s*(dollars?|bucks|usd|k)\b/gi,
];
// Grades, sizes, scales, decades and counts are not item numbers
var NOT_NUMBERS = [
  /\b\d+\.\d+\b/g,
  /\b\d+\s*\/\s*\d+\b/g,
  /\b\d+\s*(cm|mm|in|inch|inches|ft|"|''|%|scale|pcs|pieces|pack|piece|years?|yrs?|s)\b/gi,
];

var CLEAR_WORD = /\b(?:set|item|model|ref|sku|catalog|catalogue)\s*(?:#|no\.?|number|num\.?)?\s*#?\s*(\d{3,7})\b/gi;
var NUMBER_WORD = /\b(?:no\.?|number|num\.?)\s*#?\s*(\d{1,7})\b/gi;
var HASH = /#\s*(\d{1,7})\b/g;
var LONG_NUMBER = /\b(\d{5,7})\b/g;
var FOUR_DIGITS = /\b(\d{4})\b/g;

function cleanQuery(text) {
  // A search of only digits can arrive as a number
  var query = (typeof text === 'string' || typeof text === 'number' ? String(text) : '').slice(
    0,
    200
  );
  PRICE_SPANS.concat(NOT_NUMBERS).forEach(function(pattern) {
    query = query.replace(pattern, ' ');
  });
  return query;
}

function addUnique(list, value) {
  if (value && list.indexOf(value) === -1) {
    list.push(value);
  }
}

function eachMatch(pattern, text, fn) {
  var re = new RegExp(pattern.source, pattern.flags);
  var match = re.exec(text);
  while (match) {
    fn(match[1]);
    match = re.exec(text);
  }
}

/**
 * The item or set number a seller or a shopper wrote, written one way: no "#", no spaces,
 * upper case, no leading zeros on a plain number, and no "-1" version ending (LEGO "75192-1").
 *
 * @returns {string} '' when there is none
 */
function normalizeItemNumber(value) {
  var text = (value === null || value === undefined ? '' : String(value))
    .toUpperCase()
    .replace(/^\s*(SET|ITEM|NO\.?|NUMBER)\s*/, '')
    .replace(/[#\s]/g, '');
  if (/^\d{4,7}-\d$/.test(text)) {
    text = text.slice(0, text.indexOf('-'));
  }
  if (/^\d+$/.test(text)) {
    text = text.replace(/^0+(?=\d)/, '');
  }
  return text.length > 0 && text.length <= MAX_LENGTH && /^[A-Z0-9-]+$/.test(text) ? text : '';
}

/**
 * The numbers in a search: { clear: [...], unsure: [...] }, each at most 3.
 */
function findItemNumbers(text) {
  var query = cleanQuery(text);
  var clear = [];
  var unsure = [];
  eachMatch(CLEAR_WORD, query, function(n) {
    addUnique(clear, normalizeItemNumber(n));
  });
  eachMatch(LONG_NUMBER, query, function(n) {
    addUnique(clear, normalizeItemNumber(n));
  });
  eachMatch(NUMBER_WORD, query, function(n) {
    addUnique(unsure, normalizeItemNumber(n));
  });
  eachMatch(HASH, query, function(n) {
    addUnique(unsure, normalizeItemNumber(n));
  });
  eachMatch(FOUR_DIGITS, query, function(n) {
    addUnique(unsure, normalizeItemNumber(n));
  });
  return {
    clear: clear.slice(0, 3),
    unsure: unsure
      .filter(function(n) {
        return clear.indexOf(n) === -1;
      })
      .slice(0, 3),
  };
}

/**
 * The ways a seller may have typed the number, for the search filter (any of them matches).
 */
function itemNumberVariants(number) {
  var n = normalizeItemNumber(number);
  if (!n) {
    return [];
  }
  var variants = [n, '#' + n];
  if (/^\d{4,7}$/.test(n)) {
    variants.push(n + '-1');
  }
  if (/^\d{1,2}$/.test(n)) {
    variants.push(n.length === 1 ? '00' + n : '0' + n);
    if (n.length === 1) {
      variants.push('0' + n);
    }
  }
  return variants;
}

/**
 * Is this listing's item number the number searched for?
 */
function isExactMatch(listingItemNumber, number) {
  var a = normalizeItemNumber(listingItemNumber);
  return !!a && a === normalizeItemNumber(number);
}

/**
 * Does the marketplace have the item number field (Console listing fields)?
 */
function hasItemNumberField(listingFields) {
  return (listingFields || []).some(function(field) {
    return field && field.key === ITEM_NUMBER_FIELD;
  });
}

module.exports = {
  ITEM_NUMBER_FIELD: ITEM_NUMBER_FIELD,
  EXACT_PARAM: EXACT_PARAM,
  normalizeItemNumber: normalizeItemNumber,
  findItemNumbers: findItemNumbers,
  itemNumberVariants: itemNumberVariants,
  isExactMatch: isExactMatch,
  hasItemNumberField: hasItemNumberField,
};
