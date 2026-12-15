/**
 * CapeSwap new 12 (5): spelling help when a search finds nothing (user friction 6).
 *
 * The words come from the titles of the listings on the site (and the search word lists in
 * config/configCapeSwapSearch.js). A searched word that no listing title has, and that is one
 * letter away from a known word (two letters for words of 7 letters or more), is swapped for
 * that word: "batmn figure" becomes "batman figure". Words of 4 letters or fewer are left alone
 * ("logo" is not "lego"), the same rule as the search's own typo check (fix #17).
 *
 * Shared by the server and the website, so it is a plain CommonJS file.
 */

const MAX_QUERY_WORDS = 8;
const MAX_QUERY_LENGTH = 200;

// The same cleaning as the search's own words (capeswapSearchWords.js)
const normalize = word =>
  `${word || ''}`
    .toLowerCase()
    .replace(/[^\p{L}\p{N}-]/gu, '')
    .replace(/^-+|-+$/g, '');

/**
 * The words of a text, cleaned, in order.
 *
 * @param {string} text
 * @returns {Array<string>}
 */
const wordsOf = text =>
  `${text || ''}`
    .split(/\s+/)
    .map(normalize)
    .filter(Boolean);

/**
 * How many letters must change to turn one word into the other: a letter put in, taken out,
 * changed, or two side by side swapped. Stops counting above `limit`.
 *
 * @param {string} a
 * @param {string} b
 * @param {number} limit
 * @returns {number} the distance, or limit + 1 when it is larger than limit
 */
const typoDistance = (a, b, limit = 2) => {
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

// Short words have too many real neighbours, so they are left alone
const allowedTypos = word => (word.length >= 7 ? 2 : word.length >= 5 ? 1 : 0);
const hasLetter = word => /\p{L}/u.test(word);

/**
 * The known words and how often each is used.
 *
 * @param {Array<string>} titles listing titles
 * @param {Array<string>} extraTexts more texts whose words count as known (word lists)
 * @returns {Map<string, number>}
 */
const buildVocabulary = (titles, extraTexts = []) => {
  const words = new Map();
  const add = (text, weight) =>
    wordsOf(text)
      .filter(w => w.length >= 2)
      .forEach(w => words.set(w, (words.get(w) || 0) + weight));
  (titles || []).forEach(title => add(title, 1));
  (extraTexts || []).forEach(text => add(text, 1));
  return words;
};

/**
 * The closest known word to a word that isn't known, or null.
 *
 * @param {string} word cleaned
 * @param {Map<string, number>} vocabulary
 * @returns {string|null}
 */
const closestWord = (word, vocabulary) => {
  const limit = allowedTypos(word);
  if (limit === 0 || !hasLetter(word) || vocabulary.has(word)) {
    return null;
  }
  let best = null;
  vocabulary.forEach((count, known) => {
    if (known.length < 5 || !hasLetter(known)) {
      return;
    }
    const distance = typoDistance(word, known, limit);
    if (distance > limit) {
      return;
    }
    const better =
      !best ||
      distance < best.distance ||
      (distance === best.distance && count > best.count) ||
      (distance === best.distance && count === best.count && known < best.word);
    if (better) {
      best = { word: known, distance, count };
    }
  });
  return best ? best.word : null;
};

/**
 * What to suggest instead of a search, or null when there is nothing to fix.
 *
 * @param {string} query what was searched
 * @param {Map<string, number>} vocabulary from buildVocabulary
 * @returns {string|null} the search with the misspelled words fixed, e.g. "batman figure"
 */
const spellingSuggestion = (query, vocabulary) => {
  if (typeof query !== 'string' || query.length > MAX_QUERY_LENGTH || !vocabulary) {
    return null;
  }
  const words = wordsOf(query);
  if (words.length === 0 || words.length > MAX_QUERY_WORDS) {
    return null;
  }
  let changed = false;
  const fixed = words.map(word => {
    const closest = closestWord(word, vocabulary);
    if (closest) {
      changed = true;
      return closest;
    }
    return word;
  });
  return changed ? fixed.join(' ') : null;
};

module.exports = {
  MAX_QUERY_LENGTH,
  buildVocabulary,
  closestWord,
  normalize,
  spellingSuggestion,
  typoDistance,
  wordsOf,
};
