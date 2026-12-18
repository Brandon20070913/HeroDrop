/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the server's side.
 *
 *   - Sold records. When an order completes, what sold is written into the order's own metadata
 *     (the item's key, title, category, universe, condition, the item's price without shipping,
 *     the day and one photo). Nothing about who sold or bought. An order that is cancelled or
 *     refunded loses its record. Older completed orders get theirs on the next read (backfill).
 *   - The "Sold" list also holds an order from the moment its buyer paid (pre-launch fix 2).
 *     Such an order has no record in its metadata and is never counted by Price Check or by the
 *     collection estimate; it only shows under "Sold" until it completes, or leaves when it is
 *     cancelled or refunded. When an order is paid, the list is read again on the next visit.
 *   - The list of sales: every completed order of the last 12 months, read with the Integration
 *     API at most every few hours and kept in memory, like "Recent sales on CapeSwap" does.
 *   - Price changes. When a live listing's price changes, the day and both prices are added to
 *     the listing's metadata.
 *
 * Only CapeSwap's own orders and listings are read. Nothing comes from another website.
 * Everything here is off while PRICE_CHECK is not "true", and quiet without the Integration API
 * keys. The rules are in src/util/capeswapPriceCheckCore.js.
 */
const settings = require('../../../src/config/configCapeSwapBuying');
const core = require('../../../src/util/capeswapPriceCheckCore');
const {
  saleListingMatchKey,
  COLLECTION_LISTING_TYPE,
} = require('../../../src/util/capeswapValueCore');
const {
  COMPLETED_TRANSITIONS,
  PAID_TRANSITIONS,
  isSuccessfulSale,
} = require('../../../src/util/capeswapSellerStatsCore');
const { isBuyingOn } = require('../capeswapBuying/switches');
const { getIntegrationClient } = require('../capeswapIntegration');
const { createSalesIndex, idOf } = require('../capeswapCollectionValues/salesIndex');

const HOUR_MS = 60 * 60 * 1000;
const FIRST_READ_MS = 45 * 1000;
// One card-size photo of each sold listing
const PHOTO_VARIANT = 'listing-card';
const PHOTO_QUERY = {
  include: 'listing,listing.images',
  'fields.image': `variants.${PHOTO_VARIANT}`,
  [`imageVariant.${PHOTO_VARIANT}`]: 'w:400;h:400;fit:crop',
};

const rules = () => settings.priceCheck || {};
const soldKey = () => rules().soldKey || 'capeswapSold';
const historyKey = () => rules().historyKey || 'capeswapPriceHistory';

