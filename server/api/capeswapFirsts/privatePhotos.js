/**
 * CapeSwap 20 Firsts: private photos (0.4), for Receipt on File (7) and Return Fingerprint (16).
 *
 *   POST /api/firsts/private-photo?purpose=receipt|fingerprint|return-photo
 *        body: the photo itself (image/jpeg or image/png, at most 10 MB)
 *        answers { ok, key }: the photo's new random name, to save with the listing or order
 *   GET  /api/firsts/private-photo/link?key=...&listingId=...
 *        answers { ok, url }: a link that works for 5 minutes
 *
 * The photo is cleaned again here (no location or camera details), whatever the browser did.
 * A link is made only for someone allowed to see that photo: the seller who saved it on their
 * listing, or an admin (ADMIN_EMAILS). Return Fingerprint adds the other side of an open return
 * (batch 2). Both addresses answer "not found" while the feature is off or the storage is not
 * set up.
 */
const { isFirstOn } = require('../../api-util/capeswapFirsts/switches');
const storage = require('../../api-util/capeswapFirsts/privateStorage');
const { idOf, showListing } = require('../../api-util/capeswapFirsts/integration');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../../api-util/capeswapFirsts/routeHelpers');

const FEATURE_OF_PURPOSE = {
  receipt: 'receiptOnFile',
  fingerprint: 'returnFingerprint',
  'return-photo': 'returnFingerprint',
};

const uploadLimit = createUserLimit({ perMinute: 10, perDay: 60 });
const linkLimit = createUserLimit({ perMinute: 60, perDay: 1000 });

const log = entry => {
  // What happened and the purpose only. Never a person, a listing or a photo name.
  console.log(`[capeswap-firsts-photo] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * Every private photo name saved on a listing (privateData), by any Firsts feature.
 */
const listingPhotoKeys = privateData => {
  const pd = privateData || {};
  const keys = [];
  if (pd.receipt && typeof pd.receipt.photoKey === 'string') {
    keys.push(pd.receipt.photoKey);
  }
  (Array.isArray(pd.fingerprint) ? pd.fingerprint : []).forEach(spot => {
    if (spot && typeof spot.photoKey === 'string') {
      keys.push(spot.photoKey);
    }
  });
  return keys;
};

const upload = async (req, res) => {
  const purpose = req.query?.purpose;
  const feature = FEATURE_OF_PURPOSE[purpose];
  if (!feature || !isFirstOn(feature)) {
    return sendError(res, 'not-found');
  }
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  if (!uploadLimit(res, who.userId)) {
    return null;
  }
  const body = req.body;
  if (!Buffer.isBuffer(body) || body.length === 0) {
    return sendError(res, 'bad-request');
  }
  const cleaned = storage.cleanPrivatePhoto(body);
  if (!cleaned.ok) {
    return sendError(res, cleaned.error === 'too-large' ? 'too-large' : 'bad-request', {
      reason: cleaned.error,
    });
  }
  try {
    const key = await storage.putPrivatePhoto({
      bytes: cleaned.bytes,
      contentType: cleaned.contentType,
      purpose,
    });
    log({ event: 'stored', purpose });
    return sendOk(res, { key });
  } catch (e) {
    log({ event: 'store-failed', purpose });
    return sendError(res, 'failed');
  }
};

const link = async (req, res) => {
  const { key, listingId } = req.query || {};
  const purpose = typeof key === 'string' ? key.split('/')[0] : null;
  const feature = FEATURE_OF_PURPOSE[purpose];
  if (!feature || !isFirstOn(feature)) {
    return sendError(res, 'not-found');
  }
  if (!storage.isStoredKey(key) || !isUuid(listingId)) {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  if (!linkLimit(res, who.userId)) {
    return null;
  }
  try {
    // The author is in the answer only when asked for
    const shown = await showListing(listingId, { include: 'author' });
    const listing = shown?.data;
    if (!listing) {
      return sendError(res, 'not-found');
    }
    const authorId = idOf(listing.relationships?.author?.data?.id);
    const isSeller = authorId === who.userId;
    const savedHere = listingPhotoKeys(listing.attributes?.privateData).includes(key);
    // The same answer for "not yours" and "no such photo", so names can't be tested
    if (!savedHere || !(isSeller || who.isAdmin)) {
      return sendError(res, 'not-found');
    }
    const url = storage.privatePhotoLink(key);
    return url ? sendOk(res, { url, seconds: storage.LINK_SECONDS }) : sendError(res, 'not-found');
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = { upload, link, listingPhotoKeys, FEATURE_OF_PURPOSE };
