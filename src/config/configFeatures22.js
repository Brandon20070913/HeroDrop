// CapeSwap "22 features": one on/off switch for each feature, and the numbers and lists they
// use. The website and the server both read this file.
//
// To turn a feature on or off:
// - here: change its "enabled" to true or false, save, and deploy; or
// - without a code change: on the server (Render > Environment, or the .env file on your own
//   computer) add FEATURE_<ID>_ENABLED=true or =false, where <ID> is the feature's id in
//   capitals with underscores. For example FEATURE_DEAL_BLOCKER_ENABLED=false turns off the
//   off-site deal blocker. Then restart the server (Render does this by itself after "Save
//   changes"). The server's setting wins over this file.
//
// Off means fully hidden: no buttons, no notes, and the feature's server addresses answer
// "not found".
//
// Features marked "money: true" change what someone pays or is paid. They were built switched
// off. The owner switched them all on on Dec 9, 2026, before a Sharetribe developer's review,
// so try them on a test site before real customers use them. To turn one off again without a
// code change: its own FEATURE_<ID>_ENABLED=false line on the server.
//
// (The file ends with "module.exports" on purpose: that is the form the server can read.
// Keep it a plain list of settings.)
const configFeatures22 = {
  features: [
    // Batch 1: safety
    { number: 1, id: 'dealBlocker', name: 'Off-site deal blocker', batch: 1, enabled: true },
    { number: 2, id: 'verifiedLinks', name: 'Verified collector links', batch: 1, enabled: true },
    { number: 3, id: 'sellerLimits', name: 'New seller limits', batch: 1, enabled: true },
    { number: 4, id: 'priceCheck', name: 'Too-good-to-be-true check', batch: 1, enabled: true },
    { number: 5, id: 'blockReport', name: 'Block and report', batch: 1, enabled: true },
    // Shared piece: new listings wait until the server has checked them. It does nothing until
    // "listing approval" is switched on in Sharetribe Console: only then do new listings wait
    // as "pending approval", and the server approves the clean ones within a minute.
    { number: 0, id: 'reviewGate', name: 'Listing review gate', batch: 1, enabled: true },
    // Batch 2: quick wins
    { number: 10, id: 'giftOrders', name: 'Send as a gift', batch: 2, enabled: true },
    { number: 12, id: 'shipsTo', name: 'Ships to my country', batch: 2, enabled: true },
    { number: 16, id: 'shopMakeover', name: 'Shop makeover', batch: 2, enabled: true },
    { number: 18, id: 'shareKit', name: 'Share kit', batch: 2, enabled: true },
    { number: 21, id: 'factTags', name: 'Collector fact tags', batch: 2, enabled: true },
    { number: 22, id: 'shelfShots', name: 'Shelf shot reviews', batch: 2, enabled: true },
    { number: 24, id: 'pickHeroes', name: 'Pick your heroes', batch: 2, enabled: true },
    { number: 27, id: 'searchSnippets', name: 'Google search snippets', batch: 2, enabled: true },
    // Posts nothing until DISCORD_NEW_LISTINGS_WEBHOOK is set on the server.
    { number: 30, id: 'discordFeed', name: 'Discord new-listing feed', batch: 2, enabled: true },
    // Batch 3: checkout and growth. The four money features are on (see the note at the top).
    { number: 7, id: 'bundles', name: 'Bundle and save', batch: 3, money: true, enabled: true },
    { number: 9, id: 'localPickup', name: 'Local pickup with a code', batch: 3, enabled: true },
    // Sends nothing until the email settings (CAPESWAP_EMAIL_...) are set on the server.
    { number: 11, id: 'cartReminder', name: 'Cart reminder email', batch: 3, enabled: true },
    {
      number: 14,
      id: 'shopSales',
      name: 'Shop sales and codes',
      batch: 3,
      money: true,
      enabled: true,
    },
    {
      number: 28,
      id: 'creatorCodes',
      name: 'Creator codes',
      batch: 3,
      money: true,
      enabled: true,
    },
    {
      number: 29,
      id: 'sellerInvites',
      name: 'Seller invite reward',
      batch: 3,
      money: true,
      enabled: true,
    },
  ],

  // New seller limits (3): until a seller has this many completed sales ...
  newSellerSales: 3,
  // ... they can have at most this many open listings ...
  newSellerMaxListings: 10,
  // ... and none priced over this, in cents ($500).
  newSellerMaxPriceCents: 50000,
  // The form starts to mention the listing limit this many listings before it is reached.
  newSellerWarnWithin: 3,

  // Too-good-to-be-true check (4): a price under this percent of the retail price gets a
  // "Typo?" note, and waits for review if it is published anyway.
  lowPricePercent: 40,

  // Verified collector links (2): the places a seller can link. The words for each are in
  // Console > Content > Marketplace texts, HeroDrop.safety.links.platform.<id>.
  linkPlatforms: ['instagram', 'reddit', 'discord', 'whatnot'],

  // Block and report (5): the reasons a member can pick, and how many people one member
  // can block.
  reportReasons: ['fake-or-bootleg', 'scam', 'rude-or-abusive', 'offensive-photo', 'other'],
  maxBlocked: 200,

  // Off-site deal blocker (1): links to these sites are fine in a chat message (CapeSwap
  // itself and the carriers' tracking pages). Every other link is stopped.
  allowedLinkHosts: [
    'capeswap.com',
    'usps.com',
    'ups.com',
    'fedex.com',
    'dhl.com',
    'canadapost-postescanada.ca',
    'royalmail.com',
  ],

  // Send as a gift (10): the longest gift message, in characters.
  giftMessageMax: 250,

  // Ships to my country (12): the choices a seller has, in the order shown. The first one is
  // what a listing gets when the seller picks nothing. Launch rule (Dec 18, 2026): United
  // States only. With one choice the sell form shows a plain "Ships within the United States
  // only." line instead of a question. To offer 'us-canada' and 'worldwide' again, add them
  // here AND to SHIPS_TO_OFFERED in src/util/capeswapShipsToCore.js.
  shipsToOptions: ['us-only'],

  // Shop makeover (16): the longest shop notice, in characters, and how many listings a
  // seller can pin to the top of their shop.
  shopNoticeMax: 80,
  shopMaxPinned: 4,

  // Collector fact tags (21): the tags a seller can pick, and the longest key issue note.
  factTags: ['key-issue', 'retired', 'exclusive', 'chase', 'variant-cover'],
  keyIssueNoteMax: 60,

  // Shelf shot reviews (22): photos per review, how many approved photos the home page row
  // needs before it shows, and how many it shows at most.
  shelfShotsPerReview: 2,
  shelfShotsHomeMin: 4,
  shelfShotsHomeMax: 12,

  // Bundle and save (7): the largest bundle discount a seller can set, in percent; the
  // largest extra-item shipping fee, in cents ($50); and how many items one bundle can hold.
  bundleMaxPercent: 50,
  bundleMaxExtraShippingCents: 5000,
  bundleMaxItems: 10,

  // Local pickup (9): wrong tries before the handoff code locks, and for how many minutes.
  pickupCodeTries: 5,
  pickupLockMinutes: 60,
  // The longest pickup area ("Austin, TX") and pickup address a seller can type.
  pickupAreaMax: 60,
  pickupAddressMax: 200,

  // Cart reminder email (11): hours an item sits in a cart before the one reminder, and how
  // many items one email lists at most.
  cartReminderHours: 24,
  cartReminderMaxItems: 6,
  // How often the server looks at the carts (minutes), the most reminder emails one look
  // sends, and how many "already reminded" items are remembered per buyer.
  cartReminderEveryMinutes: 60,
  cartReminderMaxPerRun: 100,
  cartReminderKeepSent: 200,

  // Shop sales and codes (14): the smallest and largest percent off, the longest sale in
  // days, how many codes a seller can have, and the length of a code.
  saleMinPercent: 5,
  saleMaxPercent: 70,
  saleMaxDays: 60,
  shopMaxCodes: 10,
  shopCodeMinLength: 4,
  shopCodeMaxLength: 20,

  // Creator codes (28): what a first-time buyer saves with a creator's code, in cents ($5).
  // It comes out of CapeSwap's fee, so the order's items must cost at least this much
  // ($50, where the 10% fee is $5) for the code to work.
  creatorCodeOffCents: 500,
  creatorCodeMinOrderCents: 5000,
  // The store credit a creator earns per completed order, in cents, when you set none ($5).
  creatorCreditCents: 500,
  // How many creator codes can exist at once.
  creatorMaxCodes: 50,
  // The most store credit one completed order can give a creator, in cents
  creatorMaxCreditCents: 5000,

  // Seller invite reward (29): completed sales the invited seller needs, the fee both
  // sellers then pay (percent of the item price), and for how many days.
  inviteSalesNeeded: 3,
  inviteFeePercent: 5,
  inviteRewardDays: 60,
  // An invite link counts for an account made at most this many days ago, and one seller
  // can have this many invited sellers on their list.
  inviteClaimDays: 7,
  inviteMaxInvited: 100,
};

module.exports = configFeatures22;
