/**
 * CapeSwap seller reliability, Build 3: photo proof before shipping. The rules only, shared by
 * the server and the website.
 *
 * - An order needs the photo when it is shipped (not local pickup) and its item price, without
 *   shipping, is over configSellerReliability.shipPhotoProof.overCents ($300). The item price is
 *   the item lines of the order: the item (or accepted offer) and, for a bundle, every other
 *   item in it, before any sale or code discount.
 * - The seller sees a short code on the order page, takes one photo of the item next to it, and
 *   only then can mark the order shipped. The photo is kept in the private photo storage; the
 *   order's metadata (which only the server writes) says where:
 *     capeswapShipPhoto: { photoKey: 'ship-proof/<random>.jpg', code: 'K7QX2M', takenAt }
 * - The buyer sees it as "Photo taken before shipping". There is no AI check.
 */
const configSellerReliability = require('../config/configSellerReliability');

const SHIP_PHOTO_KEY = 'capeswapShipPhoto';
const PHOTO_KEY_PATTERN = /^ship-proof\/[0-9a-f]{32}\.(jpg|png)$/;
// The same letters as the listing Photo proof: no 0/O, 1/I/L look-alikes
const CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

const ITEM_LINE_CODES = ['line-item/item', 'line-item/offer'];
const BUNDLE_ITEM_LINE_PREFIX = 'line-item/bundle-item-';

/**
 * The order's item price in cents, without shipping, fees or discounts.
 *
 * @param {Object} tx
 * @returns {number}
 */
const itemPriceCentsOf = tx =>
  (tx?.attributes?.lineItems || [])
    .filter(
      line =>
        !line?.reversal &&
        typeof line?.code === 'string' &&
        (ITEM_LINE_CODES.includes(line.code) || line.code.startsWith(BUNDLE_ITEM_LINE_PREFIX))
    )
    .reduce((sum, line) => {
      const amount = line?.lineTotal?.amount;
      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);

const overCents = () => configSellerReliability.shipPhotoProof?.overCents || 30000;

/**
 * Does this order need a photo before it is marked shipped?
 *
 * @param {Object} tx an order with attributes.lineItems and attributes.protectedData
 * @returns {boolean}
 */
const needsShipPhoto = tx => {
  const a = tx?.attributes || {};
  const deliveryMethod = a.protectedData?.deliveryMethod;
  if (deliveryMethod && deliveryMethod !== 'shipping') {
    return false;
  }
  return itemPriceCentsOf(tx) > overCents();
};

/**
 * The saved photo, or null.
 *
 * @param {Object?} metadata the order's metadata
 * @returns {{ photoKey: string, code: string|null, takenAt: string|null }|null}
 */
const shipPhotoOf = metadata => {
  const saved = metadata?.[SHIP_PHOTO_KEY];
  if (!saved || typeof saved !== 'object' || !PHOTO_KEY_PATTERN.test(saved.photoKey || '')) {
    return null;
  }
  return {
    photoKey: saved.photoKey,
    code: CODE_PATTERN.test(saved.code || '') ? saved.code : null,
    takenAt: typeof saved.takenAt === 'string' ? saved.takenAt : null,
  };
};

module.exports = {
  SHIP_PHOTO_KEY,
  PHOTO_KEY_PATTERN,
  CODE_PATTERN,
  itemPriceCentsOf,
  needsShipPhoto,
  shipPhotoOf,
};
