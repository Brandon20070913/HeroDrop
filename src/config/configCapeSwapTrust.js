// CapeSwap trust rebuild: every switch and every number of the trust rebuild is in this file,
// and only here. The website and the server both read it.
//
// After changing a value, save the file. On your own computer the page updates by itself.
// The online site needs a new deploy.
//
// The tasks are numbered as in the owner's brief (for example "2-1" is the five grades).
// Every task has its own switch: true = on, false = off. Off puts that part of the site back
// the way it was before the task.
//
// (The file ends with "module.exports" on purpose: that is the form the server can read.
// Keep it a plain list of settings.)
const configCapeSwapTrust = {
  // ---------------------------------------------------------------------------------------
  // Stage 1: grades and layout
  // ---------------------------------------------------------------------------------------
  switches: {
    // 2-1 Five grades: "Graded" is no longer a condition. A professionally graded item is one
    // with a grading company, a score and a certificate number (their own Console fields).
    fiveGrades: true,
    // 2-2 The grading guide page at /grading-guide, and the links to it.
    gradingGuide: true,
    // 1-1 Listing page order: photos, description and seller on the left; title, condition,
    // price and Buy now on the right. Off = the order the page had before.
    itemPageOrder: true,
    // 1-2 The condition card under the title (the five-step scale, Box, Contents, Flaws,
    // Graded). Off = the condition chip and the lines further down, as before.
    conditionCard: true,
    // 4-1 Sell form order: Details, then a Condition step (1 Condition, 2 Box, contents and
    // flaws), then Photos (3), then Price (4 Professionally graded?, 5 Price), then Delivery.
    // Off = Condition back in Details and Photos after Delivery, as before.
    sellFormOrder: true,
    // 4-2 The five grade cards with their definitions in the Condition step, and the rule that
    // a flaw needs a description. Off = a plain list of conditions. Needs sellFormOrder on.
    gradeCards: true,
  },

  // The five grades, best first. These are the option IDs of the Console listing field
  // "Condition" (Console > Build > Listings > Listing fields > Condition). The names and
  // definitions buyers and sellers read are in en.json, "HeroDrop.grades.<ID>.name" and
  // ".definition". A grade shows on the site only while Console has that option.
  grades: ['new-sealed', 'like-new', 'very-good', 'good', 'fair'],

  // The old Console condition option for professionally graded items. Listings that still
  // have it are treated as graded until they are edited. Remove it in Console once no listing
  // uses it (Console steps, Part 21.5).
  oldGradedCondition: 'graded',

  // The IDs of the Console listing fields this rebuild reads.
  fields: {
    condition: 'condition',
    box: 'box',
    contents: 'contents',
    flaws: 'flaws',
    // The seller's own words about the condition and every flaw. A site field, not Console.
    flawsNote: 'conditionNote',
    gradingCompany: 'gradingCompany',
    gradeScore: 'gradeScore',
    certNumber: 'certNumber',
    // The old score bands ("10", "9.5 to 9.9" ...). Read on old listings only.
    oldGrade: 'grade',
  },

  // The Flaws answer that means "no flaws". Any other answer needs a description (4-2).
  noFlaws: 'none',

  // The longest flaw description a seller can write, in characters.
  flawsNoteMaxLength: 300,

  // Grading companies, by their option ID in the Console field "Grading company". The name
  // shown is Console's label for the option. "other" shows as "Graded" instead.
  gradingCompanies: ['cgc', 'cbcs', 'psa', 'afa', 'other'],
  otherGradingCompany: 'other',

  // The score a seller types: a number like 9.8, 10 or 85 (AFA uses a 100-point scale),
  // optionally with a letter before it (AFA "U85") or a plus after it ("80+").
  // The smallest and largest number allowed, and the longest text.
  gradeScoreMin: 0.5,
  gradeScoreMax: 100,
  gradeScoreMaxLength: 8,

  // The longest certificate number a seller can type.
  certNumberMaxLength: 30,

  // Grading guide (2-2): the page's address. What the page says is in
  // src/config/configCapeSwapGradingGuide.js and en.json ("HeroDrop.gradingGuide.").
  gradingGuidePath: '/grading-guide',
};

module.exports = configCapeSwapTrust;