const log = entry => {
  // Counts only. Never a person or a price.
  console.log(`[capeswap-price-check] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * True while the server setting PRICE_CHECK is "true".
 */
const isPriceCheckOn = (env = process.env) => isBuyingOn(core.FLAG_ID, env);

// ================ The list of sales ================ //

const photoOfListing = (listing, images) => {
  const ref = listing?.relationships?.images?.data?.[0];
  const image = ref && images ? images.get(idOf(ref.id)) : null;
  const url = image?.attributes?.variants?.[PHOTO_VARIANT]?.url;
  return typeof url === 'string' && url ? { id: idOf(image.id), url } : null;
};

// The ID of the listing an order is for, in small letters, or null
const listingIdOf = (tx, listing) => {
  const id = idOf(listing?.id) || idOf(tx?.relationships?.listing?.data?.id);
  return typeof id === 'string' && id ? id.toLowerCase() : null;
};

// One order as the list keeps it. valueKey: what the collection estimator matches on
// (sources.js); it is never shown. An order that is paid but not completed gets none: only
// completed sales are ever matched. listingId: so the home shelf can leave out a listing it
// shows as for sale (round 2, fix 3); it is never sent out and never written into the order.
const toEntry = (tx, listing, extra) => {
  const entry = core.soldEntryOf({ ...tx, id: idOf(tx?.id) }, listing, {
    photo: photoOfListing(listing, extra?.images),
  });
  if (!entry || entry.remove) {
    return entry;
  }
  const withListing = { ...entry, listingId: listingIdOf(tx, listing) };
  return !entry.paidOnly && listing
    ? { ...withListing, valueKey: saleListingMatchKey(listing) }
    : withListing;
};

// What goes into the order's metadata: the record only
const recordOf = entry => {
  // eslint-disable-next-line no-unused-vars
  const { txId, saved, valueKey, paidAt, paidOnly, listingId, ...record } = entry;
  return record;
};

let shared = null; // { client, index }
const indexFor = client => {
  if (!shared || shared.client !== client) {
    shared = {
      client,
      index: createSalesIndex(client, {
        toSale: toEntry,
        windowDays: rules().windowDays || 365,
        cacheMs: (rules().refreshHours || 6) * HOUR_MS,
        query: PHOTO_QUERY,
        needsListing: false,
      }),
    };
  }
  return shared.index;
};

/**
 * Every sold record of the last 12 months (and the orders whose record must go), or null
 * without the Integration API keys.
 *
 * @param {Object?} client the Integration API client; the shared one by default
 * @returns {Promise<Array<Object>|null>}
 */
const soldEntries = async (client = getIntegrationClient()) =>
  client ? indexFor(client).get() : null;

/**
 * Read the orders again next time.
 */
const forgetSoldEntries = () => {
  if (shared) {
    shared.index.invalidate();
  }
};

// ================ Writing and removing sold records ================ //

const saveSoldRecord = (client, txId, record) =>
  client.post('transactions/update_metadata', { id: txId, metadata: { [soldKey()]: record } });

const removeSoldRecord = (client, txId) =>
  client.post('transactions/update_metadata', { id: txId, metadata: { [soldKey()]: null } });

/**
 * Writes the sold record of one order that just completed, from the listing as it is at that
 * moment. Does nothing when the order already has one, or is not a successful sale.
 *
 * @returns {Promise<boolean>} true when a record was written
 */
const saveForOrder = async (client, txId) => {
  const res = await client.get('transactions/show', { id: txId, ...PHOTO_QUERY });
  const tx = res?.data;
  const included = res?.included || [];
  const listing = included.find(r => r?.type === 'listing') || null;
  const images = new Map(included.filter(r => r?.type === 'image').map(i => [idOf(i.id), i]));
  const entry = tx
    ? toEntry(tx, listing ? { ...listing, id: idOf(listing.id) } : null, { images })
    : null;
  if (!entry || entry.remove || entry.paidOnly || entry.saved !== false) {
    return false;
  }
  await saveSoldRecord(client, txId, recordOf(entry));
  return true;
};

/**
 * Brings the orders' metadata in line with the list: writes the record of a completed order
 * that has none yet (the backfill, and anything the event watcher missed), and removes the
 * record of an order that is no longer a successful sale. At most priceCheck.backfillPerPass in
 * one go; the rest waits for the next read.
 *
 * @param {Object} client
 * @param {Array<Object>} entries from soldEntries
 * @returns {Promise<{ saved: number, removed: number, failed: number, waiting: number }>}
 */
const tidySoldRecords = async (client, entries) => {
  const limit = rules().backfillPerPass || 40;
  // An order that is paid but not completed has nothing to write
  const todo = (entries || []).filter(e => e && !e.paidOnly && (e.remove || e.saved === false));
  let saved = 0;
  let removed = 0;
  let failed = 0;
  for (const entry of todo.slice(0, limit)) {
    try {
      if (entry.remove) {
        await removeSoldRecord(client, entry.txId);
        removed += 1;
      } else {
        await saveSoldRecord(client, entry.txId, recordOf(entry));
        // The list in memory is right already; it only needs to know the record is kept now
        entry.saved = true;
        saved += 1;
      }
    } catch (e) {
      failed += 1;
    }
  }
  return { saved, removed, failed, waiting: Math.max(0, todo.length - limit) };
};

/**
 * One read of the orders, then the tidy-up. Used by the timer below.
 */
const refreshSoldRecords = async (client = getIntegrationClient()) => {
  if (!client) {
    return null;
  }
  try {
    forgetSoldEntries();
    const entries = await soldEntries(client);
    const done = await tidySoldRecords(client, entries);
    if (done.removed > 0) {
      forgetSoldEntries();
    }
    log({
      event: 'read',
      sales: entries.filter(e => !e.remove && !e.paidOnly).length,
      paidNotCompleted: entries.filter(e => e.paidOnly).length,
      ...done,
    });
    return done;
  } catch (e) {
    log({ event: 'read-failed', status: e?.status || null });
    return null;
  }
};

// ================ The event watcher's two handlers ================ //

/**
 * Orders: a completed order gets its sold record; a cancelled or refunded one loses it. An
 * order that was just paid for has the list read again, so it shows under "Sold" on the next
 * visit (pre-launch fix 2).
 * Safe to run twice on the same event.
 *
 * @param {Object} options { client }
 * @returns {{ name, eventTypes, handle }}
 */
// A step that undoes an order: a cancel, a refund, a payment that ran out
const UNDONE_TRANSITION = /cancel|refund|expire/i;

const createSoldHandler = ({ client }) => ({
  name: 'price-check-sold',
  eventTypes: ['transaction/transitioned'],
  handle: async events => {
    let failed = 0;
    let changed = 0;
    let undone = 0;
    let paid = 0;
    for (const event of events) {
      const tx = event?.attributes?.resource;
      const txId = idOf(tx?.id) || idOf(event?.attributes?.resourceId);
      const last = tx?.attributes?.lastTransition;
      if (!txId || typeof last !== 'string') {
        continue;
      }
      try {
        if (COMPLETED_TRANSITIONS.includes(last)) {
          changed += (await saveForOrder(client, txId)) ? 1 : 0;
        } else if (PAID_TRANSITIONS.includes(last)) {
          // The buyer just paid: nothing is written, the list only has to be read again
          paid += 1;
        } else if (!isSuccessfulSale(tx)) {
          if (core.hasSoldRecord(tx?.attributes?.metadata)) {
            await removeSoldRecord(client, txId);
            changed += 1;
          } else if (UNDONE_TRANSITION.test(last)) {
            // Cancelled or refunded before its record was written: it may still be in the
            // list in memory, so the list is read again and the order stops counting now
            undone += 1;
          }
        }
      } catch (e) {
        failed += 1;
        log({ event: 'sold-step-failed', status: e?.status || null });
      }
    }
    if (changed > 0 || undone > 0 || paid > 0) {
      forgetSoldEntries();
      log({ event: 'sold-records', changed, undone, paid });
    }
    return failed > 0 ? { failed } : {};
  },
});

const usdCents = price =>
  price && price.currency === 'USD' && Number.isInteger(price.amount) && price.amount > 0
    ? price.amount
    : null;

/**
 * Listings: a price change on a live listing is added to the listing's price changes. A price
 * set while the listing was still being written, or on its way to going live, is not a change.
 * Safe to run twice on the same event (a change is kept once, by its moment).
 *
 * @param {Object} options { client }
 * @returns {{ name, eventTypes, handle }}
 */
const createPriceHistoryHandler = ({ client }) => ({
  name: 'price-check-history',
  eventTypes: ['listing/updated'],
  handle: async events => {
    let failed = 0;
    let added = 0;
    for (const event of events) {
      const { resource, resourceId, previousValues, createdAt } = event?.attributes || {};
      const id = idOf(resourceId) || idOf(resource?.id);
      const before = usdCents(previousValues?.attributes?.price);
      const after = usdCents(resource?.attributes?.price);
      const wasLive =
        resource?.attributes?.state === 'published' && !previousValues?.attributes?.state;
      const isCollectionItem =
        resource?.attributes?.publicData?.listingType === COLLECTION_LISTING_TYPE;
      if (!id || !before || !after || before === after || !wasLive || isCollectionItem) {
        continue;
      }
      try {
        // Read fresh: an earlier change of the same listing may have been added a moment ago
        const shown = await client.get('listings/show', { id });
        const kept = core.priceHistoryIn(shown?.data?.attributes?.metadata);
        const next = core.priceHistoryWith(kept, { at: createdAt, from: before, to: after });
        if (next) {
          await client.post('listings/update', { id, metadata: { [historyKey()]: next } });
          added += 1;
        }
      } catch (e) {
        if (e?.status !== 404) {
          failed += 1;
          log({ event: 'history-step-failed', status: e?.status || null });
        }
      }
    }
    if (added > 0) {
      log({ event: 'price-changes', added });
    }
    return failed > 0 ? { failed } : {};
  },
});

/**
 * Is there anything for the event watcher to do for Price Check?
 */
const priceCheckWanted = (env = process.env) => isPriceCheckOn(env);

// ================ The timer ================ //

/**
 * Starts the timer: a first read of the orders soon after the server starts, then one every few
 * hours (priceCheck.refreshHours). Called once from server/index.js.
 *
 * @returns {{ stop: Function }|null} null while Price Check is off or the keys are not set
 */
const startPriceCheck = (env = process.env) => {
  if (!isPriceCheckOn(env)) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    log({ event: 'off', reason: 'no-integration-keys' });
    return null;
  }
  const everyMs = (rules().refreshHours || 6) * HOUR_MS;
  const first = setTimeout(() => refreshSoldRecords(client), FIRST_READ_MS);
  const timer = setInterval(() => refreshSoldRecords(client), everyMs);
  [first, timer].forEach(t => t.unref?.());
  log({ event: 'on', everyHours: everyMs / HOUR_MS });
  return {
    stop: () => {
      clearTimeout(first);
      clearInterval(timer);
    },
  };
};

// Tests only
const clearForTests = () => {
  shared = null;
};

module.exports = {
  PHOTO_VARIANT,
  isPriceCheckOn,
  soldEntries,
  forgetSoldEntries,
  saveForOrder,
  tidySoldRecords,
  refreshSoldRecords,
  createSoldHandler,
  createPriceHistoryHandler,
  priceCheckWanted,
  startPriceCheck,
  clearForTests,
};
