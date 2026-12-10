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
// Features marked "money: true" change what someone pays or is paid. They ship switched off
// and stay off until a Sharetribe developer has reviewed them.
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
    // Shared piece: new listings wait until the server has checked them. It needs "listing
    // approval" switched on in Sharetribe Console first, so it starts off.
    { number: 0, id: 'reviewGate', name: 'Listing review gate', batch: 1, enabled: false },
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
};

module.exports = configFeatures22;
