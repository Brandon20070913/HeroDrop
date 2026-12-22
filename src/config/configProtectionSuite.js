/**
 * CapeSwap protection suite (Dec 21, 2026): every dollar amount, tolerance and cap of the buyer
 * and seller protections, in this ONE file. Staging first: each part has its own server switch,
 * off unless the server's environment says "true".
 *
 * To change a number for one site without touching code, set the server setting named beside it
 * (server/api-util/capeswapProtection/settings.js reads them; a value that makes no sense is
 * ignored and the number here is used). Dollar settings are typed in dollars: 150 or 149.99.
 *
 * It builds on what was there before, and does not repeat it:
 *   Photo proof                src/util/capeswapProofCodeCore.js       the code on paper
 *   Edition Number Guard       server/api-util/capeswapFirsts          duplicate edition numbers
 *   Certificate duplicates     server/api-util/capeswapLaunchBasics    same cert on two listings
 *   Reused photo catcher       server/api-util/capeswapReview          photo fingerprints (pHash)
 *   Sealed item protection     src/config/configSealedProtection.js    box photos, returns
 *   Anti-swap, anti-scam       configAntiSwap.js, configAntiScam.js    weights, bans, labels
 *
 * Policy words that go with these are drafts. DRAFT — CHECK WITH LAWYER.
 *
 * (Plain CommonJS on purpose: the server and the website both read it.)
 */
