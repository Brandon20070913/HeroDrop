/**
 * CapeSwap seller reliability, Build 1: count a seller's late orders, email them, and pause their
 * listings. Runs inside the seller numbers job (capeswapSellerStats/recountSeller.js): after
 * every order change that matters, and in the daily pass over every seller, so an order that
 * becomes late with no new step is still counted within a day.
 *
 * The rules are in src/util/capeswapLateShippingCore.js. What this file does:
 *
 * 1. Marks each newly late order (its metadata, capeswapLate.countedAt), so it is emailed once.
 * 2. Emails the seller for each one: why it is late and where they stand ("1 of 3").
 * 3. At 3 late orders in 90 days: saves the pause on the seller (metadata sellingPause, which
 *    the seller can't change), closes their listings for sale and marks each one (listing
 *    metadata sellingPause.closed), and emails the owner. A marked listing stays closed: the
 *    listing checks close it again if the seller opens it, and away mode never opens it. A new
 *    listing published while paused is closed and marked too (holdListingForPause).
 * 4. At 5: the same, with no end date. Only the owner lifts it, on /admin (liftPause).
 * 5. When a 30-day pause is over: opens the marked listings again (or, for a seller who is
 *    away, hands them to away mode to open on the seller's own date) and clears the pause.
 *
 * It never charges, holds or refunds anything, and never changes an order's step.
 */
const core = require('../../../src/util/capeswapLateShippingCore');
const configSellerReliability = require('../../../src/config/configSellerReliability');
const awayCore = require('../capeswapAway/core');
const { isLaunchBasicOn, payoutFromVersion } = require('../capeswapLaunchBasics/switches');
const { isReliabilityOn, lateCountFrom } = require('./switches');
const emails = require('./emails');

const COLLECTION_LISTING_TYPE = 'capeswap-collection';
const PER_PAGE = 100;
// A safety stop: 10 pages of 100 listings
const MAX_PAGES = 10;
const MAX_AWAY_LISTINGS = 500;

