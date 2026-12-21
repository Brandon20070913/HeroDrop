/**
 * CapeSwap offers (Build 6, OFFERS): what happens after an offer or an order moves on. One
 * handler for the shared event watcher (server/api-util/capeswapEvents/), which reads
 * Sharetribe's events feed once a minute and remembers where it left off.
 *
 *   - An offer was accepted: the listing's hold mark is set (its metadata says until when it
 *     is on hold; never an amount or a person).
 *   - A hold ended (paid, ran out, or ended by CapeSwap): the mark is worked out again from
 *     the holds that still run on that listing, or taken away.
 *   - A hold ran out unpaid: the order gets one failed deal for the buyer, the same mark an
 *     admin makes on /admin/review (order metadata.capeswapBuyerFault). An admin can undo it.
 *     Never when the seller closed or deleted the listing.
 *   - The listing was closed or deleted: accepted offers still waiting for payment end too
 *     (cancel-offer-hold), so no buyer is left holding an item they can't pay for.
 *   - An order was paid and the listing has no unit left, or the listing was closed or
 *     deleted: every other open offer on it ends (the process's close steps, which send the
 *     buyer a kind email).
 *   - An order was paid at the seller's private price for Hearts: that price ends (first to
 *     pay gets it).
 *
 * Every step is safe to run twice for the same event. Nothing here touches a payment, a
 * refund or a payout.
 */
const settings = require('../../../src/config/configCapeSwapBuying');
const core = require('../../../src/util/capeswapOffersCore');
const pauseCore = require('../../../src/util/capeswapBuyerPauseCore');
const { isBuyingOn } = require('../capeswapBuying/switches');
const { syncBuyer } = require('../capeswapAntiScam/identifiers');

