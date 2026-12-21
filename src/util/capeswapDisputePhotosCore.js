/**
 * CapeSwap "the new 12 features", 9: photos inside the "Report a problem" (dispute) form
 * (user friction 47). The rules only, shared by the server and the website.
 *
 * - The buyer can add photos while the order is delivered and not yet received (the steps where
 *   "Dispute order" shows), and after the report is sent, while the order is still disputed.
 * - The photos are kept in the private photo storage, the same as receipts and ship photos. The
 *   order's metadata, which only this site's server writes, says where:
 *     capeswapDisputePhotos: [{ photoKey: 'dispute-photo/<random>.jpg', addedAt }]
 * - The buyer who sent them and the site's admins can see them. Nobody else.
 * - Adding photos changes nothing about the order's steps, the claim or any money.
 */
const configNew12 = require('../config/configNew12');

const DISPUTE_PHOTOS_KEY = 'capeswapDisputePhotos';
const PHOTO_KEY_PATTERN = /^dispute-photo\/[0-9a-f]{32}\.(jpg|png)$/;

// The order's last step must be one of these: delivered, delivered by the carrier, or disputed
const ADD_AFTER_TRANSITIONS = [
  'transition/mark-delivered',
  'transition/operator-mark-delivered',
  'transition/operator-mark-carrier-delivered',
  'transition/dispute',
  'transition/operator-dispute',
  'transition/dispute-after-carrier-delivered',
  'transition/operator-dispute-after-carrier-delivered',
];

const featureOf = () => configNew12.features.find(f => f.id === 'disputePhotos') || {};

/**
 * How many photos one order can have.
 *
 * @returns {number}
 */
const maxPhotos = () => {
  const max = featureOf().maxPhotos;
  return Number.isInteger(max) && max > 0 ? max : 6;
};

/**
 * Can the buyer add photos to this order now?
 *
 * @param {Object} tx an order with attributes.lastTransition
 * @returns {boolean}
 */
const canAddDisputePhotos = tx => ADD_AFTER_TRANSITIONS.includes(tx?.attributes?.lastTransition);

/**
 * The saved photos, oldest first. Anything that doesn't look like one of ours is left out.
 *
 * @param {Object?} metadata the order's metadata
 * @returns {Array<{ photoKey: string, addedAt: string|null }>}
 */
const disputePhotosOf = metadata => {
  const saved = metadata?.[DISPUTE_PHOTOS_KEY];
  if (!Array.isArray(saved)) {
    return [];
  }
  return saved
    .filter(p => p && typeof p === 'object' && PHOTO_KEY_PATTERN.test(p.photoKey || ''))
    .map(p => ({
      photoKey: p.photoKey,
      addedAt: typeof p.addedAt === 'string' ? p.addedAt : null,
      // Anti-swap round 2, gap 3: the photo's fingerprints and original-file details, kept as
      // the server wrote them (only admins see them)
      ...(p.received && typeof p.received === 'object' ? { received: p.received } : {}),
      ...(typeof p.storedSha256 === 'string' ? { storedSha256: p.storedSha256 } : {}),
      ...(p.original && typeof p.original === 'object' ? { original: p.original } : {}),
    }));
};

module.exports = {
  ADD_AFTER_TRANSITIONS,
  DISPUTE_PHOTOS_KEY,
  PHOTO_KEY_PATTERN,
  canAddDisputePhotos,
  disputePhotosOf,
  maxPhotos,
};
