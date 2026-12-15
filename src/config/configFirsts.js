// CapeSwap 20 Firsts: one on/off switch for each of the 20 features, and the few numbers and
// lists they use. The website and the server both read this file.
//
// To turn a feature off:
// - here: change its "enabled: true" to "enabled: false", save, and deploy; or
// - without a code change: on the server (Render > Environment, or the .env file on your own
//   computer) add FIRSTS_<ID>_ENABLED=false, where <ID> is the feature's id in capitals with
//   underscores. For example FIRSTS_RETAIL_CHECK_ENABLED=false turns off Retail Check. Then
//   restart the server (Render does this by itself after "Save changes").
//
// Off means fully hidden: no buttons, no badges, and the feature's server addresses answer
// "not found".
//
// Some features also need an outside service and stay off by themselves until it is set up:
// - Receipt on File (7) and Return Fingerprint (16) need private photo storage: the four
//   PRIVATE_STORAGE_ settings in .env (see .env-template).
// - Heat & Rain Alert (14) shows nothing when the US weather service doesn't answer.
//
// (The file ends with "module.exports" on purpose: that is the form the server can read.
// Keep it a plain list of settings.)
const configFirsts = {
  features: [
    // Batch 1: listing page trust
    { number: 3, id: 'retailCheck', name: 'Retail Check', batch: 1, enabled: true },
    { number: 4, id: 'careBadges', name: 'Care Badges', batch: 1, enabled: true },
    { number: 8, id: 'inHand', name: 'In-Hand Promise', batch: 1, enabled: true },
    { number: 9, id: 'deliveryHeadsUp', name: 'Delivery Heads-Up', batch: 1, enabled: true },
    { number: 1, id: 'boxMap', name: 'Box Condition Map', batch: 1, enabled: true },
    { number: 10, id: 'familyMode', name: 'Family Mode', batch: 1, enabled: true },
    // Batch 2: proof
    { number: 5, id: 'stickerCheck', name: 'Sticker & Seal Check', batch: 2, enabled: true },
    { number: 6, id: 'editionGuard', name: 'Edition Number Guard', batch: 2, enabled: true },
    { number: 2, id: 'photoRequest', name: 'Photo Request', batch: 2, enabled: true },
    { number: 7, id: 'receiptOnFile', name: 'Receipt on File', batch: 2, enabled: true },
    { number: 16, id: 'returnFingerprint', name: 'Return Fingerprint', batch: 2, enabled: true },
    // Batch 3: checkout and shipping
    { number: 12, id: 'pickArrival', name: 'Pick Your Arrival', batch: 3, enabled: true },
    { number: 13, id: 'protector', name: 'Add a Protector', batch: 3, enabled: true },
    { number: 14, id: 'weatherAlert', name: 'Heat & Rain Alert', batch: 3, enabled: true },
    { number: 11, id: 'shelfBudget', name: 'Shelf Budget', batch: 3, enabled: true },
    // Batch 4: after it arrives
    { number: 15, id: 'packingScore', name: 'Packing Score', batch: 4, enabled: true },
    { number: 17, id: 'capeswapHistory', name: 'CapeSwap History', batch: 4, enabled: true },
    { number: 18, id: 'insuranceReport', name: 'Insurance Report', batch: 4, enabled: true },
    { number: 19, id: 'shelfCard', name: 'Shelf Card', batch: 4, enabled: true },
    { number: 20, id: 'repairDesk', name: 'Repair Desk', batch: 4, enabled: true },
  ],

  // Which features need private photo storage (0.4). They stay off until it is set up.
  needsPrivateStorage: ['receiptOnFile', 'returnFingerprint'],

  // Retail Check (3): within this many percent of the retail price either way, the listing
  // says "About the retail price".
  retailAboutPercent: 2,
  // Retail Check (3): only "Released at $1.50 in 1991." shows, without the percent, when the
  // release year is more than this many years ago...
  retailPercentMaxYearsAgo: 5,
  // ...or when the price is more than this many percent above the retail price.
  retailPercentMax: 300,

  // In-Hand Promise (8): business days to ship, and when to show the countdown (hours before
  // the ship-by date moves to the next business day).
  shipBusinessDays: 3,
  countdownHours: 6,
  // Pick Your Arrival (12): how far ahead a buyer may ask the seller to wait before shipping.
  // The order process cancels and refunds an order that isn't marked shipped this many days
  // after it was placed (ext/transaction-processes/default-purchase/process.edn, "auto-cancel",
  // P14D), so the latest "Ship after" day keeps its ship-by date (that day + shipBusinessDays)
  // at least shipAfterMarginDays before that. With 14 and 14 that is about 8 days ahead.
  shipAfterMaxDays: 14,
  autoCancelDays: 14,
  shipAfterMarginDays: 1,
  // Add a Protector (13): the protectors a seller can offer, and the highest price in cents
  // ($10). The words for each are in Console > Content > Marketplace texts,
  // HeroDrop.firsts.protector.type.<id>.
  protectorTypes: ['pop-protector', 'bag-and-board', 'top-loader', 'box-protector'],
  protectorMaxCents: 1000,
  // Heat & Rain Alert (14): the seller's order page checks the US weather service's forecast
  // (api.weather.gov, free, no key) for the next weatherForecastDays days at the buyer's ZIP
  // and the seller's ship-from ZIP. Heat: a day at weatherHeatF or more. Rain: a
  // weatherRainPercent or higher chance of rain at the buyer's on the expected delivery day
  // (the day it ships + weatherDeliveryBusinessDays). Each place's forecast is kept for
  // weatherCacheHours. The weather service asks for a contact in each request: weatherContact.
  weatherForecastDays: 4,
  weatherHeatF: 90,
  weatherRainPercent: 60,
  weatherDeliveryBusinessDays: 2,
  weatherCacheHours: 3,
  weatherContact: 'support@capeswap.com',
  // The words that mean an item isn't in hand yet. Matched in the title and the description,
  // upper or lower case, with or without the hyphen.
  preorderWords: ['preorder', 'pre-order', 'presale', 'pre-sale', 'coming soon'],

  // Delivery Heads-Up (9): "2-person lift" from this weight (pounds) or longest side (inches).
  // "Signature needed" uses the shipping rule in configCapeSwapShipping.js.
  twoPersonLiftPounds: 40,
  twoPersonLiftLongestInches: 36,

  // Box Condition Map (1): the most dots on one box, and the longest note on a dot.
  boxMapMaxDots: 12,
  boxMapNoteMaxLength: 60,
  // Box answers (the Console field "box") and conditions (the Console field "condition") that
  // mean there is no box to map: a loose item or a graded slab.
  boxMapSkipBoxOptions: ['no-box'],
  boxMapSkipConditionOptions: ['graded'],
  // Categories whose items have no box (Console category IDs). For these the sell form doesn't
  // ask "Box" (Condition step) or the Box Condition Map, and the listing page doesn't show the
  // box answer, the box map, its trust chip or the Box column of recent sales. A box answer or
  // box map saved earlier is kept, just not shown.
  noBoxCategories: ['comics'],

  // Sticker & Seal Check (5): brands that put an authenticity sticker or a factory seal on
  // their boxes. "tip" is optional, for example
  //   { name: 'Hot Toys', tip: 'The sticker is on the bottom right of the box.' },
  // Without one, the default tip shows (Console > Content > Marketplace texts,
  // HeroDrop.firsts.sticker.defaultTip). Add or remove brands freely; the name is matched to
  // the listing's brand without caring about capitals, spaces or punctuation.
  stickerBrands: [
    { name: 'Hot Toys' },
    { name: 'Bandai Tamashii Nations' },
    { name: 'Good Smile Company' },
    { name: 'Max Factory' },
    { name: 'Kotobukiya' },
    { name: 'Medicom Toy' },
    { name: 'Pop Mart' },
  ],

  // Edition Number Guard (6): two live listings with the same edition number and size (and the
  // same brand, when both have one) are the same piece when their titles are alike: at least
  // this share of the words match, after these words are left out.
  editionMinTitleLikeness: 0.6,
  editionTitleIgnoredWords: ['statue', 'figure', 'exclusive', 'edition', 'scale'],
  // The largest edition size the sell form accepts
  editionMaxSize: 1000000,

  // Photo Request (2): the angles a buyer can ask for (their words are in the translation
  // files, HeroDrop.firsts.photoRequest.angle.<id>), the longest note, and the limits.
  photoRequestAngles: ['feet', 'back', 'box-bottom', 'sticker', 'flaw', 'other'],
  photoRequestNoteMax: 60,
  photoRequestsPerBuyerPerDay: 3,
  photoRequestsOpenPerListing: 10,
  // A request the seller hasn't answered closes after this many days
  photoRequestOpenDays: 7,

  // Receipt on File (7): the longest store name, and the first year the form accepts
  receiptStoreMax: 60,
  receiptFirstYear: 1950,

  // Return Fingerprint (16): the 2 private close-ups are required from this price (in cents of
  // the marketplace currency) and optional below it. The longest spot name.
  fingerprintRequiredFromCents: 10000,
  fingerprintSpotNameMax: 40,
  // After the buyer's photos are in, the seller sends the prepaid return label within this many
  // days, and the buyer ships within this many days of getting it.
  returnLabelDays: 1,
  returnShipDays: 5,
};

module.exports = configFirsts;
