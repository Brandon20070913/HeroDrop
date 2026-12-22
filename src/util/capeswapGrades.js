/**
 * CapeSwap trust rebuild: the five grades and professional grading, as the pages show them.
 * The rules themselves are in capeswapGradesCore.js (shared with the server); the settings are
 * in src/config/configCapeSwapTrust.js; every word is in en.json under "HeroDrop.grades.".
 */
import trust from '../config/configCapeSwapTrust';
import launchBasics from '../config/configLaunchBasics';
import gradingGuide from '../config/configCapeSwapGradingGuide';
import { FLAWS } from './capeswapCondition';
import {
  GRADES,
  OLD_GRADE_BANDS,
  gradeIndexOf,
  availableGrades,
  gradedFactsOf,
  cleanGradeScore,
  cleanCertNumber,
  compactCertNumber,
  needsFlawsNote,
  isSellFormOrderOn,
  withoutSellFormStepFields,
  gradedUpdateOf,
} from './capeswapGradesCore';

export {
  GRADES,
  gradeIndexOf,
  availableGrades,
  gradedFactsOf,
  isSellFormOrderOn,
  withoutSellFormStepFields,
  gradedUpdateOf,
};

const { fields: FIELDS } = trust;

export const isTrustSwitchOn = name => trust.switches?.[name] === true;

/**
 * CapeSwap trust rebuild (2-3): the grading company's lookup page for a graded listing's
 * certificate, from configCapeSwapTrust.js (certLookup). Null without a company, a number or an
 * address (CBCS, "other").
 *
 * CapeSwap launch basics, Build 2 (certCheckOn): the addresses in configLaunchBasics.js
 * (certCheck.lookup) instead, with the number's spaces and dashes left out.
 *
 * @param {Object?} publicData the listing's public data
 * @param {boolean?} certCheckOn Build 2's switch
 * @returns {{url: string, company: string, needsAccount: boolean}|null}
 */
export const certLookupOf = (publicData, certCheckOn = false) => {
  const facts = gradedFactsOf(publicData);
  const table = certCheckOn ? launchBasics.certCheck?.lookup : trust.certLookup;
  const lookup = facts?.company ? (table || {})[facts.company] : null;
  if (!lookup || !facts.certNumber) {
    return null;
  }
  const number = certCheckOn ? compactCertNumber(facts.certNumber) : facts.certNumber;
  if (!number) {
    return null;
  }
  const category = publicData?.categoryLevel1;
  const pattern = lookup.byCategory?.[category] || lookup.url;
  const fits = !lookup.digitsOnly || /^\d+$/.test(number);
  const url = fits ? pattern.replace('{cert}', encodeURIComponent(number)) : lookup.page || null;
  return url && /^https:\/\//.test(url)
    ? { url, company: facts.company, needsAccount: lookup.needsAccount === true }
    : null;
};

/**
 * CapeSwap trust rebuild (2-3): has the owner checked this listing's certificate number? True
 * only when the listing's metadata (written in Console, never by a seller) holds the same
 * number as the listing.
 *
 * @param {Object?} publicData
 * @param {Object?} metadata the listing's metadata
 * @returns {boolean}
 */
export const isCertVerified = (publicData, metadata) => {
  const facts = gradedFactsOf(publicData);
  const checked = metadata?.[trust.certVerifiedKey];
  return (
    !!facts?.certNumber &&
    typeof checked === 'string' &&
    checked.trim().replace(/\s+/g, ' ') === facts.certNumber
  );
};

const optionLabel = (listingFields, key, option) =>
  ((listingFields || []).find(f => f?.key === key)?.enumOptions || []).find(
    o => `${o.option}` === `${option}`
  )?.label || null;

const hasMessage = (intl, id) => !!intl?.messages && typeof intl.messages[id] === 'string';

/**
 * The grade's name ("Very Good") and its one-line definition, from en.json. Null for an option
 * that is not one of the five.
 */
export const gradeName = (intl, grade) =>
  gradeIndexOf(grade) >= 0 ? intl.formatMessage({ id: `HeroDrop.grades.${grade}.name` }) : null;

export const gradeDefinition = (intl, grade) =>
  gradeIndexOf(grade) >= 0
    ? intl.formatMessage({ id: `HeroDrop.grades.${grade}.definition` })
    : null;

/**
 * The name of an old score band ("9.5 to 9.9"): Console's label while the old "Grade" field is
 * still there, the site's own words once it is gone.
 */
export const gradeBandLabel = (listingFields, band, intl) => {
  if (!band) {
    return null;
  }
  const fromConsole = optionLabel(listingFields, FIELDS.oldGrade, band);
  if (fromConsole) {
    return fromConsole;
  }
  const id = `HeroDrop.grades.band.${band}`;
  return hasMessage(intl, id) ? intl.formatMessage({ id }) : null;
};

