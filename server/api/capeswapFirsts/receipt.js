/**
 * CapeSwap 20 Firsts: Receipt on File (7).
 *
 *   POST /api/firsts/receipt   { listingId, photoKey?, store, month: 1-12, year }
 *                              { listingId, remove: true }
 *        the seller saves (or takes off) the original receipt of their own listing
 *        answers { ok, status: 'pending'|null }
 *
 * The receipt photo was uploaded first (POST /api/firsts/private-photo?purpose=receipt) and is
 * never public. What is saved where:
 *   - the listing's privateData.receipt { photoKey, store, month: 'YYYY-MM', at }: only the
 *     seller and this server can read it,
 *   - the listing's metadata.receipt { status: 'pending', at }: the listing joins the Receipts
 *     queue on /admin/review. The store and the month become public only when the team approves
 *     (reviewQueues.js copies them then); a reject shows nothing on the listing.
 *
 * A draft's receipt joins the queue when the listing is published (listingGuards.js).
 * A changed receipt (another photo, store or month) goes back to the queue. When the item is
 * sold again later, the new listing starts without it (Sell another copies no private data).
 * The address answers "not found" while the feature is off (it needs the private storage).
 */
const { types } = require('sharetribe-flex-sdk');

const configFirsts = require('../../../src/config/configFirsts');
const core = require('../../../src/util/capeswapProofCore');
const { isFirstOn } = require('../../api-util/capeswapFirsts/switches');
const storage = require('../../api-util/capeswapFirsts/privateStorage');
const { getIntegrationClient } = require('../../api-util/capeswapIntegration');
const { updateListingMetadata } = require('../../api-util/capeswapFirsts/integration');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../../api-util/capeswapFirsts/routeHelpers');

const FEATURE = 'receiptOnFile';
const saveLimit = createUserLimit({ perMinute: 6, perDay: 60 });

const log = entry => {
  // What happened only. Never the store, a person or a photo name.
  console.log(`[capeswap-firsts-receipt] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const isReceiptKey = key => storage.isStoredKey(key) && key.startsWith('receipt/');

// A photo that is no longer used is removed from the storage. Its loss is harmless.
const forget = key => {
  if (isReceiptKey(key)) {
    Promise.resolve()
      .then(() => storage.deletePrivatePhoto(key))
      .catch(() => null);
  }
};

const save = async (req, res, { now = Date.now() } = {}) => {
  if (!isFirstOn(FEATURE)) {
    return sendError(res, 'not-found');
  }
  const { listingId, photoKey, store, month, year, remove } = req.body || {};
  if (!isUuid(listingId) || (photoKey != null && !isReceiptKey(photoKey))) {
    return sendError(res, 'bad-request');
  }
  const checked =
    remove === true
      ? null
      : core.checkReceiptInput(
          { store, month, year },
          { now, storeMax: configFirsts.receiptStoreMax, firstYear: configFirsts.receiptFirstYear }
        );
  if (checked && !checked.ok) {
    return sendError(res, 'bad-request', { reason: checked.error });
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  if (!saveLimit(res, who.userId)) {
    return null;
  }

  // The seller's own listing: Sharetribe answers only to its seller
  let listing = null;
  try {
    const response = await who.sdk.ownListings.show({ id: new types.UUID(listingId) });
    listing = response?.data?.data || null;
  } catch (e) {
    return sendError(res, e?.status === 403 || e?.status === 404 ? 'not-found' : 'failed');
  }
  if (!listing) {
    return sendError(res, 'not-found');
  }
  const saved = listing.attributes?.privateData?.receipt || null;
  const savedKey = saved && isReceiptKey(saved.photoKey) ? saved.photoKey : null;
  const at = new Date(now).toISOString();

  try {
    if (remove === true) {
      if (!saved && !listing.attributes?.metadata?.receipt) {
        return sendOk(res, { status: null });
      }
      await who.sdk.ownListings.update({
        id: new types.UUID(listingId),
        privateData: { receipt: null },
      });
      await updateListingMetadata(listingId, { receipt: null }, client);
      forget(savedKey);
      log({ event: 'removed' });
      return sendOk(res, { status: null });
    }

    const key = photoKey || savedKey;
    if (!key) {
      return sendError(res, 'bad-request', { reason: 'photo' });
    }
    const unchanged =
      saved &&
      key === savedKey &&
      saved.store === checked.store &&
      saved.month === checked.month &&
      core.receiptStatusOf(listing.attributes?.metadata);
    if (unchanged) {
      return sendOk(res, { status: core.receiptStatusOf(listing.attributes?.metadata) });
    }

    await who.sdk.ownListings.update({
      id: new types.UUID(listingId),
      privateData: { receipt: { photoKey: key, store: checked.store, month: checked.month, at } },
    });
    // A draft joins the queue when it is published (listingGuards.js receiptGuard)
    if (listing.attributes?.state !== 'draft') {
      await updateListingMetadata(listingId, { receipt: { status: 'pending', at } }, client);
    }
    if (savedKey && savedKey !== key) {
      forget(savedKey);
    }
    log({ event: 'sent-for-review' });
    return sendOk(res, { status: 'pending' });
  } catch (e) {
    log({ event: 'save-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

module.exports = { save };