const configProtectionSuite = {
  // ---------------------------------------------------------------- the switches
  switches: {
    // Phase 1: listings
    proofCode: 'PROTECT_PROOF_CODE',
    editionLock: 'PROTECT_EDITION_LOCK',
    flatLay: 'PROTECT_FLAT_LAY',
    certPhoto: 'PROTECT_CERT_PHOTO',
    // Phase 2: orders
    orderVault: 'PROTECT_ORDER_VAULT',
    lotCode: 'PROTECT_LOT_CODE',
    chargebacks: 'PROTECT_CHARGEBACKS',
    // Phase 3: shipping
    labelsOnly: 'PROTECT_LABELS_ONLY',
    deliveryLock: 'PROTECT_DELIVERY_LOCK',
    weightAudit: 'PROTECT_WEIGHT_AUDIT',
    // Phase 4: accounts
    banGraph: 'PROTECT_BAN_GRAPH',
    sellerCaps: 'PROTECT_SELLER_CAPS',
    // The draft words on the Seller Protection, Returns and Privacy pages for the parts that are
    // on (configProtectionSuiteWording.js). Its own switch: DRAFT, CHECK WITH LAWYER.
    draftWording: 'PROTECT_DRAFT_WORDING',
  },

  // The parts that check listings
  listingParts: ['proofCode', 'editionLock', 'flatLay', 'certPhoto'],

  // ---------------------------------------------------------------- the numbers
  // { value, setting, unit }: unit 'usd' (typed in dollars, kept in cents), 'count', 'percent'
  // or 'oz'
  numbers: {
    // 1.1 A handwritten code photo is needed for listings at or above this price ...
    proofCodeMinCents: { value: 15000, setting: 'PROTECT_PROOF_CODE_MIN_USD', unit: 'usd' },
    // ... and for every listing of a seller with fewer completed sales than this (Hero rank)
    proofCodeSalesBelow: { value: 10, setting: 'PROTECT_PROOF_CODE_SALES_BELOW', unit: 'count' },

    // 2.2 Sealed items at or above this price need a photo of the factory lot code or stamp
    lotCodeMinCents: { value: 25000, setting: 'PROTECT_LOT_CODE_MIN_USD', unit: 'usd' },

    // 3.1 Orders at or above this price ship only on a CapeSwap label
    labelsOnlyMinCents: { value: 15000, setting: 'PROTECT_LABELS_ONLY_MIN_USD', unit: 'usd' },
    // 3.2 Delivery lock (signature, no reroute): offered from the first, required from the second
    deliveryLockMinCents: { value: 15000, setting: 'PROTECT_DELIVERY_LOCK_MIN_USD', unit: 'usd' },
    deliveryLockRequiredCents: {
      value: 50000,
      setting: 'PROTECT_DELIVERY_LOCK_REQUIRED_USD',
      unit: 'usd',
    },
    // 3.3 A return is a WEIGHT_MISMATCH when it is off by more than EITHER of these
    weightPercent: { value: 5, setting: 'PROTECT_WEIGHT_PERCENT', unit: 'percent' },
    weightOz: { value: 4, setting: 'PROTECT_WEIGHT_OZ', unit: 'oz' },

    // 4.2 A new seller is capped until this many of their orders finished cleanly (paid,
    // received, the buyer's 3 days over, no refund) ...
    capEndsAtSales: { value: 2, setting: 'PROTECT_CAP_ENDS_AT_SALES', unit: 'count' },
    // ... at this many open orders at once, and this much money in open orders. An item that
    // costs more than the second number can't be bought from a capped seller at all.
    capMaxOrders: { value: 2, setting: 'PROTECT_CAP_MAX_ORDERS', unit: 'count' },
    capMaxCents: { value: 75000, setting: 'PROTECT_CAP_MAX_USD', unit: 'usd' },
  },

  // ---------------------------------------------------------------- 1. listings
  proof: {
    // What the seller writes on paper: "CS-" and 4 characters (no look-alikes), 6 in all
    codePrefix: 'CS',
    codeLength: 4,
    // A photo that fails the check can be tried again. After this many fails in a row the next
    // photo goes to the admin review queue with the reason, whatever the check says.
    failsBeforeReview: 2,
    // Listing metadata: { n, at } fails in a row
    failsKey: 'capeswapProofFails',
  },
  // Listing metadata: what a listing still needs, while the server holds it back
  // { needs: ['proof', 'flat-lay'], at, closed: true when this closed it }
  holdKey: 'capeswapProtectionHold',
  // Listing metadata: this listing was already for sale when a check was switched on
  // { price: 16000, images: ['<image id>', ...], rules: ['proofCode', ...], at }. While its price
  // and photos are still these, those checks leave it alone (existingListings.js)
  existingKey: 'capeswapProtectionExisting',
  // The close-up photos a listing can need. The seller points at one of the listing's own
  // photos for each: public data { capeswapProtectionPhotos: { edition: '<image id>', ... } }
  photos: {
    key: 'capeswapProtectionPhotos',
    slots: ['edition', 'flatLay', 'certLabel'],
    // A photo the seller already put in one of these photo slots (configCapeSwapTrust.js)
    // counts, until they pick another
    fromSlots: { edition: ['edition-number'], flatLay: ['contents', 'parts'], certLabel: [] },
  },
  edition: {
    // A statue needs its edition number (or the seller's "it isn't numbered") when its listing
    // field "editionType" says "numbered" ...
    typeKey: 'editionType',
    numberedType: 'numbered',
    // ... or its title names one of these makers of numbered statues (whole words, capitals and
    // punctuation don't matter)
    makers: [
      'Sideshow',
      'Prime 1',
      'XM Studios',
      'Iron Studios',
      'Queen Studios',
      'Tweeterhead',
      'Gentle Giant',
      'Bowen Designs',
      'Weta Workshop',
      'First 4 Figures',
      'Infinity Studio',
      'JND Studios',
      'Blitzway',
      'PCS Collectibles',
    ],
    // Public data: true when the seller says the piece has no edition number
    notNumberedKey: 'capeswapNotNumbered',
  },
  flatLay: {
    // Opened items that need the flat-lay photo: LEGO sets, and 1/6 (12 inch) figures
    categories: ['lego-sets', 'action-figures'],
    // For action figures, only these scales (the "figureScale" listing field)
    figureScales: ['sixth-scale', '12-inch'],
    figureCategory: 'action-figures',
  },
  parts: {
    // "Complete" or "Missing parts" is the listing's own answer about its contents (public data
    // "contents"). What is missing is saved beside it, as public text:
    key: 'capeswapMissingParts',
    missingMin: 3,
    missingMax: 300,
  },

  // ---------------------------------------------------------------- 2. orders
  vault: {
    // Order metadata: { n, head, seen } how many entries the vault holds and the last one's hash
    key: 'capeswapVault',
  },
  lotCode: {
    slot: 'lotCode',
    // Order metadata: { photo: { photoKey, at, sha }, tries }. How the comparison came out is in
    // private storage (stampChecks.js), because the buyer can read the order.
    returnKey: 'capeswapReturnLotCode',
  },
  chargeback: {
    // Order metadata: { id, status, stateBefore, hold, ... }: only what freezes the order. The
    // reason, the amount and the bank's date are in private storage (chargebacks.js).
    key: 'capeswapChargeback',
    // Server settings (names only): Stripe's signing secret for the notices, and a restricted
    // Stripe key with "write" on Disputes and Files, used only for the evidence pack
    webhookSecretSetting: 'STRIPE_DISPUTE_WEBHOOK_SECRET',
    stripeKeySetting: 'PROTECT_DISPUTES_STRIPE_KEY',
  },

  // ---------------------------------------------------------------- 3. shipping
  labelsOnly: {
    // Order metadata: { at, by } an admin let this one order ship on another label (a box the
    // label company has no price for, say)
    allowedKey: 'capeswapOwnLabelAllowed',
  },
  delivery: {
    // Order metadata: { wanted, wantedBy, wantedAt, applied: { level, carrier, service,
    // signature, noReroute, at } }: who asked for it, and what the label really has.
    // The label company can ask UPS and USPS for a signature. It has no option for UPS "Direct
    // Delivery Only" (no address change through UPS My Choice), and CapeSwap labels have no
    // FedEx, so noReroute is saved as false: never written down as something it isn't.
    key: 'capeswapDeliveryLock',
  },
  weight: {
    flag: 'WEIGHT_MISMATCH',
    // Order metadata: { flag, outboundOz, returnOz, diffOz, diffPercent, at, clearedAt, clearedBy }
    key: 'capeswapWeightAudit',
    // The carriers whose own measured weight the label company can give (not USPS)
    carriers: ['ups', 'fedex'],
  },

  // ---------------------------------------------------------------- 4. accounts
  bans: {
    // Why an account can be banned with its identifiers remembered
    reasons: ['swap-fraud', 'counterfeit', 'chargeback-abuse'],
    // Private storage: who was banned, why, by whom, and what was put on Stripe's block lists.
    // (The keyed hashes are in the list of the anti-scam layer, configAntiScam.js "burner".)
    fileName: 'banned-accounts',
    maxBans: 5000,
    // A restricted Stripe key with "write" on Radar (value lists) and "read" on Connect
    // accounts (the payout bank's fingerprint). Without it nothing is put on Stripe's lists,
    // and payout banks aren't compared.
    radarKeySetting: 'PROTECT_RADAR_STRIPE_KEY',
    // Orders read for a banned account's cards and connections
    maxOrders: 10,
  },
  caps: {
    // User metadata: the founding seller mark has no caps, like the other new-seller limits
    foundingKey: 'foundingSeller',
  },
  payoutHold: {
    // Order metadata: { state: 'asked'|'held'|'released', why, at, by }
    key: 'capeswapPayoutHold',
    reasons: ['bank-dispute', 'weight-mismatch', 'account-check', 'admin'],
    // Prepared only: nothing is held, reserved or taken back until this server setting says
    // "true" AND the developer review is done
    setting: 'PROTECT_PAYOUT_HOLDS',
    // The first process version with the hold steps (ext/protection-suite). Until it is set, a
    // hold can only be asked for: the order's own timers can't be stopped.
    versionSetting: 'PROTECT_HOLDS_FROM_PROCESS_VERSION',
    // A restricted Stripe key with "write" on transfers, for taking money back
    stripeKeySetting: 'PROTECT_TRANSFERS_STRIPE_KEY',
  },
};

module.exports = configProtectionSuite;
