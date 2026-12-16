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

// Unicode "first strong isolate" and "pop directional isolate": invisible marks around a line so
// it is laid out in the direction of its own first letter.
const FIRST_STRONG_ISOLATE = '\u2068';
const POP_DIRECTIONAL_ISOLATE = '\u2069';

/**
 * Whether a message has words a reader sees in a left-to-right script (English and other Latin
 * letters), leaving out ICU argument names, plural and select keywords, and rich-text tags.
 * "{title}, {price}" has none; "{count, plural, one {# photo} other {# photos}}" has.
 *
 * @param {string} message
 * @returns {boolean}
 */
const hasLeftToRightWords = message =>
  /[A-Za-z\u00C0-\u024F]{2,}/.test(
    String(message)
      .replace(/\{\s*[\w.-]+\s*,\s*(plural|select|selectordinal)\s*,/g, '{')
      .replace(/(^|[\s{}])(=\d+|zero|one|two|few|many|other|offset:\d+)\s*\{/g, '$1{')
      .replace(/\{\s*[\w.-]+\s*(,\s*(number|date|time)\s*(,[^{}]*)?)?\}/g, ' ')
      .replace(/<\/?[\w-]+>/g, ' ')
  );

/**
 * Where a message's filled-in values are: "{name}", "{amount, number}", "{when, date}" and the
 * like, also inside plural and select choices, but never a choice's own wording ("one {hour}").
 * Follows the ICU message format react-intl reads, quoting with ' included.
 *
 * @param {string} message
 * @returns {Array<Array<number>>} [start, end] of each value, in order
 */
const filledInValues = message => {
  const spans = [];
  const n = message.length;
  let i = 0;
  const skipSpace = () => {
    while (i < n && /\s/.test(message[i])) {
      i++;
    }
  };
  // A quote: '' is an apostrophe; ' before a special character starts quoted text up to the next '
  const skipQuote = () => {
    const next = message[i + 1];
    if (next === "'") {
      i += 2;
    } else if ('{}#<|'.includes(next || ' ')) {
      const close = message.indexOf("'", i + 1);
      i = close < 0 ? n : close + 1;
    } else {
      i++;
    }
  };
  // Reads text up to the "}" that ends it (a choice's wording) or the end
  const readText = () => {
    while (i < n && message[i] !== '}') {
      if (message[i] === "'") {
        skipQuote();
      } else if (message[i] === '{') {
        readValue();
      } else {
        i++;
      }
    }
  };
  const readValue = () => {
    const start = i;
    const head = /^\{\s*[\w.-]+\s*(?:,\s*(\w+)\s*,?)?/.exec(message.slice(i));
    const kind = head && head[1];
    if (!head) {
      i++;
    } else if (kind === 'plural' || kind === 'select' || kind === 'selectordinal') {
      i += head[0].length;
      for (skipSpace(); i < n && message[i] !== '}'; skipSpace()) {
        const word = /^[^\s{}]+/.exec(message.slice(i));
        i += word ? word[0].length : 0;
        if (!(word && word[0].startsWith('offset:'))) {
          skipSpace();
          if (message[i] !== '{') {
            return;
          }
          i++;
          readText();
          i++;
        }
      }
      i++;
    } else {
      const close = message.indexOf('}', i);
      i = close < 0 ? n : close + 1;
      if (close >= 0) {
        spans.push([start, i]);
      }
    }
  };
  while (i < n) {
    readText();
    i++;
  }
  return spans;
};

/**
 * A line that stays in English, made to read left to right on a right-to-left page: the whole line
 * in isolate marks, and each filled-in value too ("Ends {date}." gets an Arabic date that should
 * read as Arabic, not be split by the English around it).
 *
 * @param {string} message
 * @returns {string}
 */
const isolatedLine = message => {
  let line = '';
  let from = 0;
  filledInValues(message).forEach(([start, end]) => {
    line += `${message.slice(from, start)}${FIRST_STRONG_ISOLATE}${message.slice(
      start,
      end
    )}${POP_DIRECTIONAL_ISOLATE}`;
    from = end;
  });
  return `${FIRST_STRONG_ISOLATE}${line}${message.slice(from)}${POP_DIRECTIONAL_ISOLATE}`;
};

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
 * New 12 (7): on a right-to-left page (Arabic), a line that stays in English (rule, offer and
 * Guarantee wording, a Console text changed after the translation) is wrapped in invisible
 * isolate marks (isolatedLine), so it reads left to right with its period at the end instead of
 * the start. Translated lines and lines with no words (prices, "{title}") are left as they are.
 *
 * @param {Object} english en.json
 * @param {Object} hosted Console texts
 * @param {Object?} files { stock, own } as loaded by src/util/capeswapLanguages.js
 * @param {Object?} options
 * @param {boolean?} options.rightToLeft the picked language is written right to left
 * @returns {Object} the messages for react-intl
 */
const languageMessages = (english, hosted, files, options = {}) => {
  const stock = files?.stock || {};
  const own = files?.own?.messages || {};
  const consoleWords = files?.own?.console || {};
  const merged = { ...english, ...stock, ...own };
  const translatedKeys = new Set([...Object.keys(stock), ...Object.keys(own)]);
  Object.entries(hosted || {}).forEach(([key, value]) => {
    if (english[key] === value && key in merged) {
      return;
    }
    const translated = consoleWords[key];
    const useTranslation =
      Array.isArray(translated) && translated[0] === value && typeof translated[1] === 'string';
    merged[key] = useTranslation ? translated[1] : value;
    if (useTranslation) {
      translatedKeys.add(key);
    } else {
      translatedKeys.delete(key);
    }
  });
  if (options.rightToLeft) {
    Object.keys(merged).forEach(key => {
      const value = merged[key];
      if (!translatedKeys.has(key) && typeof value === 'string' && hasLeftToRightWords(value)) {
        merged[key] = isolatedLine(value);
      }
    });
  }
  return merged;
};

/**
 * One period at the end of a sentence. Some languages end a date with its own period (Russian
 * "31 июля 2027 г.", German "28. Jan.", French "28 janv."), so "Ends {date}." would show two.
 * A filled-in value that ends with one period, placed right before the line's own period, gives
 * its period to the sentence. Only when every place the value goes is followed by a period, so a
 * date in the middle of a sentence keeps its mark. Values that are not text, and ones ending in
 * "..", are left alone.
 *
 * @param {string} message the line, as the page has it
 * @param {Object} values the filled-in values
 * @returns {Object} the same values, or a copy with those periods dropped
 */
const valuesForOnePeriod = (message, values) => {
  if (typeof message !== 'string' || !values || typeof values !== 'object') {
    return values;
  }
  let changed = null;
  Object.keys(values).forEach(name => {
    const value = values[name];
    if (typeof value !== 'string' || !/[^.]\.$/.test(value)) {
      return;
    }
    const places = message.split(`{${name}}`).length - 1;
    const beforePeriod = message.split(`{${name}}.`).length - 1;
    if (places > 0 && places === beforePeriod) {
      changed = changed || { ...values };
      changed[name] = value.slice(0, -1);
    }
  });
  return changed || values;
};

/**
 * The page's react-intl object with valuesForOnePeriod in its formatMessage (FormattedMessage
 * and useIntl().formatMessage both use it). Everything else stays as it was.
 *
 * @param {Object} intl
 * @returns {Object}
 */
const withOnePeriod = intl => {
  const formatMessage = (descriptor, values, ...rest) => {
    const message = intl.messages?.[descriptor?.id] ?? descriptor?.defaultMessage;
    return intl.formatMessage(descriptor, valuesForOnePeriod(message, values), ...rest);
  };
  return { ...intl, formatMessage, $t: formatMessage };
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
  FIRST_STRONG_ISOLATE,
  POP_DIRECTIONAL_ISOLATE,
  hasLeftToRightWords,
  isolatedLine,
  valuesForOnePeriod,
  withOnePeriod,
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
