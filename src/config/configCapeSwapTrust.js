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

    // -------------------------------------------------------------------------------------
    // Stage 3: seller profile and seller badges
    // -------------------------------------------------------------------------------------
    // 3-3 The seller numbers job also works out the four numbers and the six seller badges
    // (sellerBadges below) and saves them in the seller's metadata as "sellerTrust". Pages
    // only read what it saved. Off = the job saves only what it saved before.
    sellerBadges: true,
    // 3-3 The claim form asks what went wrong (claimReasons below). Truth Teller counts only
    // "Not as described" claims, and claims made before the choice existed.
    claimReason: true,
    // 3-2 Buyers answer "Matched the listing" or "Worse than listed" (reviewAnswers below)
    // instead of picking 1 to 5 stars, with an optional one-line comment.
    reviewAnswers: true,
    // 3-4 At the bottom of the seller profile: each badge with its rule, earned or with its
    // progress ("19 of 20").
    badgeProgress: true,
    // 3-1 The seller profile in the mockup's order: header (name, badges, four numbers),
    // listings, reviews, how the badges are earned. Listing cards there show grade and box.
    sellerProfileLayout: true,
    // 3-1 (owner's decision 8, approved 2026-12-10) The Trusted Seller badge, its six drawings
    // and the "Badge style" setting are no longer shown. On = retired. The Premium badge stays.
    retireTrustedSeller: true,
    // 3-1 (owner's decision 8, approved 2026-12-10) Stars are no longer shown: "96% positive"
    // and "Matched the listing" or "Worse than listed" instead. On = retired.
    retireStars: true,
    // 1-5 The seller card on the listing page: name, member since, location, "View shop", the
    // badge row and the four numbers, or "New seller" with a note about the Guarantee.
    sellerCard: true,

    // ================ Stage 4 ================
    // 6-2 Buyer badges: counted by the same daily job, shown to sellers on orders and on the
    // buyer's profile. Only whether each badge is held is saved, never a count or an amount.
    buyerBadges: true,
    // 6-3 Ranks: Rookie, Hero or Legend from the last 12 months (ranks below), worked out by
    // the same daily job and saved in the member's metadata as "rank". Shows as a frame around
    // the profile photo (profile, seller card, Hall of Fame), the Hall of Fame page lists
    // Legends, and Legends get a Priority support box on the Customer Service page.
    ranks: true,
    // 6-3 The claim form's fifth reason, "Fake or bootleg". It counts against Truth Teller like
    // "Not as described", and one that ends in a refund is a confirmed fake (Legend sellers
    // have none). Off = the reason isn't offered; claims already made with it still count.
    fakeClaimReason: true,
    // 6-1 The badge guide page at /badges: seller badges, buyer badges and ranks, each with its
    // name, its plain meaning and its rule. Off = the page is not found and nothing links to it.
    badgeGuide: true,
    // 1-6 Public questions and answers on a listing: signed-in members ask, only the seller
    // answers, everyone reads them. Contact details are hidden before anything is saved. The
    // seller sees how many are waiting on their listings page (and gets an email once an email
    // service is set up). Off = the section is hidden and the server refuses new ones; what was
    // asked stays saved for when it is switched on again.
    publicQuestions: true,

    // ================ Stage 5 ================
    // 1-7 Recent sale prices: "What is this item?" boxes on the first step of the sell form
    // (recentSales.itemDetails below), and on the listing page "Very Good usually sells for $A to
    // $B" by the price and a table of the same item's completed CapeSwap sales in the last 90
    // days. The same range shows under "You receive" on the price step (4-4). Hidden with fewer
    // than 3 sales. Off = no boxes, no line, no table, no hint; what sellers typed stays saved.
    recentSales: true,
    // 6-4 Monthly leaderboards on the Hall of Fame page (so "ranks" must be on too): top sellers
    // with their sales this month and "Matched the listing" %, and top collectors with their
    // orders this month (leaderboards below). No amounts anywhere. A buyer's name shows only
    // with their "Show my name" setting, otherwise "Collector (hidden)". Off = not shown.
    leaderboards: true,

    // ================ Stage 6 ================
    // CapeSwap has no inspection service yet, so both of these stay off. While they are off,
    // nothing on the site says or hints that CapeSwap inspects items, and no inspection fee is
    // shown. Both are display only: turning them on charges nothing and changes no order.
    //
    // 1-8 Inspection notice on the listing page: under the buy buttons, one line "CapeSwap
    // Verified: inspected by our team before it ships to you" that opens "How it works" just
    // below it (closed at first). Only on items priced at or above inspection.minPrice (below).
    verifiedNotice: false,
    // 4-5 Inspection notice on the sell form's price step: a box that shows while the price
    // typed is at or above inspection.minPrice, and goes away when it drops below.
    verifiedSellNotice: false,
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

  // ================ Stage 3: seller badges (3-3, 3-4, 1-5) ================

  // The set of badge names shown. Each set's names are in en.json:
  // "HeroDrop.sellerBadges.names.<set>.<badge ID>". Only "original" exists. Another set (only
  // with a studio's written permission) would get its own names there and be picked here.
  badgeNameSet: 'original',

  // The six seller badges, in the order they show, and their rules
  sellerBadges: {
    order: ['truth-teller', 'id-verified', 'speedster', 'on-patrol', 'fan-favorite', 'team-up'],
    // Truth Teller: no "not as described" claim on any of the seller's last 20 sales
    truthTellerLastSales: 20,
    // Speedster: on average ships within 1 business day of payment, over the last 20 shipped
    // sales ("marked shipped" is the seller's own click)
    speedsterMaxBusinessDays: 1,
    speedsterLastSales: 20,
    // Truth Teller and Speedster also need this many completed sales
    minCompletedSales: 5,
    // On Patrol: 5 or more orders paid in the last 30 days (and not cancelled or refunded)
    onPatrolSales: 5,
    onPatrolDays: 30,
    // Fan Favorite: 20 or more reviews, and 95% or more of the last 20 positive
    fanFavoriteMinReviews: 20,
    fanFavoriteMinPositivePercent: 95,
    // Team-Up: 3 or more buyers who bought from the seller again (2 or more completed orders)
    teamUpRepeatBuyers: 3,
    // Origin Story ("New seller"): until 5 completed sales. A label, not a trust badge.
    newSellerUntilSales: 5,
  },

  // The four seller numbers
  sellerNumbers: {
    // "96% positive": of the last 20 public reviews of the seller
    positiveLastReviews: 20,
    // A review counts as positive from 4 stars. "Matched the listing" is saved as 5 stars and
    // "Worse than listed" as 1 (reviewAnswers below); older star reviews of 4 or 5 count too.
    positiveMinRating: 4,
    // "1.2 days to ship": business days from payment to "marked shipped", last 20 shipped sales
    shipLastOrders: 20,
    // Business days are Monday to Friday in this time zone. No holidays.
    businessDayTimeZone: 'America/New_York',
    // "0 claims": claims buyers opened in the last 90 days
    claimsDays: 90,
  },

  // 3-3 What the claim form asks ("What went wrong?"), saved with the claim in the order's
  // protected data as disputeReasonType. The words are in en.json, "HeroDrop.claimReason.<ID>".
  claimReasons: ['not-as-described', 'fake', 'not-arrived', 'damaged', 'other'],
  // The reason Truth Teller counts. A claim without a reason (older ones, or one opened by
  // CapeSwap) counts too.
  notAsDescribedReason: 'not-as-described',
  // 6-3 "Fake or bootleg": counts against Truth Teller too. One that ended in a refund is a
  // confirmed fake.
  fakeReason: 'fake',

  // 3-2 The two review answers. Sharetribe saves every review with 1 to 5 stars and a text, so
  // an answer is saved as stars, and without a comment its English words are saved as the
  // text (and not shown as a comment). Don't change these words once reviews use them.
  reviewAnswers: {
    matched: { rating: 5, text: 'Matched the listing' },
    worse: { rating: 1, text: 'Worse than listed' },
  },
  // The longest one-line comment, in characters
  reviewCommentMaxLength: 140,

  // ================ Stage 4: buyer badges (6-2) ================

  // The five buyer badges, in the order they show, and their rules. The names are in en.json,
  // "HeroDrop.buyerBadges.names.<set>.<badge ID>" (the set is badgeNameSet above).
  //
  // Only whether a buyer holds each badge is saved (user metadata "buyerBadges"), never a count
  // or an amount. An "order" is a completed order, never cancelled or refunded (the same rule
  // as a seller's sale).
  buyerBadges: {
    order: ['good-citizen', 'lightning-hands', 'completionist', 'billionaire-by-day', 'eyewitness'],
    // Good Citizen ("clean record"): 10 or more orders, and in the last 365 days no failed deal
    // and no denied claim. A failed deal: an order the buyer started but never paid for (the
    // payment expired). A denied claim: a claim CapeSwap closed by paying the seller.
    goodCitizenMinOrders: 10,
    cleanRecordDays: 365,
    // Lightning Hands ("quick to confirm"): on each of the last 10 orders, the buyer marked it
    // received themselves within 7 days of the seller marking it shipped. The site doesn't
    // know when a package arrives, so the days count from "shipped" (owner's OK, 2026-12-10).
    lightningHandsLastOrders: 10,
    lightningHandsMaxDays: 7,
    // Completionist ("frequent buyer"): 5 or more orders paid in the last 30 days, not
    // cancelled or refunded
    completionistOrders: 5,
    completionistDays: 30,
    // Billionaire by Day ("big spender"): $2,000 or more paid in the last 90 days (what the
    // buyer paid, shipping included, orders not cancelled or refunded). The amount is never
    // saved or shown.
    bigSpenderMinUsd: 2000,
    bigSpenderDays: 90,
    // Eyewitness ("helpful reviewer"): reviewed 9 or more of the last 10 orders
    eyewitnessLastOrders: 10,
    eyewitnessMinReviewed: 9,
  },

  // ================ Stage 4: ranks (6-3) ================

  // Rookie, Hero and Legend, worked out every day from the last 12 months. A member who buys
  // and sells gets the higher of their two ranks (owner's OK, 2026-12-10). The names are in
  // en.json, "HeroDrop.rank.<rank>".
  //
  // - A sale: a completed order, never cancelled or refunded, completed in the last 365 days.
  // - % positive: of the public reviews buyers wrote about the seller in the last 365 days
  //   (4 stars or more, as sellerNumbers.positiveMinRating). No reviews: no % yet, so no Hero.
  // - A confirmed fake: a "Fake or bootleg" claim that ended in a refund, in the last 365 days.
  // - An order: a completed order the member bought, in the last 365 days.
  // - A clean record: the same rule as the Good Citizen badge (no failed deal and no denied
  //   claim in buyerBadges.cleanRecordDays).
  ranks: {
    order: ['rookie', 'hero', 'legend'],
    days: 365,
    hero: { sellerSales: 10, sellerMinPositivePercent: 95, buyerOrders: 10 },
    legend: {
      sellerSales: 100,
      sellerMinPositivePercent: 98,
      sellerMaxConfirmedFakes: 0,
      buyerOrders: 50,
    },
    // Legend perk: the Priority support box puts this at the start of the email's subject,
    // so priority emails can be sorted first. Change it only together with the mail filter.
    prioritySupportSubject: '[Priority]',
    // The Hall of Fame list is read again at most this often (minutes)
    hallOfFameCacheMinutes: 60,
  },

  // ================ Stage 4: public questions and answers (1-6) ================

  // Saved in the listing's metadata ("capeswapQuestions"), which only CapeSwap's server can
  // write. Who asked is kept in the listing's private data, which only the seller and the
  // server can read (owner's OK, 2026-12-10). The words are in en.json, "HeroDrop.questions.*".
  questions: {
    // The most kept on one listing. Past it, the oldest answered question drops off. When all
    // of them are still waiting for an answer, nobody can ask more until the seller answers.
    maxPerListing: 40,
    // And at most this many bytes of saved text, so the listing's other saved data has room
    // (Sharetribe allows 50 KB in all)
    maxBytes: 24000,
    // The longest question and answer, in characters
    questionMaxLength: 300,
    answerMaxLength: 600,
    // One member can have at most this many unanswered questions on one listing
    maxOpenPerAsker: 3,
    // Brakes against floods, per member
    askPerMinute: 3,
    askPerDay: 20,
    answerPerMinute: 10,
    answerPerDay: 200,
    // Email the seller for each new question once an email service is set up (CONSOLE-TODO)
    emailSeller: true,
  },

  // ================ Stage 5: recent sale prices (1-7) ================

  // Two listings are the same item when they are in the same top category and their "What is
  // this item?" answers match: maker, line or series, item or set number, and edition. Capitals,
  // spaces, "#", "No." and leading zeros don't matter. A sale counts when its order completed
  // (never cancelled or refunded). Only CapeSwap's own orders are read, never another site.
  // The words sellers and buyers read are in en.json, "HeroDrop.itemDetails.*" and
  // "HeroDrop.recentSales.*".
  recentSales: {
    // Sales that completed in the last 90 days
    windowDays: 90,
    // The table shows only with 3 or more sales of the same item, and "usually sells for" only
    // with 3 or more in the listing's own condition (graded items: the same score band)
    minSales: 3,
    // "Usually sells for" runs from the lowest to the highest price. With this many sales or
    // more, the single lowest and the single highest are left out, so one odd sale can't
    // stretch the range.
    rangeTrimFrom: 5,
    // The most rows in the table, newest first
    tableRows: 10,
    // The sales are read again at most this often (hours), and one listing's answer is kept this
    // long (minutes)
    refreshHours: 6,
    listingCacheMinutes: 10,
    // The listing field that holds the top category (Console's category setting)
    categoryField: 'categoryLevel1',
    // The longest answer in each box, in characters
    maxLength: 80,
    itemNumberMaxLength: 30,
    // "What is this item?" by top category (the Console category IDs): which boxes are asked,
    // which must be filled in, and the set of words used for their labels. A fixed maker is
    // saved without asking (LEGO). A category that isn't listed asks nothing and never shows
    // recent sales (apparel, cosplay and props, bundles and lots).
    itemDetails: {
      comics: {
        labels: 'comics',
        ask: ['brand', 'line', 'itemNumber', 'edition'],
        required: ['brand', 'line', 'itemNumber'],
      },
      'lego-sets': {
        labels: 'lego',
        ask: ['itemNumber'],
        required: ['itemNumber'],
        brand: 'LEGO',
      },
      'action-figures': {
        labels: 'figures',
        ask: ['brand', 'line', 'itemNumber', 'edition'],
        required: [],
      },
      statues: { labels: 'figures', ask: ['brand', 'line', 'itemNumber', 'edition'], required: [] },
      'vinyl-figures': {
        labels: 'figures',
        ask: ['brand', 'line', 'itemNumber', 'edition'],
        required: [],
      },
      'trading-cards': {
        labels: 'cards',
        ask: ['brand', 'line', 'itemNumber', 'edition'],
        required: [],
      },
    },
    // Makers offered while a seller types, so the same maker is written the same way. Sellers
    // can type any other.
    makerSuggestions: {
      comics: ['Marvel', 'DC', 'Image', 'Dark Horse', 'IDW', 'BOOM! Studios', 'Dynamite', 'Archie'],
      'action-figures': [
        'Hasbro',
        'Mattel',
        'McFarlane Toys',
        'NECA',
        'Hot Toys',
        'Bandai',
        'Mezco',
      ],
      statues: ['Sideshow', 'Prime 1 Studio', 'Iron Studios', 'XM Studios', 'Kotobukiya'],
      'vinyl-figures': ['Funko', 'Mighty Jaxx', 'Kidrobot'],
      'trading-cards': ['Topps', 'Upper Deck', 'Panini', 'Fleer'],
    },
  },

  // ================ Stage 5: monthly leaderboards (6-4) ================

  // Worked out by the site's server from CapeSwap's orders. Nothing is saved, and no amount is
  // ever read for them. The words are in en.json, "HeroDrop.leaderboards.*".
  //
  // - A sale (or an order for the buyer) counts in the month it completed, and never when it
  //   was cancelled or refunded.
  // - Repeat deals between the same two members count once a month.
  // - "Matched the listing" % is the seller's saved % positive (sellerNumbers above).
  // - Only members with a clean record are listed. A seller: no claim opened against them in the
  //   last 90 days (sellerNumbers.claimsDays). A buyer: no failed deal and no denied claim in
  //   the last 365 days (buyerBadges.cleanRecordDays), the same rule as Good Citizen.
  // - A board with nobody on it is hidden.
  leaderboards: {
    // How many members each board lists
    topCount: 5,
    // The month starts at midnight on the 1st in this time zone, and everything resets then
    timeZone: 'America/New_York',
    // The boards are worked out again at most this often (minutes)
    cacheMinutes: 60,
    // To fill the collectors' board, at most this many buyers are checked for a clean record
    maxBuyerChecks: 15,
  },

  // ================ Stage 6: CapeSwap Verified inspection notices (1-8 and 4-5) ================

  // Placeholder numbers, used only by the two notices (switches verifiedNotice and
  // verifiedSellNotice above). The words are in en.json, "HeroDrop.inspection.*".
  //
  // The fee is only shown, in the "How it works" explanation. It is not added to the total
  // under the price and checkout never charges it: the price code checkout uses is unchanged.
  // When a real inspection service is built, the fee goes into that price code
  // (server/api-util/lineItems.js), and from then on joins the total.
  inspection: {
    // Items priced at or above this show the notices (in the currency below)
    minPrice: 300,
    // The inspection fee the buyer pays (in the currency below)
    fee: 15,
    // The currency of the two amounts above. A listing in another currency shows no notice.
    currency: 'USD',
    // How long an inspection takes, in days: "CapeSwap inspects (1 to 2 days)"
    minDays: 1,
    maxDays: 2,
  },
};

module.exports = configCapeSwapTrust;
