/**
 * CapeSwap trust rebuild, task 2-1: the five grades and professionally graded items.
 *
 * - A listing's condition is one of five grades, best first (configCapeSwapTrust.grades).
 * - "Graded" is not a grade. A professionally graded item has a grading company, a score and a
 *   certificate number, each in its own Console field.
 * - Older listings may still have the old condition "graded", or the old score bands of the
 *   Console field "grade" ("10", "9.5 to 9.9" ...). They still count as graded, so nothing
 *   that was graded before stops being graded.
 *
 * This file is read by the website and by the server. It is a plain CommonJS file with simple
 * syntax on purpose: keep it free of React and of imports other than the settings.
 */

var settings = require('../config/configCapeSwapTrust');
// CapeSwap launch basics, Build 2: the grading companies it adds (Beckett, SGC). A plain
// settings file too.
var launchBasics = require('../config/configLaunchBasics');
// RR-12: the grade as a whole number, for the grade filter
var searchFields = require('./capeswapSearchFieldsCore');

var FIELDS = settings.fields;
var GRADES = settings.grades.slice();

// The old score bands of the Console field "grade", highest first, with the scores they hold
var OLD_GRADE_BANDS = [
  { id: 'grade-10', min: 10, max: 10 },
  { id: 'grade-9-5-to-9-9', min: 9.5, max: 9.99 },
  { id: 'grade-9-0-to-9-4', min: 9, max: 9.49 },
  { id: 'grade-8-0-to-8-9', min: 8, max: 8.99 },
  { id: 'grade-7-0-to-7-9', min: 7, max: 7.99 },
  { id: 'grade-6-9-and-below', min: 0, max: 6.99 },
];

// A score: an optional letter or two (AFA "U85"), a number, an optional "+" (AFA "80+")
var SCORE_PATTERN = /^([A-Za-z]{1,2})?\s?(\d{1,3}(?:\.\d{1,2})?)(\+)?$/;

