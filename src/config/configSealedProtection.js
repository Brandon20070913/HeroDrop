// CapeSwap sealed item protection (December 2026): the settings of that job.
//
// One switch, a server setting on Render: SEALED_PROTECTION=true. Without it (or with anything
// else in it) the site looks and works as it did before, and every order keeps today's steps.
//
// While it is on:
//   - Every new order starts on the purchase process version behind the alias below (it has the
//     return steps). Orders placed before keep their own version and their own rules.
//   - Sealed items: the "Factory sealed" line, the checkout checkbox, box photos before shipping,
//     and the unboxing video for claims.
//   - Every claim: no refund until the return is back and checked.
//   - The buyer record for sellers, "Only sell to trusted buyers", and the Guarantee line.
//
// A second server setting tells the site which process version has the return steps, because
// each Sharetribe environment (Dev, Test, Live) numbers its versions itself:
//   CLAIMS_FROM_PROCESS_VERSION=<the version number the claims process got>
// Without it the switch stays off, whatever SEALED_PROTECTION says.
//
// (The file ends with "module.exports" on purpose: the server reads it too. Keep it a plain list
// of settings.)
const configSealedProtection = {
  setting: 'SEALED_PROTECTION',
  // The promise first, by the Guarantee button on the item page (Rival Radar, finding 11):
  // "Get the item as described or your money back. See what a claim needs." in place of "Claims
  // need proof ...". GUARANTEE_PROMISE_LINE=true on Render. For staging only until CapeSwap's
  // lawyer has approved the words: do not set it on production before that.
  promiseSetting: 'GUARANTEE_PROMISE_LINE',
  fromVersionSetting: 'CLAIMS_FROM_PROCESS_VERSION',

  // The process version with the return steps (ext/sealed-protection/default-purchase)
  processAlias: 'default-purchase/claims-1',
  // The aliases new orders are moved off while the switch is on
  replacesAliases: [
    'default-purchase/release-1',
    'default-purchase/offers-1',
    'default-purchase/offers-2',
    'default-purchase/klarna-1',
  ],
  // Staging tests only: the same steps with minutes instead of days. The server setting
  // CLAIMS_PROCESS_ALIAS can name it; production never sets it.
  aliasSetting: 'CLAIMS_PROCESS_ALIAS',
  testAlias: 'default-purchase/claims-test',

  // The days of a return. The timers themselves are in the process file; a test checks that
  // these numbers match it.
  days: {
    // The seller adds a prepaid return label within this many days of the approval
    returnLabel: 2,
    // The buyer ships the return within this many days of the label being ready
    returnShip: 5,
    // The seller opens the return and says whether it matches within this many days of delivery
    returnCheck: 2,
    // A return that tracking never shows delivered goes to CapeSwap after this many days
    returnDelivery: 21,
    // CapeSwap decides a return it reviews within this many days, or the buyer is refunded
    returnReview: 14,
  },

  // Sealed items: the photos of the sealed box the seller adds before shipping. Every slot is
  // needed, except "edition" when the item has no edition number.
  boxPhotoSlots: [
    'front',
    'back',
    'left',
    'right',
    'top',
    'bottom',
    'seal',
    'barcode',
    'edition',
  ],
  optionalBoxPhotoSlots: ['edition'],
  // The tamper-evident sticker number (optional): this many characters at most
  stickerMax: 40,

  // The claim reasons that need the unboxing video on a sealed item (the claim form's reasons
  // are in configCapeSwapTrust.js). "Never arrived" goes by tracking instead.
  videoReasons: ['not-as-described', 'fake', 'damaged', 'other', 'missing-parts', 'wrong-item'],
  noVideoReason: 'not-arrived',
  // Two more reasons on the claim form of orders on the claims process (Fix 1 names them).
  // Seller badges count any reason they don't know as "not as described", which these are.
  extraClaimReasons: ['missing-parts', 'wrong-item'],
  // Video links: only these sites (and their subdomains)
  videoHosts: [
    'youtube.com',
    'youtu.be',
    'drive.google.com',
    'photos.google.com',
    'photos.app.goo.gl',
    'icloud.com',
    'share.icloud.com',
    'dropbox.com',
    'vimeo.com',
  ],
  videoLinkMax: 500,

  // Return photos: the seller's photos of the returned package, and their limit
  returnPhotosMax: 6,
  // Return labels: a PDF or a picture, this big at most
  labelMaxBytes: 10 * 1024 * 1024,

  // Only sell to trusted buyers
  trusted: {
    // The listing price must be at least this much (in cents) to turn it on
    minPriceInCents: 50000,
    // Trusted = at least this many completed purchases, and no lost claims
    minCompletedPurchases: 3,
    // The listing's public data key (true when the seller turned it on)
    listingKey: 'capeswapTrustedOnly',
  },

  // Where things are kept. Order metadata is written by CapeSwap's server only.
  keys: {
    // order metadata: { sealed: true, checkedAt, text } the buyer's checkout checkbox
    sealedAck: 'capeswapSealedAck',
    // order protected data: the same "yes" the buyer sent (read by the emails)
    sealedAckProtected: 'capeswapSealed',
    // order metadata: { photos: { slot: { photoKey, at } }, sticker, doneAt }
    boxPhotos: 'capeswapBoxPhotos',
    // order metadata: { reason, videoUrl, at, outcome, decidedAt, ... } the claim
    claim: 'capeswapClaim',
    // order metadata: { labelKey, labelType, at, by } the return label
    returnLabel: 'capeswapReturnLabel',
    // order metadata: { carrier, trackingNumber, at, deliveredAt } the return's tracking
    returnTracking: 'capeswapReturnTracking',
    // order metadata: { matches, videoUrl, photos: [{ photoKey, at }], note, at } the check
    returnCheck: 'capeswapReturnCheck',
  },
};

module.exports = configSealedProtection;