const rules = () => settings.offers || {};
// On the order: when its unpaid hold was counted as a failed deal (so it is counted once,
// also after an admin took the mark away)
const MISSED_KEY = 'capeswapOfferHoldMissed';
const PER_PAGE = 100;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const log = entry => {
  // What happened only. Never a person, a listing or an amount.
  console.log(`[capeswap-offers] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * The orders of one listing whose last step is one of the given ones.
 */
const ordersOfListing = async (client, listingId, lastTransitions) => {
  const response = await client.get('transactions/query', {
    listingId,
    lastTransitions: lastTransitions.join(','),
    perPage: PER_PAGE,
  });
  return response?.data || [];
};

/**
 * The listing's hold mark, from the holds that run on it now: the latest end, or no mark.
 */
const refreshHold = async ({ client, listingId, now = Date.now() }) => {
  const holding = await ordersOfListing(client, listingId, core.HOLD_STEPS);
  const ends = holding
    .map(tx => Date.parse(core.deadlineOf(tx) || ''))
    .filter(ms => Number.isFinite(ms) && ms > now);
  const until = ends.length > 0 ? new Date(Math.max(...ends)).toISOString() : null;
  const shown = await client.get('listings/show', { id: listingId });
  const saved = shown?.data?.attributes?.metadata?.[rules().holdKey]?.until || null;
  if (saved === until) {
    return null;
  }
  await client.post('listings/update', {
    id: listingId,
    metadata: { [rules().holdKey]: until ? { until } : null },
  });
  return { event: until ? 'hold-marked' : 'hold-cleared' };
};

/**
 * Did the seller close or delete the listing? (the order's listing, as Sharetribe gives it)
 */
const listingEndedOf = shown => {
  const listing = (shown?.included || []).find(item => item?.type === 'listing');
  const attributes = listing?.attributes || {};
  return attributes.deleted === true || attributes.state === 'closed';
};

/**
 * A hold that ran out unpaid counts as one failed deal for the buyer, once. Never when the
 * seller closed or deleted the listing: the buyer could not pay for it then.
 */
const markMissedHold = async ({ client, txId, at }) => {
  const fresh = await client.get('transactions/show', { id: txId, include: 'listing,customer' });
  const metadata = fresh?.data?.attributes?.metadata || {};
  if (metadata[MISSED_KEY]) {
    return null;
  }
  if (listingEndedOf(fresh)) {
    return { event: 'missed-hold-not-counted' };
  }
  const note = pauseCore.nextNote(pauseCore.faultNoteOf(metadata), 'mark', at);
  await client.post('transactions/update_metadata', {
    id: txId,
    metadata: { [pauseCore.FAULT_KEY]: note, [MISSED_KEY]: at },
  });
  // Anti-scam layer 3: a buyer now at the failed-deal limit goes on the banned list (does
  // nothing while ANTI_SCAM_BURNER_BLOCK is off; never throws)
  const buyerId = idOf(fresh?.data?.relationships?.customer?.data?.id);
  if (buyerId) {
    syncBuyer({ client, buyerId, written: { [txId]: note } });
  }
  return { event: 'missed-hold-marked' };
};

/**
 * Ends every open offer on a listing that nobody has accepted, with the process's own close
 * steps (CapeSwap is the actor; each sends the buyer the kind "no longer available" email).
 */
const closeOpenOffers = async ({ client, listingId, exceptTxId = null }) => {
  const waiting = await ordersOfListing(client, listingId, [
    ...core.SELLER_TURN_STEPS,
    ...core.BUYER_TURN_STEPS,
  ]);
  let closed = 0;
  let failed = 0;
  for (const tx of waiting) {
    const txId = idOf(tx?.id);
    const standing = core.standingOf(tx?.attributes?.lastTransition);
    if (!txId || txId === exceptTxId || !standing?.round) {
      continue;
    }
    const kind = standing.turn === core.PROVIDER ? 'offer' : 'counter';
    try {
      await client.post('transactions/transition', {
        id: txId,
        transition: `transition/close-${kind}-${standing.round}`,
        params: {},
      });
      closed += 1;
    } catch (e) {
      // 409: the offer moved on by itself in the meantime (answered, or it ran out)
      if (e?.status !== 409) {
        failed += 1;
      }
    }
  }
  if (failed > 0) {
    const error = new Error('close-offers-failed');
    error.status = 502;
    throw error;
  }
  return closed > 0 ? { event: 'open-offers-closed', closed } : null;
};

/**
 * The seller closed or deleted the listing: every accepted offer still waiting for the buyer's
 * payment ends too (the process's cancel-offer-hold step, CapeSwap is the actor). Nothing is
 * charged or refunded: no payment was started. The unit held for the buyer is let go. A hold
 * whose payment is already under way is left to its own steps.
 */
const endHolds = async ({ client, listingId }) => {
  const held = await ordersOfListing(client, listingId, core.ACCEPT_STEPS);
  let ended = 0;
  let failed = 0;
  for (const tx of held) {
    const txId = idOf(tx?.id);
    if (!txId) {
      continue;
    }
    try {
      await client.post('transactions/transition', {
        id: txId,
        transition: 'transition/cancel-offer-hold',
        params: {},
      });
      ended += 1;
    } catch (e) {
      // 409: it moved on by itself (the buyer paid, or the hold ran out)
      if (e?.status !== 409) {
        failed += 1;
      }
    }
  }
  if (failed > 0) {
    const error = new Error('end-holds-failed');
    error.status = 502;
    throw error;
  }
  return ended > 0 ? { event: 'holds-ended', ended } : null;
};

/**
 * After a paid order: when the listing has no unit left, the other open offers end.
 */
const closeOffersIfSold = async ({ client, listingId, txId }) => {
  const shown = await client.get('listings/show', { id: listingId, include: 'currentStock' });
  const stock = (shown?.included || []).find(i => i?.type === 'stock');
  const quantity = stock?.attributes?.quantity;
  if (Number.isInteger(quantity) && quantity > 0) {
    return null;
  }
  return closeOpenOffers({ client, listingId, exceptTxId: txId });
};

/**
 * An order paid at the seller's private price for Hearts ends that price: first to pay gets it.
 */
const endHeartsPrice = async ({ client, tx, listingId, at }) => {
  const key = rules().hearts?.key;
  if (!key || tx?.attributes?.protectedData?.[rules().hearts.orderNote] !== true) {
    return null;
  }
  const shown = await client.get('listings/show', { id: listingId });
  const running = core.heartsOfferOf(shown?.data?.attributes?.metadata, { now: Date.parse(at) });
  if (!running) {
    return null;
  }
  // The time it was sent stays: the seller's next one is still at most once in 7 days
  await client.post('listings/update', {
    id: listingId,
    privateData: { [key]: null },
    metadata: { [key]: { sentAt: running.sentAt, until: at } },
  });
  return { event: 'hearts-price-ended' };
};

const offersWatchWanted = (env = process.env) => isBuyingOn('offers', env);

/**
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {Function?} options.now
 * @returns {{ name, eventTypes, handle }} a handler for the event watcher
 */
const createOffersHandler = ({ client, now = () => Date.now() }) => ({
  name: 'offers',
  eventTypes: ['transaction/transitioned', 'listing/updated', 'listing/deleted'],
  handle: async events => {
    let failed = 0;
    const attempt = async (name, fn) => {
      try {
        const done = await fn();
        if (done) {
          log(done);
        }
      } catch (e) {
        failed += 1;
        log({ event: 'step-failed', step: name, status: e?.status || null });
      }
    };
    for (const event of events) {
      const { eventType, resource, resourceId, previousValues, createdAt } =
        event?.attributes || {};
      const at =
        typeof createdAt === 'string' ? createdAt : new Date(createdAt || now()).toISOString();

      if (eventType === 'listing/updated' || eventType === 'listing/deleted') {
        const listingId = idOf(resourceId) || idOf(resource?.id);
        const closedNow =
          eventType === 'listing/deleted' ||
          (previousValues?.attributes?.state === 'published' &&
            resource?.attributes?.state === 'closed');
        if (listingId && closedNow) {
          await attempt('closeOpenOffers', () => closeOpenOffers({ client, listingId }));
          await attempt('endHolds', () => endHolds({ client, listingId }));
        }
        continue;
      }

      const tx = resource;
      const txId = idOf(tx?.id) || idOf(resourceId);
      const last = tx?.attributes?.lastTransition;
      const listingId = idOf(tx?.relationships?.listing?.data?.id);
      if (!txId || typeof last !== 'string' || !listingId) {
        continue;
      }
      if (core.ACCEPT_STEPS.includes(last) || core.HOLD_OVER_STEPS.includes(last)) {
        await attempt('refreshHold', () => refreshHold({ client, listingId, now: now() }));
      }
      if (core.HOLD_EXPIRED_STEPS.includes(last)) {
        await attempt('markMissedHold', () => markMissedHold({ client, txId, at }));
      }
      if (core.PAID_STEPS.includes(last)) {
        await attempt('closeOffersIfSold', () => closeOffersIfSold({ client, listingId, txId }));
        await attempt('endHeartsPrice', () => endHeartsPrice({ client, tx, listingId, at }));
      }
    }
    return failed > 0 ? { failed } : {};
  },
});

module.exports = {
  MISSED_KEY,
  refreshHold,
  markMissedHold,
  closeOpenOffers,
  endHolds,
  closeOffersIfSold,
  endHeartsPrice,
  offersWatchWanted,
  createOffersHandler,
};
