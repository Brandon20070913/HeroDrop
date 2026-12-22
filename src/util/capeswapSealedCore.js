/**
 * CapeSwap sealed item protection: the rules of Fixes 1, 2, 4 and 5, with no Sharetribe calls so
 * they can be tested. Shared by the server (the checks it makes before an order starts, ships or
 * gets a claim) and the website (what it shows). The numbers are in
 * src/config/configSealedProtection.js.
 *
 *   isFactorySealed       Fix 1: is the listing a factory sealed item?
 *   videoLinkOf           Fix 1: a cleaned unboxing video link, or null
 *   claimRefusalOf        Fix 1: why a claim can't be filed (no video, "never arrived" with
 *                         tracking that shows delivered), or null
 *   boxPhotosStateOf      Fix 2: which box photos are saved and which are still missing
 *   buyerRecordOf         Fix 4: a buyer's completed purchases, claims filed and claims lost
 *   isTrustedRecord       Fix 5: does that record make a trusted buyer?
 *   trustedOnlyApplies    Fix 5: does "Only sell to trusted buyers" apply to this listing?
 */
const settings = require('../config/configSealedProtection');
const antiSwapSettings = require('../config/configAntiSwap');
const LOT_SLOT = require('../config/configProtectionSuite').lotCode.slot;
const claimsCore = require('./capeswapClaimsCore');

const SEALED_BOX = 'sealed';
const NOT_SEALED_BOXES = ['opened', 'no-box'];
const SEALED_CONDITION = 'new-sealed';

const isText = v => typeof v === 'string' && v.trim().length > 0;

/**
 * A factory sealed item: Box "Sealed", or Condition "New / Sealed" when the seller didn't answer
 * Box (the sell form skips Box for comics). Box "Opened" or "No box" is never sealed.
 *
 * @param {Object?} publicData the listing's public data
 * @returns {boolean}
 */
const isFactorySealed = publicData => {
  const pub = publicData || {};
  if (pub.box === SEALED_BOX) {
    return true;
  }
  if (NOT_SEALED_BOXES.includes(pub.box)) {
    return false;
  }
  return pub.condition === SEALED_CONDITION;
};

const hostAllowed = host => {
  const h = `${host || ''}`.toLowerCase().replace(/^www\./, '');
  return settings.videoHosts.some(allowed => h === allowed || h.endsWith(`.${allowed}`));
};

/**
 * A video link from one of the allowed sites (YouTube, Google Drive or Photos, iCloud, Dropbox,
 * Vimeo), as https, or null.
 *
 * @param {string?} raw what the member typed
 * @returns {string|null}
 */
const videoLinkOf = raw => {
  if (!isText(raw)) {
    return null;
  }
  const text = raw.trim();
  if (text.length > settings.videoLinkMax || /\s/.test(text)) {
    return null;
  }
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch (e) {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return null;
  }
  if (url.username || url.password || !hostAllowed(url.hostname)) {
    return null;
  }
  url.protocol = 'https:';
  return url.toString();
};

/**
 * Does a claim with this reason need the unboxing video on a sealed item?
 *
 * @param {string?} reasonType the claim form's reason
 * @returns {boolean}
 */
const claimNeedsVideo = reasonType => reasonType !== settings.noVideoReason;

/**
 * Why CapeSwap's server refuses to file this claim, or null when it can be filed.
 *   'video-needed'          a sealed item, a reason other than "never arrived", and no good
 *                           video link
 *   'tracking-delivered'    "never arrived", but the carrier's tracking shows it delivered
 *
 * @param {Object} params
 * @param {boolean} params.sealed the listing is factory sealed
 * @param {boolean?} params.videoRequired anti-swap round 2: the order is $150 or more, so the
 *   video is needed even when the item isn't sealed (capeswapAntiSwapCore.claimNeedsVideoFor)
 * @param {string?} params.reasonType the claim form's reason
 * @param {string?} params.videoUrl the video link the buyer gave
 * @param {boolean} params.trackingDelivered the order is in "carrier-delivered" (tracking says
 *   delivered)
 * @returns {string|null}
 */