function isText(value) {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * Where a grade sits on the scale: 0 for the best (New / Sealed) to 4 for Fair, or -1 for
 * anything that is not one of the five.
 *
 * @param {string?} condition the Console condition option ID
 * @returns {number}
 */
function gradeIndexOf(condition) {
  return typeof condition === 'string' ? GRADES.indexOf(condition) : -1;
}

/**
 * The grades the marketplace has now: the five, in order, that exist as options of the Console
 * field "Condition". Before the Console change only three of them exist.
 *
 * @param {Object?} conditionField the Console listing field "condition" (with enumOptions)
 * @returns {Array<string>} option IDs, best first
 */
function availableGrades(conditionField) {
  var options = (conditionField && conditionField.enumOptions) || [];
  var ids = options.map(function(o) {
    return String(o.option);
  });
  return GRADES.filter(function(id) {
    return ids.indexOf(id) >= 0;
  });
}

/**
 * True for a grading company option the rebuild knows (cgc, cbcs, psa, afa, other).
 */
var ADDED_COMPANIES = (launchBasics.certCheck && launchBasics.certCheck.addedCompanies) || [];

function isGradingCompany(value) {
  return (
    typeof value === 'string' &&
    (settings.gradingCompanies.indexOf(value) >= 0 || ADDED_COMPANIES.indexOf(value) >= 0)
  );
}

/**
 * The score as the seller should save it ("9.8", "U85", "80+"), or null when the text is not
 * a score.
 *
 * @param {string?} text what the seller typed
 * @returns {string|null}
 */
function cleanGradeScore(text) {
  if (!isText(text)) {
    return null;
  }
  var trimmed = text.trim().replace(/\s+/g, ' ');
  if (trimmed.length > settings.gradeScoreMaxLength) {
    return null;
  }
  var match = SCORE_PATTERN.exec(trimmed);
  if (!match) {
    return null;
  }
  var number = Number(match[2]);
  if (!(number >= settings.gradeScoreMin && number <= settings.gradeScoreMax)) {
    return null;
  }
  return (match[1] ? match[1].toUpperCase() : '') + match[2] + (match[3] || '');
}

/**
 * The number in a score ("U85" is 85, "9.8" is 9.8), or null.
 */
function scoreNumberOf(score) {
  var clean = cleanGradeScore(score);
  if (!clean) {
    return null;
  }
  return Number(SCORE_PATTERN.exec(clean)[2]);
}

/**
 * A certificate number as it should be saved: trimmed, at most the longest allowed, or null.
 */
function cleanCertNumber(text) {
  if (!isText(text)) {
    return null;
  }
  var trimmed = text.trim().replace(/\s+/g, ' ');
  return trimmed.length <= settings.certNumberMaxLength ? trimmed : null;
}

/**
 * What a listing says about professional grading, or null for an item that is not graded.
 *
 * - company: the grading company option ID, or null (an older listing)
 * - score: the score text, or null
 * - oldGrade: the old score band option ID ("grade-10"), when there is no score
 * - certNumber: the certificate number, or null
 *
 * @param {Object?} publicData the listing's public data
 * @returns {Object|null}
 */
function gradedFactsOf(publicData) {
  var p = publicData || {};
  var company = isGradingCompany(p[FIELDS.gradingCompany]) ? p[FIELDS.gradingCompany] : null;
  var score = cleanGradeScore(p[FIELDS.gradeScore]);
  var oldGrade = isText(p[FIELDS.oldGrade]) ? p[FIELDS.oldGrade] : null;
  var oldGradedCondition = p[FIELDS.condition] === settings.oldGradedCondition;
  if (!company && !oldGradedCondition && !oldGrade) {
    return null;
  }
  return {
    company: company,
    score: score,
    oldGrade: score ? null : oldGrade,
    certNumber: cleanCertNumber(p[FIELDS.certNumber]),
  };
}

/**
 * True for a professionally graded item: a grading company, or the old condition "graded",
 * or an old score band.
 */
function isProfessionallyGraded(publicData) {
  return !!gradedFactsOf(publicData);
}

/**
 * The old score band a score falls in ("9.8" is "grade-9-5-to-9-9"), for matching a graded
 * item with other sales of the same grade. Scores above 10 (AFA's 100-point scale) have no
 * band.
 *
 * @param {string?} score
 * @returns {string|null}
 */
function gradeBandOfScore(score) {
  var number = scoreNumberOf(score);
  if (number === null || number > 10) {
    return null;
  }
  for (var i = 0; i < OLD_GRADE_BANDS.length; i += 1) {
    var band = OLD_GRADE_BANDS[i];
    if (number >= band.min && number <= band.max) {
      return band.id;
    }
  }
  return null;
}

/**
 * The score band of a graded listing: from its score, or its old band. Null when it has
 * neither.
 */
function gradeBandOf(publicData) {
  var facts = gradedFactsOf(publicData);
  if (!facts) {
    return null;
  }
  return facts.score ? gradeBandOfScore(facts.score) : facts.oldGrade;
}

/**
 * The Console listing fields as the site uses them while the five grades are on: the old
 * condition option "graded" and the old score-band field "grade" are left out, as if Console
 * had already removed them (Console steps, Part 21.5). Listings keep their saved values, and
 * gradedFactsOf still reads them. With the switch off the fields are returned as they are.
 *
 * Works on Console's own field list and on the site's config.listing.listingFields: both have
 * "key" and "enumOptions".
 *
 * @param {Array<Object>} listingFields
 * @returns {Array<Object>}
 */
function withFiveGradesFields(listingFields) {
  if (!Array.isArray(listingFields) || !settings.switches.fiveGrades) {
    return listingFields;
  }
  return listingFields
    .filter(function(field) {
      return !(field && field.key === FIELDS.oldGrade);
    })
    .map(function(field) {
      if (!field || field.key !== FIELDS.condition || !Array.isArray(field.enumOptions)) {
        return field;
      }
      var options = field.enumOptions.filter(function(o) {
        return !(o && String(o.option) === settings.oldGradedCondition);
      });
      if (options.length === field.enumOptions.length) {
        return field;
      }
      var copy = {};
      Object.keys(field).forEach(function(k) {
        copy[k] = field[k];
      });
      copy.enumOptions = options;
      return copy;
    });
}

/**
 * Does the seller have to describe the flaws? Yes for any Flaws answer other than "No flaws".
 *
 * @param {string?} flaws the Flaws answer
 * @returns {boolean}
 */
function needsFlawsNote(flaws) {
  return isText(flaws) && flaws !== settings.noFlaws;
}

// The Console fields the sell form asks in steps of its own (4-1): the grade, Box, Contents and
// Flaws in the Condition step, and the graded fields in the price step. The Details step leaves
// them out.
var SELL_FORM_STEP_FIELDS = [
  FIELDS.condition,
  FIELDS.box,
  FIELDS.contents,
  FIELDS.flaws,
  FIELDS.flawsNote,
  FIELDS.gradingCompany,
  FIELDS.gradeScore,
  FIELDS.certNumber,
  FIELDS.oldGrade,
];

/**
 * Is the sell form order (4-1) on? It needs the five grades (2-1) on too.
 */
function isSellFormOrderOn() {
  return !!(settings.switches.fiveGrades && settings.switches.sellFormOrder);
}

/**
 * The listing fields of the Details step while the sell form order is on: without the grade
 * and the graded fields, which have steps of their own. With the switch off the fields are
 * returned as they are.
 *
 * @param {Array<Object>} listingFields
 * @returns {Array<Object>}
 */
function withoutSellFormStepFields(listingFields) {
  if (!Array.isArray(listingFields) || !isSellFormOrderOn()) {
    return listingFields;
  }
  return listingFields.filter(function(field) {
    return !(field && SELL_FORM_STEP_FIELDS.indexOf(field.key) >= 0);
  });
}

/**
 * What "4. Professionally graded?" saves in the listing's public data.
 *
 * - Not graded: the company, score and certificate number are removed.
 * - Graded: the company, the score as typed ("9.8") and the certificate number (or none).
 *
 * The old score band ("grade") is removed either way: the score replaces it. The score's whole
 * number for the grade filter (RR-12, "gradeTimes10") is saved and removed with the score.
 *
 * @param {Object} answer { graded: boolean, company, score, certNumber }
 * @returns {Object} public data
 */
function gradedUpdateOf(answer) {
  var a = answer || {};
  var update = {};
  var graded = a.graded === true;
  update[FIELDS.gradingCompany] = graded && isGradingCompany(a.company) ? a.company : null;
  update[FIELDS.gradeScore] = graded ? cleanGradeScore(a.score) : null;
  update[FIELDS.certNumber] = graded ? cleanCertNumber(a.certNumber) : null;
  update[FIELDS.oldGrade] = null;
  update[searchFields.GRADE_KEY] = searchFields.gradeTimes10Of(
    scoreNumberOf(update[FIELDS.gradeScore])
  );
  return update;
}

/**
 * CapeSwap launch basics, Build 2: a certificate number with its spaces and dashes left out
 * ("4363925-001" is "4363925001"), as the grading companies' lookup addresses take it. Null
 * when nothing is left.
 */
function compactCertNumber(certNumber) {
  if (!isText(certNumber)) {
    return null;
  }
  var compact = certNumber.replace(/[\s-]+/g, '');
  return compact || null;
}

/**
 * CapeSwap launch basics, Build 2: the grading company and the certificate number as one key
 * ("cgc:4363925001"), for finding two listings of the same certificate. Spaces and dashes are
 * left out and letters made capitals, so "4363925-001" and "4363925001" match. Null without a
 * company or a number, and for "other" (two other companies may use the same number).
 *
 * @param {Object?} publicData the listing's public data
 * @returns {string|null}
 */
function certKeyOf(publicData) {
  var facts = gradedFactsOf(publicData);
  if (!facts || !facts.company || facts.company === settings.otherGradingCompany) {
    return null;
  }
  var compact = compactCertNumber(facts.certNumber);
  return compact ? facts.company + ':' + compact.toUpperCase() : null;
}

module.exports = {
  GRADES: GRADES,
  OLD_GRADE_BANDS: OLD_GRADE_BANDS,
  gradeIndexOf: gradeIndexOf,
  availableGrades: availableGrades,
  isGradingCompany: isGradingCompany,
  cleanGradeScore: cleanGradeScore,
  scoreNumberOf: scoreNumberOf,
  cleanCertNumber: cleanCertNumber,
  gradedFactsOf: gradedFactsOf,
  isProfessionallyGraded: isProfessionallyGraded,
  gradeBandOfScore: gradeBandOfScore,
  gradeBandOf: gradeBandOf,
  needsFlawsNote: needsFlawsNote,
  withFiveGradesFields: withFiveGradesFields,
  SELL_FORM_STEP_FIELDS: SELL_FORM_STEP_FIELDS,
  isSellFormOrderOn: isSellFormOrderOn,
  withoutSellFormStepFields: withoutSellFormStepFields,
  gradedUpdateOf: gradedUpdateOf,
  compactCertNumber: compactCertNumber,
  certKeyOf: certKeyOf,
};
