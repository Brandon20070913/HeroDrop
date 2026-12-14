import configCapeSwapSearch from '../config/configCapeSwapSearch';

/**
 * CapeSwap search words (fix #17 of the "50 fixes" job): nicknames and small typos.
 *
 * Sharetribe's keyword search finds listings that have ANY of the searched words (and "avenger"
 * finds "Avengers"), but it knows no nicknames and forgives no typos. So before a search is
 * sent, the words are widened: a nickname adds its full name ("spidey" also looks for
 * "spider-man"), and a word one or two letters away from a known name adds that name ("marvl"
 * also looks for "marvel"). The visitor's own words stay in the search box and in the search.
 * The lists are in config/configCapeSwapSearch.js.
 */

const MAX_ADDED_WORDS = 8;
const MAX_KEYWORDS_LENGTH = 200;

const normalize = word =>
  word
    .toLowerCase()
    .replace(/[^\p{L}\p{N}-]/gu, '')
    .replace(/^-+|-+$/g, '');

/**
 * How many letters must change to turn one word into the other: a letter put in, taken out,
 * changed, or two side by side swapped. Stops counting above `limit`.
 *
 * @param {string} a
 * @param {string} b
 * @param {number} limit
 * @returns {number} the distance, or limit + 1 when it is larger than limit
 */
export const typoDistance = (a, b, limit = 2) => {
  if (Math.abs(a.length - b.length) > limit) {
    return limit + 1;
  }
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, rows[i - 2][j - 2] + 1);
      }
      row.push(value);
      best = Math.min(best, value);
    }
    if (best > limit) {
      return limit + 1;
    }
    rows.push(row);
  }
  return rows[a.length][b.length];
};

// Short words have too many real neighbours ("logo" and "lego"), so they are left alone
const allowedTypos = word => (word.length >= 7 ? 2 : word.length >= 5 ? 1 : 0);

/**
 * The words the typo check knows: the typo list, the nicknames and their full names, and the
 * universes' names.
 *
 * @param {Object} settings configCapeSwapSearch.js
 * @param {Array<string>} extraNames more names, like the universes in Console
 * @returns {Set<string>}
 */
const knownWordsOf = (settings, extraNames) => {
  const words = new Set();
  const add = text =>
    `${text || ''}`
      .split(/\s+/)
      .map(normalize)
      .filter(Boolean)
      .forEach(w => words.add(w));
  (settings?.typoWords || []).forEach(add);
  Object.entries(settings?.nicknames || {}).forEach(([nick, full]) => {
    add(nick);
    add(full);
  });
  (extraNames || []).forEach(add);
  return words;
};

/**
 * The searched words, widened with nicknames' full names and typo corrections.
 *
 * @param {string} keywords what the visitor searched for
 * @param {Object?} options
 * @param {Object?} options.settings configCapeSwapSearch.js
 * @param {Array<string>?} options.extraNames more known names (the universes in Console)
 * @returns {string} the words to send; the same text when there is nothing to add
 */
export const widenKeywords = (keywords, options = {}) => {
  const { settings = configCapeSwapSearch, extraNames = [] } = options;
  if (typeof keywords !== 'string' || keywords.trim() === '') {
    return keywords;
  }
  const words = keywords
    .split(/\s+/)
    .map(normalize)
    .filter(Boolean);
  const nicknames = Object.fromEntries(
    Object.entries(settings?.nicknames || {}).map(([nick, full]) => [
      nick
        .split(/\s+/)
        .map(normalize)
        .filter(Boolean)
        .join(' '),
      `${full || ''}`,
    ])
  );
  const known = knownWordsOf(settings, extraNames);
  const searched = new Set(words);
  const added = [];
  const addText = text =>
    `${text}`
      .split(/\s+/)
      .map(normalize)
      .filter(w => w && !searched.has(w) && !added.includes(w))
      .forEach(w => added.push(w));

  // Nicknames: single words and phrases of two or three words
  for (let size = 3; size >= 1; size -= 1) {
    for (let i = 0; i + size <= words.length; i += 1) {
      const phrase = words.slice(i, i + size).join(' ');
      if (nicknames[phrase]) {
        addText(nicknames[phrase]);
      }
    }
  }

  // User friction #7: a name written apart, together or with a hyphen ("spider man",
  // "spiderman", "spider-man") finds the other ways of writing it. A hyphenated word always adds
  // its joined form; two words side by side add their joined form when it is a known name.
  const joinedKnown = new Map();
  known.forEach(w => {
    const joined = w.replace(/-/g, '');
    if (!joinedKnown.has(joined) || w.includes('-')) {
      joinedKnown.set(joined, w);
    }
  });
  const isLetters = w => /^[\p{L}-]+$/u.test(w);
  words.forEach(word => {
    if (word.includes('-') && isLetters(word)) {
      addText(word.replace(/-/g, ''));
    }
  });
  for (let i = 0; i + 1 < words.length; i += 1) {
    const a = words[i];
    const b = words[i + 1];
    const joined = `${a}${b}`.replace(/-/g, '');
    const knownName = isLetters(a) && isLetters(b) ? joinedKnown.get(joined) : null;
    if (knownName) {
      addText(joined);
      addText(knownName);
      if (nicknames[joined]) {
        addText(nicknames[joined]);
      }
    }
  }

  // Typos of known words
  words.forEach(word => {
    const allowed = allowedTypos(word);
    if (allowed === 0 || known.has(word) || /^\d+$/.test(word)) {
      return;
    }
    let best = null;
    let bestDistance = allowed + 1;
    known.forEach(candidate => {
      if (candidate.length < 3) {
        return;
      }
      const distance = typoDistance(word, candidate, allowed);
      if (distance > 0 && distance < bestDistance) {
        best = candidate;
        bestDistance = distance;
      }
    });
    if (best) {
      addText(best);
    }
  });

  if (added.length === 0) {
    return keywords;
  }
  const widened = `${keywords.trim()} ${added.slice(0, MAX_ADDED_WORDS).join(' ')}`;
  return widened.length <= MAX_KEYWORDS_LENGTH ? widened : keywords;
};
