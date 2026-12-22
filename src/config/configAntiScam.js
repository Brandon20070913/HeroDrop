/**
 * CapeSwap anti-scam layers (Dec 20, 2026): six more ways to protect sellers of valuable
 * collectibles. Each layer has its own server switch, off unless the server's environment says
 * "true", and staging only until Brandon approves:
 *
 *   1. weightMatch      ANTI_SCAM_WEIGHT_MATCH      outbound and return package weights compared
 *   2. lockedNumbers    ANTI_SCAM_LOCKED_NUMBERS    cert, edition and serial numbers on the
 *                                                   listing, frozen on the order at checkout
 *   3. burnerBlock      ANTI_SCAM_BURNER_BLOCK      a banned buyer's card, address or phone
 *                                                   can't buy again from a new account
 *   4. labelReturns     ANTI_SCAM_LABEL_RETURNS     returns ship only on a CapeSwap label
 *   5. buyerIdCheck     ANTI_SCAM_BUYER_ID_CHECK    a first-time buyer of an item of $250 or
 *                                                   more checks their ID once (Stripe Identity)
 *   6. noPartialPerk    ANTI_SCAM_NO_PARTIAL_PERK   "No partial-refund fishing" on the seller pages
 *
 * Layers 1 and 4 work on the return steps of the claims process, so they also need
 * SEALED_PROTECTION on (server/api-util/capeswapClaims/switches.js). Layer 4 also needs CapeSwap
 * labels (CAPESWAP_LABELS_ENABLED), layer 3 a hash secret and private storage, and layer 5 a
 * Stripe key that can start ID checks. Without what they need they stay off.
 *
 * Policy words are drafts. TODO: Brandon + lawyer review before prod.
 */
const configAntiScam = {
  switches: {
    weightMatch: 'ANTI_SCAM_WEIGHT_MATCH',
    lockedNumbers: 'ANTI_SCAM_LOCKED_NUMBERS',
    burnerBlock: 'ANTI_SCAM_BURNER_BLOCK',
    labelReturns: 'ANTI_SCAM_LABEL_RETURNS',
    buyerIdCheck: 'ANTI_SCAM_BUYER_ID_CHECK',
    noPartialPerk: 'ANTI_SCAM_NO_PARTIAL_PERK',
  },

  // 1. A return is flagged when its weight differs from the outbound package by more than BOTH
  //    the ounces and the percent below (so a few ounces of packing on a light item, or a
  //    percent or two on a heavy one, never flag on their own).
  weight: {
    mismatchPercent: 15,
    mismatchOz: 4,
    // What a seller or buyer may type: ounces, up to 150 lb
    maxOz: 2400,
    // The order's metadata key (written by the server only)
    key: 'capeswapWeights',
  },

  // 2. The numbers frozen on an order. The cert (grading company and number) and the edition
  //    number already have listing fields; the serial or barcode is new.
  lockedNumbers: {
    certCompanies: ['CGC', 'PSA', 'CBCS', 'AFA'],
    serialMax: 40,
    // The listing's public data key of the new field
    serialKey: 'capeswapSerialOrBarcode',
    // The order's metadata key for the frozen copy (written once by the server)
    snapshotKey: 'capeswapLockedNumbers',
  },

  // 3. What is remembered about a banned buyer: keyed hashes only, never a card number
  burner: {
    // Server setting with the secret the hashes are made with (HMAC-SHA256). Without it the
    // layer stays off.
    secretSetting: 'ANTI_SCAM_HASH_SECRET',
    // Server setting with a Stripe key that can read payments (a restricted key with "read" on
    // PaymentIntents and PaymentMethods): the card's fingerprint. Without it, cards aren't
    // checked; addresses and phones still are.
    stripeKeySetting: 'ANTI_SCAM_STRIPE_KEY',
    // Private storage (R2, never public): the list, and checkouts stopped for review
    listName: 'blocked-identifiers',
    reviewName: 'checkout-reviews',
    // (email and bank: only for accounts an admin banned, protection suite 4.1)
    kinds: ['card', 'address', 'phone', 'email', 'bank'],
    maxEntries: 20000,
    maxReviews: 500,
  },

  // 4. A CapeSwap return label: the note on its shipment, so a price for one order's return
  //    can't buy another's label
  labelReturns: {
    labelNotePrefix: 'capeswap-return:',
  },

  // 5. The ID check
  buyerId: {
    // Server setting to change the amount, in cents (default $250)
    minCentsSetting: 'ANTI_SCAM_BUYER_ID_MIN_CENTS',
    minCents: 25000,
    // Server setting with a Stripe key that can start and read ID checks (a restricted key with
    // "write" on Identity VerificationSessions)
    stripeKeySetting: 'ANTI_SCAM_IDENTITY_KEY',
    // The user's metadata key set once the check passed (written by the server only)
    verifiedKey: 'capeswapBuyerIdVerified',
  },
};

module.exports = configAntiScam;
