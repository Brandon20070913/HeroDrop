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

    // -------------------------------------------------------------------------------------
    // Stage 2: photos and money display
    // -------------------------------------------------------------------------------------
    // 4-3 Required photo slots in the photo step: named slots ("Front cover", "Spine" ...)
    // set by the category and the Box and Flaws answers (photoSlots below). A draft can't
    // be published until every slot is filled. Off = free photo upload, as before.
    photoSlots: true,
    // 1-4 Photo labels on the listing page: each thumbnail shows its slot ("Front cover"), and
    // "All 5 required photos for Comics" shows once every slot is there. Needs photoSlots on.
    photoLabels: true,
    // 1-3 Under the listing's price, one line with the total the buyer pays (from the same
    // server price lines as checkout) and "See price breakdown", closed until clicked. The
    // order form's own "Order breakdown" is then left out. Off = the line "All fees
    // included · + $8.00 shipping" and the open breakdown in the order form, as before.
    totalLine: true,
    // 4-4 Under the price field on the sell form: "You receive $481.00" and "$500.00 item −
    // $25.00 CapeSwap fee (5%) + $6.00 shipping", worked out by the server with the same price
    // code as checkout (Console's fee, the seller's own fee, the saved shipping). Off = the
    // breakdown worked out in the browser from configMoney.js, as before.
    payoutPreview: true,
    // 2-3 On a graded listing's condition card: the certificate number with a link to the
    // grading company's own lookup page, and "Cert verified" once the owner has checked the
    // number by hand and noted it in Console (certVerifiedKey below). The site never looks a
    // number up itself. Off = "Certificate number 123" alone, as before.
    certDetails: true,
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

  // 2-3 Where a buyer looks up a certificate, by grading company. "{cert}" is replaced by the
  // listing's number. byCategory: another address for a top category (CGC cards have their own
  // site). digitsOnly: the address takes only digits; another number links to "page" instead.
  // needsAccount: the company's lookup asks the buyer to sign in (said next to the link).
  // A company that is not listed gets no link: CBCS (its site closed in 2026) and "other".
  // Checked in December 2026 from the companies' own pages; CGC, PSA and AFA block automated
  // visits, so open one link by hand after changing an address.
  certLookup: {
    cgc: {
      url: 'https://www.cgccomics.com/certlookup/{cert}/',
      byCategory: { 'trading-cards': 'https://www.cgccards.com/certlookup/{cert}/' },
    },
    psa: { url: 'https://www.psacard.com/cert/{cert}' },
    afa: {
      url: 'https://apps.cgagrading.com/submissions/serial-number-search?serial={cert}',
      page: 'https://apps.cgagrading.com/submissions/serial-number-search',
      digitsOnly: true,
      needsAccount: true,
    },
  },

  // 2-3 The listing metadata key the owner sets in Console after checking a certificate number
  // by hand on the company's site: the number that was checked, as text. "Cert verified" shows
  // only while it is the same as the listing's number, so a changed number loses the mark.
  // Only the owner can write listing metadata (Console or the server), never a seller.
  certVerifiedKey: 'certVerified',

  // Required photo slots (4-3), by top category (the Console category IDs). Each slot is one
  // photo, in the order buyers see them. The names sellers and buyers read are in en.json,
  // "HeroDrop.photoSlots.<slot ID>.name".
  //
  // - skipWhenBox: the slot is not asked for when the seller's Box answer is one of these
  //   ('sealed', 'opened' or 'no-box'). Box photos can't be taken without a box, and photos of
  //   the item out of its box can't be taken while it is sealed.
  // - sellerCanSkip: the seller can tick "Can't take this photo" (the reason is in en.json,
  //   "HeroDrop.photoSlots.<slot ID>.cantTake"), and the listing page says it isn't shown.
  //   For cases the site can't know before the photos: a comic sealed in a grading case, a
  //   statue with no edition number.
  //
  // A category that is not listed here asks for no slots, except the flaw close-up.
  photoSlots: {
    comics: [
      { id: 'front-cover' },
      { id: 'back-cover' },
      { id: 'spine' },
      { id: 'corners' },
      { id: 'interior', skipWhenBox: ['sealed'], sellerCanSkip: true },
    ],
    'action-figures': [
      { id: 'front', skipWhenBox: ['sealed'] },
      { id: 'back', skipWhenBox: ['sealed'] },
      { id: 'box-front', skipWhenBox: ['no-box'] },
      { id: 'box-back', skipWhenBox: ['no-box'] },
      { id: 'contents', skipWhenBox: ['sealed'] },
    ],
    'vinyl-figures': [
      { id: 'front', skipWhenBox: ['sealed'] },
      { id: 'back', skipWhenBox: ['sealed'] },
      { id: 'box-front', skipWhenBox: ['no-box'] },
      { id: 'box-back', skipWhenBox: ['no-box'] },
      { id: 'contents', skipWhenBox: ['sealed'] },
    ],
    statues: [
      { id: 'front', skipWhenBox: ['sealed'] },
      { id: 'back', skipWhenBox: ['sealed'] },
      { id: 'base', skipWhenBox: ['sealed'] },
      { id: 'edition-number', skipWhenBox: ['sealed'], sellerCanSkip: true },
      { id: 'box', skipWhenBox: ['no-box'] },
    ],
    'trading-cards': [
      { id: 'front' },
      { id: 'back' },
      { id: 'four-corners', skipWhenBox: ['sealed'] },
      { id: 'surface', skipWhenBox: ['sealed'] },
    ],
    'lego-sets': [
      { id: 'box-front', skipWhenBox: ['no-box'] },
      { id: 'box-back', skipWhenBox: ['no-box'] },
      { id: 'seals', skipWhenBox: ['no-box'] },
      { id: 'instructions', skipWhenBox: ['sealed'] },
      { id: 'parts', skipWhenBox: ['sealed'] },
    ],
  },

  // The slot every category asks for when Flaws is anything but "No flaws". It comes last.
  flawPhotoSlot: 'flaw-closeup',

  // Grading guide (2-2): the page's address. What the page says is in
  // src/config/configCapeSwapGradingGuide.js and en.json ("HeroDrop.gradingGuide.").
  gradingGuidePath: '/grading-guide',
};

module.exports = configCapeSwapTrust;