/**
 * The name of a grading company ("CGC"), or null for "other" and unknown values.
 */
export const gradingCompanyName = (intl, company) => {
  if (!company || company === trust.otherGradingCompany) {
    return null;
  }
  const id = `HeroDrop.grades.company.${company}`;
  return hasMessage(intl, id) ? intl.formatMessage({ id }) : null;
};

/**
 * What a graded item shows in place of its condition: "CGC 9.8", "CGC graded", "Graded 9.8" or
 * "Graded". Null for an item that is not professionally graded.
 *
 * @param {Object?} publicData the listing's public data
 * @param {Object} intl
 * @param {Array<Object>?} listingFields config.listing.listingFields
 * @returns {string|null}
 */
export const gradedLabelOf = (publicData, intl, listingFields) => {
  const facts = gradedFactsOf(publicData);
  if (!facts) {
    return null;
  }
  const company = gradingCompanyName(intl, facts.company);
  const score = facts.score || gradeBandLabel(listingFields, facts.oldGrade, intl);
  const id =
    company && score
      ? 'HeroDrop.grades.gradedLabel'
      : company
      ? 'HeroDrop.grades.gradedCompanyOnly'
      : score
      ? 'HeroDrop.grades.gradedScoreOnly'
      : 'HeroDrop.grades.graded';
  return intl.formatMessage({ id }, { company, score });
};

/**
 * "My collection" keeps its own "Professionally graded" choice with the old score bands: they
 * are how a collection item is matched with sales of the same grade. With the five grades on,
 * Console no longer has them, so the site adds them itself.
 *
 * @returns {{ conditions: Array<Object>, grades: Array<Object> }} ({ option, label })
 */
export const collectionConditionOptions = (listingFields, intl) => {
  const consoleConditions =
    (listingFields || []).find(f => f?.key === FIELDS.condition)?.enumOptions || [];
  const hasGraded = consoleConditions.some(o => `${o.option}` === trust.oldGradedCondition);
  const conditions = hasGraded
    ? consoleConditions
    : [
        ...consoleConditions,
        {
          option: trust.oldGradedCondition,
          label: intl.formatMessage({ id: 'HeroDrop.grades.professionallyGraded' }),
        },
      ];
  const consoleGrades =
    (listingFields || []).find(f => f?.key === FIELDS.oldGrade)?.enumOptions || [];
  const grades =
    consoleGrades.length > 0
      ? consoleGrades
      : OLD_GRADE_BANDS.map(b => ({ option: b.id, label: gradeBandLabel([], b.id, intl) })).filter(
          b => !!b.label
        );
  return { conditions, grades };
};

/**
 * The name of a condition option: Console's label, or for the collection's own "Professionally
 * graded" choice, the site's words.
 */
export const conditionOptionLabel = (listingFields, condition, intl) => {
  const fromConsole = optionLabel(listingFields, FIELDS.condition, condition);
  if (fromConsole) {
    return fromConsole;
  }
  return condition === trust.oldGradedCondition
    ? intl.formatMessage({ id: 'HeroDrop.grades.professionallyGraded' })
    : null;
};

/**
 * Grading guide (2-2): the tab a listing's category opens, or null for the first tab.
 *
 * @param {string?} categoryId the listing's top category (publicData.categoryLevel1)
 * @returns {string|null} a tab id of configCapeSwapGradingGuide.js
 */
export const gradingGuideTabOf = categoryId => {
  if (typeof categoryId !== 'string' || !categoryId) {
    return null;
  }
  const tab = (gradingGuide.tabs || []).find(t => (t.categories || []).includes(categoryId));
  return tab ? tab.id : null;
};

/**
 * Grade cards (4-2): the five grades as cards with their definitions, and a flaw needs a
 * description. Needs the sell form order (4-1).
 */
export const isGradeCardsOn = () => isSellFormOrderOn() && isTrustSwitchOn('gradeCards');

/**
 * The Console listing field "Condition", or null.
 */
export const conditionFieldOf = listingFields =>
  (listingFields || []).find(f => f?.key === FIELDS.condition) || null;

/**
 * Sell form order (4-1): what the Condition step still needs before the seller can go on.
 *
 * - 'grade': no grade picked (only asked while Console has the grades)
 * - 'flaws': no Flaws answer
 * - 'note': grade cards (4-2) on, a Flaws answer other than "No flaws" and no description
 *
 * @param {Object?} answers the listing's public data, or the step's answers
 *   ({ condition, flaws, conditionNote })
 * @param {Array<Object>?} listingFields config.listing.listingFields
 * @returns {Array<string>}
 */
