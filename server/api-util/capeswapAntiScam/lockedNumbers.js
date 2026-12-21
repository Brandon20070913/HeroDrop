/**
 * CapeSwap anti-scam layer 2 (ANTI_SCAM_LOCKED_NUMBERS): the cert number (with its grading
 * company), the edition number and the serial number or barcode a listing shows are copied onto
 * the order when it starts. The copy is the order's metadata (only this server writes it) and is
 * written once: a later change to the listing never changes it. The order page, the admin claims
 * page and the evidence page show it beside the claim photos.
 */
const config = require('../../../src/config/configAntiScam');
const core = require('../../../src/util/capeswapAntiScamCore');
const { isLayerOn } = require('./switches');

const KEY = config.lockedNumbers.snapshotKey;

const log = entry => {
  console.log(`[capeswap-anti-scam] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const idOf = id => (typeof id === 'string' ? id : id?.uuid || null);

/**
 * Saves the frozen numbers on a new order. Never throws (the order already started).
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {string} params.transactionId
 * @param {Object} params.listing the listing as the checkout read it
 * @returns {Promise<boolean>} saved
 */
const saveLockedNumbers = async ({
  client,
  transactionId,
  listing,
  env = process.env,
  now = new Date(),
}) => {
  if (!isLayerOn('lockedNumbers', env) || !client || !transactionId || !listing) {
    return false;
  }
  const snapshot = core.lockedSnapshotOf(listing.attributes?.publicData, {
    listingId: idOf(listing.id),
    at: now.toISOString(),
  });
  if (!snapshot) {
    return false;
  }
  try {
    // Written once: an order that already has its numbers keeps them
    const shown = await client.get('transactions/show', { id: transactionId });
    if (shown?.data?.attributes?.metadata?.[KEY]) {
      return false;
    }
    await client.post('transactions/update_metadata', {
      id: transactionId,
      metadata: { [KEY]: snapshot },
    });
    log({ event: 'numbers-locked', kinds: Object.keys(snapshot).filter(k => !/At$|Id$/.test(k)) });
    return true;
  } catch (e) {
    log({ event: 'numbers-lock-failed', status: e?.status || null });
    return false;
  }
};

module.exports = { saveLockedNumbers, KEY };
