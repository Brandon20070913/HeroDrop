/**
 * CapeSwap new 12 (1 and 7): the languages a visitor can pick, for the server and the browser.
 *
 * Plain CommonJS on purpose: server/index.js reads it too, to draw the page in the picked
 * language. The picked language is a cookie, so the server and the browser start from the same
 * words (no flash of English, no mismatch when the browser takes over the page).
 *
 * Each language's name is written in that language, so a visitor finds their own.
 * `intl` is the code the browser's number and date formatting gets.
 */

const LANGUAGE_COOKIE = 'capeswap_language';

// One year. Picking English (or a language that is no longer offered) removes the cookie.
const LANGUAGE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

const LANGUAGES = [
  { code: 'da', name: 'Dansk', intl: 'da' },
  { code: 'de', name: 'Deutsch', intl: 'de' },
  { code: 'es', name: 'Español', intl: 'es' },
  { code: 'fr', name: 'Français', intl: 'fr' },
  { code: 'it', name: 'Italiano', intl: 'it' },
  { code: 'nl', name: 'Nederlands', intl: 'nl' },
  { code: 'no', name: 'Norsk', intl: 'nb' },
  { code: 'pl', name: 'Polski', intl: 'pl' },
  { code: 'pt-BR', name: 'Português (Brasil)', intl: 'pt-BR' },
  { code: 'pt-PT', name: 'Português (Portugal)', intl: 'pt-PT' },
  { code: 'fi', name: 'Suomi', intl: 'fi' },
  { code: 'sv', name: 'Svenska', intl: 'sv' },
  { code: 'tr', name: 'Türkçe', intl: 'tr' },
  { code: 'ru', name: 'Русский', intl: 'ru' },
  { code: 'ar', name: 'العربية', intl: 'ar', rightToLeft: true },
  { code: 'hi', name: 'हिन्दी', intl: 'hi' },
  { code: 'ja', name: '日本語', intl: 'ja' },
  { code: 'ko', name: '한국어', intl: 'ko' },
  { code: 'zh', name: '中文（简体）', intl: 'zh-CN' },
];

const ENGLISH = { code: 'en', name: 'English', intl: 'en' };

/**
 * The languages on offer right now. Right-to-left ones need their own switch (feature 7).
 *
 * @param {Object} switches
 * @param {boolean} switches.languages feature 1
 * @param {boolean} switches.rightToLeft feature 7
 * @returns {Array<Object>} without English; empty while feature 1 is off
 */
const offeredLanguages = ({ languages, rightToLeft } = {}) =>
  languages === true ? LANGUAGES.filter(l => !l.rightToLeft || rightToLeft === true) : [];

/**
 * The language to draw the page in, from the cookie's value.
 *
 * @param {string?} value the cookie
 * @param {Object} switches as offeredLanguages
 * @returns {string|null} a code from LANGUAGES, or null for English
 */
const pickedLanguage = (value, switches) => {
  const text = typeof value === 'string' ? value.trim() : '';
  const found = offeredLanguages(switches).find(l => l.code === text);
  return found ? found.code : null;
};

const languageInfo = code => LANGUAGES.find(l => l.code === code) || null;

const isRightToLeft = code => !!languageInfo(code)?.rightToLeft;

/**
 * "rtl" for a right-to-left language's react-intl locale (Arabic), otherwise "ltr".
 *
 * @param {string?} locale e.g. intl.locale
 */
const directionOfLocale = locale =>
  LANGUAGES.some(l => l.rightToLeft && l.intl === locale) ? 'rtl' : 'ltr';

/**
 * The words for a picked language.
 *
 * Order: English (every key, the fallback) → Sharetribe's own translation of its template words
 * (13 languages) → CapeSwap's translation → Console texts. A Console text replaces the
 * translation only where the owner changed the English in Console: when Console still says
 * what en.json says, the translation is shown. Where the owner's Console wording was translated
 * too, that translation is used only while Console still says exactly the English it was made
 * from, so a later Console change always shows (in English) instead of an old translation.
 *
 * @param {Object} english en.json
 * @param {Object} hosted Console texts
 * @param {Object?} files { stock, own } as loaded by src/util/capeswapLanguages.js
 * @returns {Object} the messages for react-intl
 */
const languageMessages = (english, hosted, files) => {
  const stock = files?.stock || {};
  const own = files?.own?.messages || {};
  const consoleWords = files?.own?.console || {};
  const merged = { ...english, ...stock, ...own };
  Object.entries(hosted || {}).forEach(([key, value]) => {
    if (english[key] === value && key in merged) {
      return;
    }
    const translated = consoleWords[key];
    merged[key] =
      Array.isArray(translated) && translated[0] === value && typeof translated[1] === 'string'
        ? translated[1]
        : value;
  });
  return merged;
};

/**
 * A short fingerprint of an English line, kept next to the translations
 * (src/translations/new12/_english.json) so a later change of the English shows up in a test.
 * FNV-1a, 32 bits, as 8 hex digits.
 *
 * @param {string} text
 * @returns {string}
 */
const englishFingerprint = text => {
  let hash = 0x811c9dc5;
  const value = String(text);
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
};

module.exports = {
  ENGLISH,
  englishFingerprint,
  directionOfLocale,
  LANGUAGES,
  LANGUAGE_COOKIE,
  LANGUAGE_COOKIE_MAX_AGE,
  isRightToLeft,
  languageInfo,
  languageMessages,
  offeredLanguages,
  pickedLanguage,
};
