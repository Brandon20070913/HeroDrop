// CapeSwap search filters (RR-12): the grade range, the maker and "Accepts offers" on the
// search page, and the item counts beside the options.
//
// (The file ends with "module.exports" on purpose: the server reads it too.)
const configSearchFilters = {
  // ================ Maker ================ //

  // TO ADD A MAKER: add a line to "options", above "other". That is all: the filter, its count
  // and the sell form read this list. Listings already for sale get the new maker the next time
  // their seller saves the first step, or with server/scripts/capeswapSearchFields.js.
  //
  //   id           what is saved on the listing and in the search address. Small letters and
  //                dashes. Never change an id that listings already use.
  //   name         what people read
  //   alsoWritten  other ways a seller may write it. Capitals, spaces and dots don't matter, and
  //                more words around the name are fine ("Hasbro Marvel Legends" is Hasbro).
  maker: {
    // The listing's public data key. Search schema: enum, public.
    key: 'maker',
    options: [
      { id: 'hot-toys', name: 'Hot Toys', alsoWritten: ['HotToys'] },
      { id: 'sideshow', name: 'Sideshow', alsoWritten: ['Sideshow Collectibles'] },
      { id: 'hasbro', name: 'Hasbro', alsoWritten: [] },
      { id: 'funko', name: 'Funko', alsoWritten: [] },
      { id: 'lego', name: 'LEGO', alsoWritten: [] },
      // Every other maker a seller typed. Its name is in en.json: "HeroDrop.filters.maker.other"
      { id: 'other' },
    ],
    otherId: 'other',
    // Top categories (Console category IDs) without a maker: a comic has a publisher, and the
    // sell form doesn't ask for one in the others. The filter is left out there.
    notForCategories: ['comics', 'apparel', 'cosplay-props', 'bundles-lots'],
  },

  // ================ Grade ================ //

  grade: {
    // The grade times 10 as a whole number (9.8 is 98), next to the grade the seller typed
    // ("gradeScore"), because Sharetribe's number search takes whole numbers only. People never
    // see this number. Search schema: long, public.
    key: 'gradeTimes10',
    // The filter shows for these top categories, and whenever a grading company is picked
    categories: ['comics', 'trading-cards'],
    gradingCompanyKey: 'gradingCompany',
    // The grades of the filter: 0.5 to 10
    min: 5,
    max: 100,
    // AFA grades run to 100. With only these companies picked, the filter does too.
    hundredPointCompanies: ['afa'],
    hundredPointMax: 1000,
  },

  // ================ Accepts offers ================ //

  offers: {
    // The listing's own answer, saved since offers exist: true when the seller turned "Allow
    // offers" off, nothing otherwise. The filter asks for "false", and the search schema counts
    // a listing without an answer as false. Search schema: boolean, public, default false.
    // The filter shows only while offers are on (the server setting OFFERS).
    key: 'capeswapOffersOff',
    wanted: 'false',
  },

  // ================ Type, under its category ================ //

  // Once a category is picked, its type filter (a Console listing field, by key) shows right
  // under it, set in, instead of further down the filter column. The field, its options and its
  // part of the address stay the same. A category that isn't here, or whose field is missing
  // in Console, keeps every filter in its usual place.
  typeUnderCategory: {
    comics: 'comicFormat',
    'action-figures': 'figureScale',
    statues: 'statueType',
    'trading-cards': 'cardType',
    'vinyl-figures': 'vinylType',
    'lego-sets': 'legoType',
    apparel: 'apparelType',
    'cosplay-props': 'propType',
    'bundles-lots': 'lotType',
  },

  // ================ Item counts ================ //

  counts: {
    // The groups with a count beside each option, by public data key
    keys: ['categoryLevel1', 'universe', 'condition', 'gradingCompany', 'maker'],
    // A count is kept this long
    cacheMinutes: 5,
    // A search that finds this many items or fewer is counted from one answer. Above it, each
    // option is asked on its own (Sharetribe's totalItems). 100 is the most in one answer.
    countFromOneAnswer: 100,
    // The most searches a minute for counts, whatever people click. The test environment
    // allows 60 a minute for everything the site does.
    perMinute: 240,
    // After Sharetribe says "too many requests", no counts for this long
    restSeconds: 60,
  },
};

module.exports = configSearchFilters;
