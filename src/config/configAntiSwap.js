// CapeSwap anti-swap, round 2 (December 2026): five gaps in Seller Protection, closed on staging
// first. The settings of that job.
//
// One switch, a server setting on Render: ANTI_SWAP_PLUS=true. It works only while the sealed
// item protection is on too (SEALED_PROTECTION=true and CLAIMS_FROM_PROCESS_VERSION), because it
// builds on that protection's order steps. Without it (or with anything else in it) the site
// looks and works exactly as before.
//
// While it is on:
//   1. Open or loose items of $150 or more: the seller adds packing photos (the item and
//      everything that comes with it, laid out) before the order can be marked shipped, plus an
//      optional numbered tamper tag. A claim on an order of $150 or more needs the buyer's
//      unboxing video, the same as a factory sealed item ("never arrived" excepted).
//   2. "Only sell to trusted buyers" can be turned on for listings of $150 or more (not only
//      $500). The $500 signature and insurance rule does not change.
//   3. Claim photos must be original and unaltered. The claim form says so, and the server keeps
//      each photo's fingerprints (SHA-256) and the original file's camera details next to it.
//   4. The Seller Protection page explains chargebacks, and admins get one evidence page per
//      order to answer a Stripe dispute.
//   5. Seller Protection on the home page, and a public /sell page for people not signed in.
//
// TODO: Brandon + lawyer review before prod. The new rules and their words are drafts.
//
// (The file ends with "module.exports" on purpose: the server reads it too. Keep it a plain list
// of settings.)
const configAntiSwap = {
  setting: 'ANTI_SWAP_PLUS',

  // $150, in cents: packing photos, the unboxing video for claims, and "Only sell to trusted
  // buyers" start at this item price. The item price is the order's item lines without shipping
  // (capeswapShipPhotoCore.itemPriceCentsOf), or the listing price on the sell form.
  minCents: 15000,

  // The photos of an open or loose item the seller adds before shipping. Every slot is needed.
  packingPhotoSlots: ['front', 'back', 'accessories', 'packed'],
  // The numbered tamper-evident tag (optional): this many characters at most, the same rule as
  // the sealed box's tamper sticker
  tagMax: 40,

  // Claim photos: what the browser says about the file the member picked, before it was made
  // smaller. Sent as JSON in this request header, at most this many characters.
  originalHeader: 'X-CapeSwap-Original',
  originalHeaderMax: 1500,

  keys: {
    // order metadata: { photos: { slot: { photoKey, at, original } }, tag, doneAt }
    packingPhotos: 'capeswapPackingPhotos',
  },
};

module.exports = configAntiSwap;