const claimRefusalOf = ({
  sealed,
  videoRequired = false,
  reasonType,
  videoUrl,
  trackingDelivered,
}) => {
  if (reasonType === settings.noVideoReason) {
    return trackingDelivered ? 'tracking-delivered' : null;
  }
  if ((sealed || videoRequired === true) && claimNeedsVideo(reasonType) && !videoLinkOf(videoUrl)) {
    return 'video-needed';
  }
  return null;
};

/**
 * The box photos saved on the order, and which slots are still missing.
 *
 * @param {Object?} saved the order's metadata capeswapBoxPhotos
 * @param {Object?} options { hasEdition: false to make "edition" optional, lotCode: true when a
 *   photo of the factory stamp is needed too (protection suite, PROTECT_LOT_CODE) }
 * @returns {{ slots: Array<{ slot, saved, optional }>, missing: string[], done: boolean,
 *   sticker: string|null }}
 */
const boxPhotosStateOf = (saved, { hasEdition = false, lotCode = false } = {}) => {
  const photos = saved && typeof saved.photos === 'object' && saved.photos ? saved.photos : {};
  // The factory stamp has a place when it is needed, or was photographed already
  const withStamp = lotCode || !!photos[LOT_SLOT];
  const names = withStamp ? [...settings.boxPhotoSlots, LOT_SLOT] : settings.boxPhotoSlots;
  const slots = names.map(slot => {
    const optional =
      (settings.optionalBoxPhotoSlots.includes(slot) && !hasEdition) ||
      (slot === LOT_SLOT && !lotCode);
    const photo = photos[slot];
    return { slot, optional, saved: !!(photo && isText(photo.photoKey)) };
  });
  const missing = slots.filter(s => !s.optional && !s.saved).map(s => s.slot);
  return {
    slots,
    missing,
    done: missing.length === 0,
    sticker: isText(saved?.sticker) ? saved.sticker.trim() : null,
  };
};

/**
 * A cleaned tamper sticker number: letters, digits, spaces and dashes, or '' to clear it.
 *
 * @param {string?} raw
 * @returns {string|null} null when it is not acceptable
 */