export const conditionStepMissing = (answers, listingFields) => {
  const { condition, flaws, conditionNote } = answers || {};
  const grades = availableGrades(conditionFieldOf(listingFields));
  const missing = [];
  if (grades.length > 0 && !grades.includes(condition)) {
    missing.push('grade');
  }
  if (!FLAWS.includes(flaws)) {
    missing.push('flaws');
  }
  const hasNote = typeof conditionNote === 'string' && conditionNote.trim() !== '';
  if (isGradeCardsOn() && FLAWS.includes(flaws) && needsFlawsNote(flaws) && !hasNote) {
    missing.push('note');
  }
  return missing;
};

export const isConditionStepDone = (publicData, listingFields) =>
  conditionStepMissing(publicData, listingFields).length === 0;

/**
 * Sell form order (4-1): "4. Professionally graded?" in the price step, as the form starts. A
 * listing with a certificate number counts as graded, so saving never drops the number without
 * the seller seeing it.
 *
 * @param {Object?} publicData the listing's public data
 * @returns {Object} form values
 */
export const gradedInitialValues = publicData => {
  const facts = gradedFactsOf(publicData);
  const certNumber = cleanCertNumber(publicData?.[FIELDS.certNumber]);
  return {
    capeswapGraded: facts || certNumber ? 'yes' : 'no',
    capeswapGradingCompany: facts?.company || '',
    capeswapGradeScore: facts?.score || '',
    capeswapCertNumber: certNumber || '',
  };
};

/**
 * CapeSwap search filters (RR-12): what the AI read of the grade, for the seller to check in
 * the price step. Only for a draft the seller hasn't checked yet.
 *
 * - Snap and list keeps what the slab's label clearly shows in the draft's private notes
 *   (capeswapAi.gradedGuess). It fills the boxes while the listing has no graded answers.
 * - The eBay import fills the fields themselves, when the seller's file says them.
 *
 * @param {Object?} listing an own listing
 * @returns {{ values: Object, notes: Object }} form values, and the notes for the "AI
 *   suggestion" mark (form name => { value, confidence })
 */
export const gradedSuggestionOf = listing => {
  const { state, publicData, privateData } = listing?.attributes || {};
  const ai = privateData?.capeswapAi;
  const none = { values: {}, notes: {} };
  if (state !== 'draft' || ai?.needsReview !== true) {
    return none;
  }
  const saved = gradedInitialValues(publicData);
  const guess = ai.gradedGuess;
  const isGuess = saved.capeswapGraded !== 'yes' && !!cleanGradeScore(guess?.score);
  const values = isGuess
    ? gradedInitialValues({
        [FIELDS.gradingCompany]: guess.company,
        [FIELDS.gradeScore]: guess.score,
        [FIELDS.certNumber]: guess.certNumber,
      })
    : {};
  const filledByImport = [
    ['capeswapGradingCompany', FIELDS.gradingCompany],
    ['capeswapGradeScore', FIELDS.gradeScore],
    ['capeswapCertNumber', FIELDS.certNumber],
  ].filter(([, key]) => ai.source === 'ebay' && (ai.aiFilledFields || []).includes(key));
  const marked = isGuess
    ? values
    : filledByImport.reduce((all, [name]) => ({ ...all, [name]: saved[name] }), {});
  const notes = Object.entries(marked)
    .filter(([name, value]) => name !== 'capeswapGraded' && !!value)
    .reduce((all, [name, value]) => ({ ...all, [name]: { value, confidence: 'high' } }), {});
  return { values, notes };
};

/**
 * What Snap and list keeps of a graded item: { gradedGuess: { company, score, certNumber } }
 * when the slab's label clearly shows the grade, else nothing.
 *
 * @param {Object?} fields the suggestion's fields ({ key: { value, confidence } })
 * @returns {Object}
 */
export const gradedGuessOf = fields => {
  const sure = key => (fields?.[key]?.confidence === 'high' ? fields[key].value : null);
  const score = cleanGradeScore(sure(FIELDS.gradeScore));
  return score
    ? {
        gradedGuess: {
          company: sure(FIELDS.gradingCompany),
          score,
          certNumber: cleanCertNumber(sure(FIELDS.certNumber)),
        },
      }
    : {};
};

/**
 * What the price step's "4. Professionally graded?" saves in public data.
 *
 * @param {Object} values the form values
 * @returns {Object} public data
 */
export const gradedUpdateFromValues = values =>
  gradedUpdateOf({
    graded: values?.capeswapGraded === 'yes',
    company: values?.capeswapGradingCompany,
    score: values?.capeswapGradeScore,
    certNumber: values?.capeswapCertNumber,
  });
