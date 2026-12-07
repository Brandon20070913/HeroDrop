/**
 * CapeSwap Translate this listing (AI feature 15): the languages, and the check every
 * translation must pass.
 *
 * Listings on CapeSwap are written in English. The site has no language switcher, so the
 * visitor's language is their browser's. The Translate button shows when that is one of the
 * languages below.
 *
 * A translation must keep every number (item and set numbers, grades, sizes, prices, years)
 * and every @name exactly as written, and may not grow far beyond the original. A field that
 * fails is not shown: the original stays.
 *
 * This file is read by the website and by the server. It is a plain CommonJS file with
 * simple syntax on purpose: keep it free of imports and of React.
 */

var SOURCE_LANGUAGE = 'en';

// Language code: its name in English (for the AI) and in the language itself (for the button)
var LANGUAGES = {
  es: { english: 'Spanish', own: 'español' },
  fr: { english: 'French', own: 'français' },
  de: { english: 'German', own: 'Deutsch' },
  it: { english: 'Italian', own: 'italiano' },
  pt: { english: 'Portuguese', own: 'português' },
  nl: { english: 'Dutch', own: 'Nederlands' },
  sv: { english: 'Swedish', own: 'svenska' },
  da: { english: 'Danish', own: 'dansk' },
  nb: { english: 'Norwegian', own: 'norsk' },
  fi: { english: 'Finnish', own: 'suomi' },
  pl: { english: 'Polish', own: 'polski' },
  cs: { english: 'Czech', own: 'čeština' },
  ro: { english: 'Romanian', own: 'română' },
  hu: { english: 'Hungarian', own: 'magyar' },
  el: { english: 'Greek', own: 'Ελληνικά' },
  tr: { english: 'Turkish', own: 'Türkçe' },
  uk: { english: 'Ukrainian', own: 'українська' },
  ja: { english: 'Japanese', own: '日本語' },
  ko: { english: 'Korean', own: '한국어' },
  zh: { english: 'Chinese (simplified)', own: '中文' },
  vi: { english: 'Vietnamese', own: 'Tiếng Việt' },
  id: { english: 'Indonesian', own: 'Bahasa Indonesia' },
  tl: { english: 'Filipino', own: 'Filipino' },
  hi: { english: 'Hindi', own: 'हिन्दी' },
};

var ALIASES = { no: 'nb', nn: 'nb', fil: 'tl' };

/**
 * The language code for a browser language ("es-MX" -> "es"), or null when it is English or
 * one this feature doesn't offer.
 */
function languageCode(value) {
  var primary = String(value || '')
    .toLowerCase()
    .split(/[-_]/)[0];
  var code = ALIASES[primary] || primary;
  return code !== SOURCE_LANGUAGE && LANGUAGES[code] ? code : null;
}

/**
 * The visitor's language from the browser's list (the first one this feature knows), or null
 * when the first is English.
 */
function visitorLanguage(browserLanguages) {
  var list = browserLanguages || [];
  for (var i = 0; i < list.length; i += 1) {
    var primary = String(list[i] || '')
      .toLowerCase()
      .split(/[-_]/)[0];
    if (primary === SOURCE_LANGUAGE) {
      return null;
    }
    var code = languageCode(list[i]);
    if (code) {
      return code;
    }
  }
  return null;
}

function tokensToKeep(text) {
  var source = String(text || '');
  var numbers = source.match(/\d+/g) || [];
  var names = source.match(/@[A-Za-z0-9_.-]+/g) || [];
  return numbers.concat(names);
}

function countOf(list, value) {
  var n = 0;
  for (var i = 0; i < list.length; i += 1) {
    if (list[i] === value) {
      n += 1;
    }
  }
  return n;
}

/**
 * Does the translation keep every number and @name of the original, and add none?
 */
function keepsNumbersAndNames(original, translated) {
  var before = tokensToKeep(original);
  var after = tokensToKeep(translated);
  if (before.length !== after.length) {
    return false;
  }
  for (var i = 0; i < before.length; i += 1) {
    if (countOf(before, before[i]) !== countOf(after, before[i])) {
      return false;
    }
  }
  return true;
}

/**
 * The translation, cleaned, or null when it fails the check.
 */
function checkTranslation(original, translated) {
  if (typeof original !== 'string' || !original.trim()) {
    return null;
  }
  if (typeof translated !== 'string') {
    return null;
  }
  var text = translated.trim();
  if (!text || text.length > original.length * 3 + 40) {
    return null;
  }
  return keepsNumbersAndNames(original, text) ? text : null;
}

module.exports = {
  SOURCE_LANGUAGE: SOURCE_LANGUAGE,
  LANGUAGES: LANGUAGES,
  languageCode: languageCode,
  visitorLanguage: visitorLanguage,
  keepsNumbersAndNames: keepsNumbersAndNames,
  checkTranslation: checkTranslation,
};
