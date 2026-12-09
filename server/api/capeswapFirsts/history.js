/**
 * CapeSwap 20 Firsts: CapeSwap History (17), "Sell this on CapeSwap" on a completed order.
 *
 *   POST /api/firsts/history/start  { transactionId }
 *        answers { listingId, state } when the buyer already started a listing for this order
 *        (it still exists), else { listingId: null }: the browser then makes a draft filled in
 *        from the order's listing (no photos) and links it:
 *   POST /api/firsts/history/link   { transactionId, listingId }
 *        The draft must be the buyer's own. This server writes:
 *        - the draft's metadata.history: the earlier listing's history plus this order
 *          (src/util/capeswapHistoryCore.js), which the seller can't change
 *        - the draft's privateData.historyFrom { listingId }: the earlier listing, so the team
 *          can compare the two in the Edition duplicates queue
 *        - the earlier listing's metadata.editionHandedOn { key, at } when it had an edition
 *          number, so Edition Guard (6) doesn't take the same item, sold and listed again, for
 *          a duplicate
 *        - the order's metadata.resoldAs: the new listing, so one order makes one listing
 *
 * Answers "not found" while the feature is switched off, and for anyone but the order's buyer.
 */
const core = require('../../../src/util/capeswapHistoryCore');
const { editionKeyOf, editionOf } = require('../../../src/util/capeswapProofCore');
const { isFirstOn } = require('../../api-util/capeswapFirsts/switches');
const { getIntegrationClient } = require('../../api-util/capeswapIntegration');
const { idOf } = require('../../api-util/capeswapFirsts/integration');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../../api-util/capeswapFirsts/routeHelpers');

const FEATURE = 'capeswapHistory';
const COLLECTION_LISTING_TYPE = 'capeswap-collection';
const userLimit = createUserLimit({ perMinute: 10, perDay: 50 });

const log = entry => {
  // What happened and IDs only. Never a person.
  console.log(`[capeswap-firsts-history] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

// A listing, or null when it is gone
const showListing = async (client, id) => {
  try {
    const res = await client.get('listings/show', { id });
    const listing = res?.data;
    return listing && !listing.attributes?.deleted ? listing : null;
  } catch (e) {
    if (e?.status === 404) {
      return null;
    }
    throw e;
  }
};

/**
 * The completed order, its listing and the buyer. Null after an answer was sent.
 */
const loadOrder = async (req, res, transactionId) => {
  if (!isFirstOn(FEATURE)) {
    sendError(res, 'not-found');
    return null;
  }
  if (!isUuid(transactionId)) {
    sendError(res, 'bad-request');
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    sendError(res, 'setup-needed');
    return null;
  }
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  if (!userLimit(res, who.userId)) {
    return null;
  }
  const shown = await client.get('transactions/show', {
    id: transactionId,
    include: 'customer,listing',
  });
  const tx = shown?.data;
  if (!tx || idOf(tx.relationships?.customer?.data?.id) !== who.userId) {
    // The same answer as for an order that doesn't exist
    sendError(res, 'not-found');
    return null;
  }
  const listingId = idOf(tx.relationships?.listing?.data?.id);
  const listing = (shown.included || []).find(
    r => r.type === 'listing' && idOf(r.id) === listingId
  );
  if (!core.isOrderCompleted(tx.attributes?.lastTransition)) {
    sendError(res, 'conflict', { reason: 'not-completed' });
    return null;
  }
  if (
    !listing ||
    listing.attributes?.deleted ||
    listing.attributes?.publicData?.listingType === COLLECTION_LISTING_TYPE
  ) {
    sendError(res, 'conflict', { reason: 'no-listing' });
    return null;
  }
  return { client, who, tx, listing, metadata: tx.attributes?.metadata || {} };
};

// The listing the buyer already made from this order, while it exists and is theirs
const existingListingOf = async (client, order) => {
  const id = order.metadata.resoldAs;
  if (!isUuid(id)) {
    return null;
  }
  const listing = await showListing(client, id);
  const isTheirs = listing && idOf(listing.relationships?.author?.data?.id) === order.who.userId;
  return isTheirs ? listing : null;
};

const start = async (req, res) => {
  const { transactionId } = req.body || {};
  try {
    const order = await loadOrder(req, res, transactionId);
    if (!order) {
      return null;
    }
    const existing = await existingListingOf(order.client, order);
    return sendOk(res, {
      listingId: existing ? idOf(existing.id) : null,
      state: existing ? existing.attributes?.state || null : null,
    });
  } catch (e) {
    log({ event: 'start-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

const link = async (req, res, { now = Date.now() } = {}) => {
  const { transactionId, listingId } = req.body || {};
  if (isFirstOn(FEATURE) && !isUuid(listingId)) {
    return sendError(res, 'bad-request');
  }
  try {
    const order = await loadOrder(req, res, transactionId);
    if (!order) {
      return null;
    }
    const { client, who, tx, listing: earlier } = order;
    const existing = await existingListingOf(client, order);
    if (existing && idOf(existing.id) !== listingId) {
      return sendError(res, 'conflict', { reason: 'already-listed' });
    }

    const draft = await client.get('listings/show', { id: listingId }).catch(() => null);
    const listing = draft?.data;
    if (!listing || idOf(listing.relationships?.author?.data?.id) !== who.userId) {
      return sendError(res, 'not-found');
    }
    if (listing.attributes?.state !== 'draft' && !existing) {
      return sendError(res, 'conflict', { reason: 'not-a-draft' });
    }

    const earlierId = idOf(earlier.id);
    const earlierAttributes = earlier.attributes || {};
    const history = core.nextHistoryOf({
      earlierHistory: earlierAttributes.metadata?.history,
      earlierPublicData: earlierAttributes.publicData,
      completedAt: core.completedAtOf(tx.attributes?.transitions),
    });
    if (!history) {
      return sendError(res, 'conflict', { reason: 'not-completed' });
    }
    const at = new Date(now).toISOString();

    await client.post('listings/update', {
      id: listingId,
      metadata: { history },
      privateData: { historyFrom: { listingId: earlierId } },
    });
    const edition = editionOf(earlierAttributes.publicData);
    if (edition) {
      await client.post('listings/update', {
        id: earlierId,
        metadata: { editionHandedOn: { key: editionKeyOf(edition), at } },
      });
    }
    if (order.metadata.resoldAs !== listingId) {
      await client.post('transactions/update_metadata', {
        id: transactionId,
        metadata: { resoldAs: listingId },
      });
    }
    log({ event: 'linked', listingId, entries: history.length });
    return sendOk(res, { history });
  } catch (e) {
    log({ event: 'link-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

module.exports = { start, link };
