/**
 * CapeSwap Condition in 3 taps (feature 5) and What's in the box (feature 6): the answers a
 * seller gives, where they are saved and how they read. Pure, so it can be tested.
 *
 * Saved in the listing's public data, so they can become search filters ("Sealed",
 * "Complete") once matching listing fields are added in Console:
 *   box: 'sealed' | 'opened' | 'no-box'
 *   contents: 'complete' | 'missing' | 'not-sure'
 *   flaws: 'none' | 'minor' | 'noticeable'
 *   conditionNote: the one or two sentence condition line
 *   boxContents: { itemKey, items: [{ name, count, have }], confirmedAt }
 */

import configFirsts from '../config/configFirsts';

export const BOX = ['sealed', 'opened', 'no-box'];
export const CONTENTS = ['complete', 'missing', 'not-sure'];
export const FLAWS = ['none', 'minor', 'noticeable'];
export const CONDITION_KEYS = ['box', 'contents', 'flaws', 'conditionNote'];

/**
 * Do items in this listing's category come in a box? Not in the categories listed in
 * configFirsts.js, noBoxCategories (comics). Then Box and the Box Condition Map are neither
 * asked nor shown; a saved answer is kept.
 *
 * @param {Object?} publicData the listing's public data (its top category, categoryLevel1)
 * @param {Array<string>?} noBoxCategories defaults to configFirsts.noBoxCategories
 * @returns {boolean}
 */
export const categoryHasBox = (publicData, noBoxCategories = configFirsts.noBoxCategories) => {
  const category = publicData?.categoryLevel1;
  return !(
    typeof category === 'string' &&
    Array.isArray(noBoxCategories) &&
    noBoxCategories.includes(category)
  );
};

/**
 * The condition option that matches the answers. A graded item stays graded (older listings
 * only: with the five grades on, "graded" is no longer an option). Answers null when the
 * marketplace has no such option.
 *
 * The five grades: sealed is New / Sealed; complete with no flaws is Like New; complete with
 * minor flaws is Very Good; something missing is Fair; everything else is Good. Before
 * Console has Very Good and Fair, those answers fall back to Good.
 *
 * @param {Object} answers { box, contents, flaws }
 * @param {string?} current the condition chosen now
 * @param {Array} options the condition field's enumOptions
 * @returns {string|null}
 */
export const conditionFromAnswers = (answers, current, options = []) => {
  const has = option => options.some(o => `${o.option}` === option);
  if (current === 'graded' && has('graded')) {
    return 'graded';
  }
  const { box, contents, flaws } = answers || {};
  const wanted =
    box === 'sealed'
      ? ['new-sealed']
      : contents === 'complete' && flaws === 'none'
      ? ['like-new']
      : contents === 'complete' && flaws === 'minor'
      ? ['very-good', 'good']
      : contents === 'missing'
      ? ['fair', 'good']
      : ['good'];
  return wanted.find(has) || null;
};

/**
 * A plain condition line from the answers alone, for when the AI is off or fails.
 *
 * @param {Object} answers
 * @param {string} note
 * @param {Object} intl
 */
export const plainConditionLine = (answers, note, intl) => {
  const { box, contents, flaws } = answers || {};
  // An item without a box (comics) has no box answer: the line starts with the contents
  const parts = [
    ...(BOX.includes(box)
      ? [intl.formatMessage({ id: `HeroDrop.condition.plain.box.${box}` })]
      : []),
    intl.formatMessage({ id: `HeroDrop.condition.plain.contents.${contents}` }),
    intl.formatMessage({ id: `HeroDrop.condition.plain.flaws.${flaws}` }),
  ];
  const cleanNote = `${note || ''}`.trim().replace(/\s+/g, ' ');
  const line = parts.join(' ');
  return cleanNote ? `${line} ${cleanNote.replace(/[.!]?$/, '.')}` : line;
};

/**
 * "Missing: 2 hands, 1 stand" or null when nothing is missing.
 *
 * @param {Array} items [{ name, count, have }]
 * @returns {string|null} the missing items as text
 */
export const missingText = items => {
  const missing = (items || []).filter(i => i && i.have === false);
  if (missing.length === 0) {
    return null;
  }
  return missing.map(i => `${i.count > 0 ? i.count : 1} ${i.name}`).join(', ');
};