const stickerOf = raw => {
  if (raw == null || `${raw}`.trim() === '') {
    return '';
  }
  const text = `${raw}`.trim();
  return text.length <= settings.stickerMax && /^[A-Za-z0-9 #._-]+$/.test(text) ? text : null;
};

const stepsOf = tx => {
  const steps = (tx?.attributes || tx || {}).transitions;
  return Array.isArray(steps) ? steps.map(s => s?.transition).filter(isText) : [];
};

// The steps into "received": the order completed and the seller was paid
const RECEIVED_STEPS = [
  'transition/mark-received',
  'transition/auto-mark-received',
  'transition/mark-received-from-purchased',
  'transition/mark-received-after-carrier-delivered',
  'transition/auto-mark-received-after-carrier-delivered',
  'transition/mark-received-from-disputed',
  ...claimsCore.PAYOUT_STEPS,
];
const looksLikeRefund = name => /cancel|refund/.test(name);

/**
 * A buyer's record, from their orders (as Sharetribe sends them, with attributes.transitions and
 * metadata) and the stars of the reviews sellers gave them.
 *
 *   completedPurchases  orders that completed without a claim the buyer won or a refund
 *   claimsFiled         orders where the buyer opened a claim
 *   claimsLost          claims decided for the seller (denied, a return not shipped in time, a
 *                       swapped return). A claim the server refused to file (no video, tracking
 *                       shows delivered) is not a claim and is not counted.
 *   rating              { average (one decimal), count } of the sellers' reviews, or null
 *
 * @param {Array<Object>} orders the buyer's orders
 * @param {Array<number>?} ratings the stars (1 to 5) of reviews of this buyer
 * @returns {{ completedPurchases: number, claimsFiled: number, claimsLost: number,
 *   rating: { average: number, count: number }|null }}
 */
const buyerRecordOf = (orders, ratings = []) => {
  const list = Array.isArray(orders) ? orders : [];
  let completedPurchases = 0;
  let claimsFiled = 0;
  let claimsLost = 0;
  list.forEach(tx => {
    const names = stepsOf(tx);
    const claimMeta = (tx?.attributes?.metadata || {})[settings.keys.claim] || {};
    const filed = names.some(n => claimsCore.CLAIM_OPEN_STEPS.includes(n));
    const lost = names.some(n => claimsCore.CLAIM_LOST_STEPS.includes(n));
    const refunded = names.some(looksLikeRefund);
    const received = names.some(n => RECEIVED_STEPS.includes(n));
    if (filed) {
      claimsFiled += 1;
    }
    if (lost || claimMeta.outcome === 'lost') {
      claimsLost += 1;
    }
    if (received && !refunded && !filed) {
      completedPurchases += 1;
    }
  });
  const stars = (Array.isArray(ratings) ? ratings : []).filter(
    r => Number.isInteger(r) && r >= 1 && r <= 5
  );
  const rating =
    stars.length > 0
      ? {
          average: Math.round((stars.reduce((a, b) => a + b, 0) / stars.length) * 10) / 10,
          count: stars.length,
        }
      : null;
  return { completedPurchases, claimsFiled, claimsLost, rating };
};

/**
 * Trusted: at least 3 completed purchases and no lost claims.
 *
 * @param {Object?} record buyerRecordOf's answer
 * @returns {boolean}
 */
const isTrustedRecord = record =>
  !!record &&
  record.completedPurchases >= settings.trusted.minCompletedPurchases &&
  record.claimsLost === 0;

/**
 * What a buyer still needs to become trusted: { purchasesNeeded, hasLostClaim }.
 *
 * @param {Object?} record
 */
const trustedGapOf = record => ({
  purchasesNeeded: Math.max(
    0,
    settings.trusted.minCompletedPurchases - (record?.completedPurchases || 0)
  ),
  hasLostClaim: (record?.claimsLost || 0) > 0,
});

/**
 * Can this price carry "Only sell to trusted buyers"? $500 or more, or $150 or more while the
 * anti-swap round 2 switch is on (configAntiSwap.js).
 *
 * @param {Object?} price { amount (cents), currency }
 * @param {Object?} options { antiSwap: true while ANTI_SWAP_PLUS is on }
 * @returns {boolean}
 */
const priceAllowsTrustedOnly = (price, { antiSwap = false } = {}) =>
  !!price &&
  price.currency === 'USD' &&
  Number.isInteger(price.amount) &&
  price.amount >= (antiSwap ? antiSwapSettings.minCents : settings.trusted.minPriceInCents);

/**
 * Does "Only sell to trusted buyers" apply to this listing? On, and the price is $500 or more
 * ($150 or more while the anti-swap round 2 switch is on).
 *
 * @param {Object?} attributes the listing's attributes (publicData, price)
 * @param {Object?} options { antiSwap }
 * @returns {boolean}
 */
const trustedOnlyApplies = (attributes, options) =>
  attributes?.publicData?.[settings.trusted.listingKey] === true &&
  priceAllowsTrustedOnly(attributes?.price, options);

module.exports = {
  SEALED_BOX,
  SEALED_CONDITION,
  RECEIVED_STEPS,
  isFactorySealed,
  videoLinkOf,
  claimNeedsVideo,
  claimRefusalOf,
  boxPhotosStateOf,
  stickerOf,
  buyerRecordOf,
  isTrustedRecord,
  trustedGapOf,
  priceAllowsTrustedOnly,
  trustedOnlyApplies,
};