const rules = () => configSellerReliability.lateShipping || {};
const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const log = entry => {
  // Counts and what happened only. Never a person's details.
  console.log(`[capeswap-late-shipping] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * The first order process version whose "Mark as shipped" window asks for the tracking number
 * (launch basics Build 5), or null while that build is off.
 */
const trackingFromVersion = env =>
  isLaunchBasicOn('payoutAfterDelivery', env) ? payoutFromVersion(env) : null;

/**
 * The options the late rules need on this server.
 */
const countOptions = (env, now) => ({
  now,
  countFrom: lateCountFrom(env),
  trackingFromVersion: trackingFromVersion(env),
});

const isForSale = listing => {
  const publicData = listing?.attributes?.publicData || {};
  return publicData.listingType !== COLLECTION_LISTING_TYPE && !publicData.capeswapHolder;
};

/**
 * Every listing of the seller in these states (read first, changed after, so closing one
 * doesn't move the pages).
 */
const sellerListings = async (client, sellerId, states) => {
  const found = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('listings/query', {
      authorId: sellerId,
      states,
      perPage: PER_PAGE,
      page,
    });
    (res?.data || []).forEach(l => found.push(l));
    if (page >= (res?.meta?.totalPages || 1)) {
      break;
    }
  }
  return found;
};

const pauseMark = at => ({ [core.LISTING_PAUSE_KEY]: { closed: true, at } });

/**
 * Closes the seller's listings for sale and marks them. Listings waiting for approval are only
 * marked, so they aren't approved while the pause lasts.
 *
 * @returns {Promise<number>} how many listings were closed
 */
const closeListings = async (client, sellerId, at) => {
  const listings = (await sellerListings(client, sellerId, 'published,pendingApproval')).filter(
    isForSale
  );
  let closed = 0;
  for (const listing of listings) {
    const id = idOf(listing.id);
    const { state, metadata } = listing.attributes || {};
    if (!core.closedByPause(metadata)) {
      await client.post('listings/update', { id, metadata: pauseMark(at) });
    }
    if (state === 'published') {
      await client.post('listings/close', { id });
      closed += 1;
    }
  }
  return closed;
};

/**
 * Opens again the listings a pause closed (never one a review or another check keeps closed),
 * and removes the marks. A seller who is away gets them back on their own away date.
 *
 * @returns {Promise<{ opened: number, toAway: number }>}
 */
const reopenListings = async (client, user) => {
  const sellerId = idOf(user?.id);
  const profile = user?.attributes?.profile || {};
  const isAway = !!profile.publicData?.awayUntil;
  const marked = (await sellerListings(client, sellerId, 'closed,pendingApproval')).filter(l =>
    core.closedByPause(l.attributes?.metadata)
  );
  let opened = 0;
  const toAway = [];
  for (const listing of marked) {
    const id = idOf(listing.id);
    const { state, metadata = {} } = listing.attributes || {};
    await client.post('listings/update', { id, metadata: { [core.LISTING_PAUSE_KEY]: null } });
    const rest = { ...metadata, [core.LISTING_PAUSE_KEY]: null };
    if (state === 'closed' && !awayCore.keptClosedBySite(rest)) {
      if (isAway) {
        toAway.push(id);
      } else {
        await client.post('listings/open', { id });
        opened += 1;
      }
    }
  }
  if (toAway.length > 0) {
    const saved = profile.privateData?.[awayCore.PRIVATE_KEY] || {};
    const listingIds = [...new Set([...awayCore.listingIdsOf(profile.privateData), ...toAway])];
    await client.post('users/update_profile', {
      id: sellerId,
      privateData: {
        [awayCore.PRIVATE_KEY]: {
          ...saved,
          listingIds: listingIds.slice(0, MAX_AWAY_LISTINGS),
        },
      },
    });
  }
  return { opened, toAway: toAway.length };
};

const savePause = (client, sellerId, pause) =>
  client.post('users/update_profile', {
    id: sellerId,
    metadata: { [core.PAUSE_KEY]: pause },
  });

/**
 * The listing's title, for the email. Never fails.
 */
const titleOfOrder = async (client, txId) => {
  try {
    const shown = await client.get('transactions/show', { id: txId, include: 'listing' });
    const listing = (shown?.included || []).find(r => r?.type === 'listing');
    return listing?.attributes?.title || '';
  } catch (e) {
    return '';
  }
};

/**
 * Counts one seller's late orders and does what the count calls for.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {Object} params.user the seller (users/show), with email and metadata
 * @param {Array<Object>} params.txs every order they sold (transactions/query)
 * @param {number} params.now milliseconds
 * @param {Object?} params.env
 * @param {Object?} params.sender an email sender (tests)
 * @returns {Promise<{ late90: number, pause: Object|null, newlyCounted: number }|null>} null
 *   while the build is off
 */
const applyLateShipping = async ({ client, user, txs, now, env = process.env, sender }) => {
  if (!isReliabilityOn('lateShipping', env)) {
    return null;
  }
  const sellerId = idOf(user?.id);
  const profile = user?.attributes?.profile || {};
  const result = core.lateShippingOf(txs, countOptions(env, now));
  const nowIso = new Date(now).toISOString();

  // 1. Mark the newly late orders
  const fresh = result.counted.filter(o => !o.countedAt).sort((a, b) => a.lateAt - b.lateAt);
  for (const order of fresh) {
    const tx = (txs || []).find(t => idOf(t?.id) === order.id);
    const saved = tx?.attributes?.metadata?.[core.LATE_KEY] || {};
    await client.post('transactions/update_metadata', {
      id: order.id,
      metadata: { [core.LATE_KEY]: { ...saved, countedAt: nowIso } },
    });
  }

  // 2. The pause
  const pauseBefore = core.pauseOf(profile.metadata);
  const step = core.nextPauseStep({
    pause: pauseBefore,
    late90: result.late90,
    newlyCounted: fresh.length,
    now,
  });
  let pause = pauseBefore;
  if (step.action === 'pause' || step.action === 'end') {
    pause =
      step.action === 'end'
        ? { level: core.LEVEL_ENDED, since: nowIso, until: null }
        : { level: core.LEVEL_PAUSED, since: nowIso, until: step.until };
    // Saved first, so a listing published meanwhile is held too
    await savePause(client, sellerId, pause);
    const closed = await closeListings(client, sellerId, nowIso);
    log({ event: step.action, late90: result.late90, closed });
    const to = emails.ownerEmail(env);
    if (to) {
      await emails.sendEmail({
        to,
        email: emails.sellerPausedEmail({
          sellerId,
          sellerName: profile.displayName,
          action: step.action,
          until: pause.until,
          counted: result.counted,
          closed,
          rules: rules(),
        }),
        idempotencyKey: `seller-${step.action}-${sellerId}-${nowIso.slice(0, 10)}`,
        kind: `owner-${step.action}`,
        sender,
        env,
      });
    } else {
      log({ event: 'owner-email-not-set', kind: `owner-${step.action}` });
    }
  } else if (step.action === 'reopen') {
    const reopened = await reopenListings(client, user);
    await savePause(client, sellerId, null);
    pause = null;
    log({ event: 'reopen', ...reopened });
  }

  // 3. One email to the seller for each newly late order
  for (const order of fresh) {
    const countThen = result.counted.filter(o => o.lateAt <= order.lateAt).length;
    const isLast = order === fresh[fresh.length - 1];
    await emails.sendEmail({
      to: user?.attributes?.email,
      email: emails.lateOrderEmail({
        firstName: profile.firstName,
        order,
        title: await titleOfOrder(client, order.id),
        standing: core.standingOf(countThen),
        pause: isLast ? pause : null,
        rules: rules(),
      }),
      idempotencyKey: `late-order-${order.id}`,
      kind: 'late-order',
      sender,
      env,
    });
  }
  if (fresh.length > 0) {
    log({ event: 'counted', newlyCounted: fresh.length, late90: result.late90 });
  }
  return { late90: result.late90, pause, newlyCounted: fresh.length };
};

/**
 * A listing published or waiting for approval while its seller is paused: close it and mark it.
 * Called by the listing checks (capeswapReview/listingChecks.js).
 *
 * @returns {Promise<'held'|null>}
 */
const holdListingForPause = async ({ client, listingId, listing, now = Date.now(), env }) => {
  if (!isReliabilityOn('lateShipping', env)) {
    return null;
  }
  const { state, metadata } = listing?.attributes || {};
  if (
    !['published', 'pendingApproval'].includes(state) ||
    !isForSale(listing) ||
    core.closedByPause(metadata)
  ) {
    return null;
  }
  const shown = await client.get('listings/show', { id: listingId, include: 'author' });
  const authorId = idOf(shown?.data?.relationships?.author?.data?.id);
  if (!authorId) {
    return null;
  }
  const author = (await client.get('users/show', { id: authorId }))?.data;
  if (!core.isPausedNow(author?.attributes?.profile?.metadata, now)) {
    return null;
  }
  await client.post('listings/update', {
    id: listingId,
    metadata: pauseMark(new Date(now).toISOString()),
  });
  if (state === 'published') {
    await client.post('listings/close', { id: listingId });
  }
  log({ event: 'held-new-listing' });
  return 'held';
};

/**
 * The owner lifts a seller's pause on /admin: the pause is cleared and the listings it closed
 * open again.
 *
 * @returns {Promise<{ opened: number, toAway: number }>}
 */
const liftPause = async ({ client, sellerId }) => {
  const user = (await client.get('users/show', { id: sellerId }))?.data;
  if (!user) {
    return { opened: 0, toAway: 0 };
  }
  const reopened = await reopenListings(client, user);
  await savePause(client, sellerId, null);
  log({ event: 'lifted', ...reopened });
  return reopened;
};

module.exports = {
  applyLateShipping,
  holdListingForPause,
  liftPause,
  countOptions,
  closeListings,
  reopenListings,
};
