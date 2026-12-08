/**
 * CapeSwap 20 Firsts, Batch 2 (proof): the rules, with nothing that needs a browser, so the
 * website, the server and the tests share them.
 *
 * - Sticker & Seal Check (5): is the listing's brand one that puts a sticker or seal on its
 *   boxes, and which tip goes with it.
 * - Edition Number Guard (6): reading the edition number and size, and whether two listings
 *   look like the same numbered piece.
 *
 * It is a plain "module.exports" file with no imports, like capeswapFirstsCore.js, so the
 * server can read it without a build step.
 */

// ================ Names ================ //

/**
 * A name made easy to compare: lower case, letters and digits only. "Good Smile Company",
 * "good-smile-company" and "GoodSmile Company" all become "goodsmilecompany".
 *
 * @param {string} name
 * @returns {string}
 */
const comparableName = name =>
  `${name || ''}`
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

// ================ Sticker & Seal Check (5) ================ //

/**
 * The entry of the sticker brand list that matches the listing's brand, or null.
 *
 * The brand is a Console field: the listing saves its option ID (like "hot-toys"), and the
 * option has a label (like "Hot Toys"). Either one may match a name on the list.
 *
 * @param {Array<string>} brandNames the listing's brand option ID and its label
 * @param {Array<{ name: string, tip?: string }>} stickerBrands from configFirsts.js
 * @returns {{ name: string, tip: string|null }|null}
 */
const stickerBrandOf = (brandNames, stickerBrands) => {
  const names = (Array.isArray(brandNames) ? brandNames : [brandNames])
    .map(comparableName)
    .filter(Boolean);
  if (names.length === 0) {
    return null;
  }
  const entry = (stickerBrands || []).find(b => names.includes(comparableName(b?.name)));
  if (!entry) {
    return null;
  }
  const tip = typeof entry.tip === 'string' && entry.tip.trim() !== '' ? entry.tip.trim() : null;
  return { name: entry.name, tip };
};

// ================ Edition Number Guard (6) ================ //

const isWholeNumber = n => typeof n === 'number' && Number.isInteger(n) && n > 0;

/**
 * The listing's edition, like 123 of 1,000. Null unless both numbers are there and the number
 * is not larger than the size.
 *
 * @param {Object} publicData the listing's public data
 * @returns {{ number: number, size: number }|null}
 */
const editionOf = publicData => {
  const number = publicData?.editionNumber;
  const size = publicData?.editionSize;
  return isWholeNumber(number) && isWholeNumber(size) && number <= size ? { number, size } : null;
};

/**
 * What the seller typed in the two boxes, checked.
 *
 * @param {string|number} numberText
 * @param {string|number} sizeText
 * @param {number} maxSize the largest edition size accepted
 * @returns {{ ok: true, edition: { number, size }|null } | { ok: false, error: string }}
 *   error: 'whole-number', 'both', 'too-large' (number larger than the size) or 'size-too-large'
 */
const checkEditionInput = (numberText, sizeText, maxSize = 1000000) => {
  const read = value => {
    const text = `${value == null ? '' : value}`.replace(/[,\s]/g, '');
    if (text === '') {
      return null;
    }
    return /^\d+$/.test(text) ? Number(text) : NaN;
  };
  const number = read(numberText);
  const size = read(sizeText);
  if (number === null && size === null) {
    return { ok: true, edition: null };
  }
  if (Number.isNaN(number) || Number.isNaN(size) || number === 0 || size === 0) {
    return { ok: false, error: 'whole-number' };
  }
  if (number === null || size === null) {
    return { ok: false, error: 'both' };
  }
  if (size > maxSize) {
    return { ok: false, error: 'size-too-large' };
  }
  if (number > size) {
    return { ok: false, error: 'too-large' };
  }
  return { ok: true, edition: { number, size } };
};

/**
 * The words of a title that count when two titles are compared: lower case, without
 * punctuation and without the words that say nothing about which piece it is (by default
 * statue, figure, exclusive, edition and scale). Each word once.
 *
 * @param {string} title
 * @param {Array<string>} ignoredWords
 * @returns {Array<string>}
 */
const titleWords = (
  title,
  ignoredWords = ['statue', 'figure', 'exclusive', 'edition', 'scale']
) => {
  const ignored = new Set(ignoredWords.map(w => `${w}`.toLowerCase()));
  const words = `${title || ''}`
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(w => w && !ignored.has(w));
  return [...new Set(words)];
};

/**
 * How alike two titles are: the share of words they have in common, out of the longer title's
 * words. 1 means the same words, 0 nothing in common.
 *
 * @returns {number} from 0 to 1
 */
const titleLikeness = (titleA, titleB, ignoredWords) => {
  const a = titleWords(titleA, ignoredWords);
  const b = new Set(titleWords(titleB, ignoredWords));
  if (a.length === 0 || b.size === 0) {
    return 0;
  }
  const common = a.filter(w => b.has(w)).length;
  return common / Math.max(a.length, b.size);
};

/**
 * Do two listings look like the same numbered piece? The same edition number and size, the
 * same brand (when both have one), and alike titles (at least `minLikeness` of the words).
 *
 * @param {Object} a { title, publicData }
 * @param {Object} b { title, publicData }
 * @param {Object} rules { minLikeness: 0.6, ignoredWords }
 * @returns {boolean}
 */
const isSameEdition = (a, b, { minLikeness = 0.6, ignoredWords } = {}) => {
  const editionA = editionOf(a?.publicData);
  const editionB = editionOf(b?.publicData);
  if (!editionA || !editionB) {
    return false;
  }
  if (editionA.number !== editionB.number || editionA.size !== editionB.size) {
    return false;
  }
  const brandA = comparableName(a.publicData?.brand);
  const brandB = comparableName(b.publicData?.brand);
  if (brandA && brandB && brandA !== brandB) {
    return false;
  }
  return titleLikeness(a.title, b.title, ignoredWords) >= minLikeness;
};

/**
 * A short key for the edition, so a saved check is used only for the same numbers.
 */
const editionKeyOf = edition => (edition ? `${edition.number}/${edition.size}` : null);

module.exports = {
  comparableName,
  stickerBrandOf,
  editionOf,
  checkEditionInput,
  titleWords,
  titleLikeness,
  isSameEdition,
  editionKeyOf,
};
