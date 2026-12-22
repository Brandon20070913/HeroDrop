/**
 * CapeSwap search filters (RR-12): the two values saved on a listing only so it can be found.
 *
 * - "maker": which maker of the filter's list the seller's own words name. The seller types the
 *   maker in "What is this item?" (saved as itemIdentity.brand); this is read from it.
 * - "gradeTimes10": the grade as a whole number (9.8 is 98).
 *
 * Both follow what the seller typed and are saved together with it, so they can't differ.
 *
 * This file is read by the website and by the server. It is a plain CommonJS file.
 */
const settings = require('../config/configSearchFilters');

const isText = v => typeof v === 'string' && v.trim() !== '';

// "Hot Toys Ltd." -> " hot toys ltd "
const wordsOf = value =>
  ` ${`${value}`
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;

/**
 * Does this top category have a maker at all? (A comic has a publisher.)
 */
const hasMaker = categoryId => !settings.maker.notForCategories.includes(categoryId);

/**
 * The maker of the filter's list that the seller's words name: "Hasbro Marvel Legends" is
 * "hasbro", "NECA" is "other". Null without words, or for a category without makers.
 *
 * @param {string?} brand what the seller typed
 * @param {string?} categoryId the top category
 * @returns {string|null} an id of configSearchFilters.maker.options
 */
const makerOf = (brand, categoryId) => {
  const words = isText(brand) ? wordsOf(brand) : '';
  if (!words.trim() || !hasMaker(categoryId)) {
    return null;
  }
  const found = settings.maker.options.find(option =>
    [option.name, ...(option.alsoWritten || [])].some(
      name => isText(name) && words.includes(wordsOf(name))
    )
  );
  return found ? found.id : settings.maker.otherId;
};

/**
 * The grade as the search saves it: 9.8 is 98, 10 is 100, AFA 85 is 850. 9.75 is 97, so a
 * search for 9.8 and up never shows it. Null when there is no grade.
 *
 * @param {number?} score the number of a grade (scoreNumberOf in capeswapGradesCore.js)
 * @returns {number|null}
 */
const gradeTimes10Of = score =>
  typeof score === 'number' && Number.isFinite(score) && score > 0
    ? Math.floor(score * 10 + 1e-6)
    : null;

module.exports = {
  MAKER_KEY: settings.maker.key,
  GRADE_KEY: settings.grade.key,
  hasMaker,
  makerOf,
  gradeTimes10Of,
};
