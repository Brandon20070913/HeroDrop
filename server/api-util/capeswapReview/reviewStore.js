/**
 * CapeSwap review: reading and writing review flags with the Integration API.
 *
 * - flagListing: a check found something. Saves the flag on the listing and, for knockoffs
 *   and prices far below retail, closes it. A listing that is still "pending approval" (the
 *   listing review gate) can't be closed: it is held back instead, and stays pending.
 * - listForReview: everything waiting for the owner, newest first, plus the false alarms he
 *   approved (to tune the knockoff word list later).
 * - approve / keepClosed: his two buttons on /admin/review.
 */
const flags = require('./flags');
const { scanListings, includedLookup, imagesOf, idOf } = require('./listingScan');
const { isFeature22On } = require('../capeswapFeatures22/switches');

const PHOTO_VARIANT = 'scaled-small';
const REVIEW_LIST_CACHE_MS = 30 * 1000;

let listCache = null; // { at, value }

const logReview = entry => {
  // Listing IDs and what was decided only. Never a person's details.
  console.log(`[capeswap-ai-review] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const readListing = async (client, listingId) => {
  const res = await client.get('listings/show', { id: listingId });
  return res?.data || null;
};

/**
 * Saves a flag on a listing; closes it when asked to and it is open.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {string} params.listingId
 * @param {Object} params.flag { kind, reason, words?, otherListingId?, imageIds?, imageId? }
 * @param {boolean?} params.close
 * @param {Object?} params.extraMetadata more metadata to write in the same update
 * @returns {Promise<{ closed: boolean }>}
 */
const flagListing = async ({ client, listingId, flag, close = false, extraMetadata = {} }) => {
  const listing = await readListing(client, listingId);
  if (!listing) {
    return { closed: false };
  }
  const { metadata = {}, state } = listing.attributes || {};
  const willClose = close && state === 'published';
  // "Held": closed now, or kept from being approved while it waits as pending
  const held = willClose || (close && state === 'pendingApproval');
  const review = flags.withFlag(flags.reviewOf(metadata), flag, { closed: held });
  await client.post('listings/update', {
    id: listingId,
    metadata: { ...extraMetadata, [flags.REVIEW_KEY]: review },
  });
  if (willClose) {
    await client.post('listings/close', { id: listingId });
  }
  listCache = null;
  logReview({ action: 'flagged', kind: flag.kind, listingId, closed: willClose });
  return { closed: willClose };
};

const summary = (listing, lookup) => {
  const attributes = listing.attributes || {};
  const authorId = idOf(listing.relationships?.author?.data?.id);
  const author = authorId ? lookup.get(`user/${authorId}`) : null;
  return {
    id: idOf(listing.id),
    title: attributes.title || '',
    state: attributes.state,
    createdAt: attributes.createdAt,
    price: attributes.price || null,
    authorId,
    authorName: author?.attributes?.profile?.displayName || '',
    photos: imagesOf(listing, lookup, PHOTO_VARIANT),
  };
};

/**
 * Everything waiting for the owner, newest flag first, and the approved false alarms.
 *
 * @param {Object} client
 * @param {Object?} options { fresh: true to skip the 30-second saved copy }
 */
const listForReview = async (client, { fresh = false } = {}) => {
  if (!fresh && listCache && Date.now() - listCache.at < REVIEW_LIST_CACHE_MS) {
    return listCache.value;
  }
  const { data, included } = await scanListings(client, {
    states: 'published,closed,pendingApproval',
    include: 'images,author',
    'fields.image': `variants.${PHOTO_VARIANT}`,
  });
  const lookup = includedLookup(included);
  const byId = new Map(data.map(l => [idOf(l.id), l]));

  const items = [];
  const falseAlarms = [];
  data.forEach(listing => {
    const review = flags.reviewOf(listing.attributes?.metadata);
    if (review.state === flags.STATE_OPEN) {
      const newest = review.flags.reduce((t, f) => (f.at > t ? f.at : t), review.openedAt || '');
      items.push({
        listing: summary(listing, lookup),
        review,
        newestAt: newest,
        // Reused photos: the other seller's listing, for side by side
        others: review.flags
          .filter(f => f.otherListingId && byId.has(f.otherListingId))
          .map(f => summary(byId.get(f.otherListingId), lookup)),
      });
    }
    (review.approvedFlags || [])
      .filter(f => f.kind === 'knockoff' || f.kind === 'snap-knockoff')
      .forEach(f => {
        falseAlarms.push({
          listingId: idOf(listing.id),
          title: listing.attributes?.title || '',
          words: f.words || [],
          decidedAt: review.decidedAt,
        });
      });
  });
  items.sort((a, b) => (a.newestAt < b.newestAt ? 1 : -1));
  falseAlarms.sort((a, b) => ((a.decidedAt || '') < (b.decidedAt || '') ? 1 : -1));
  const value = { items, falseAlarms };
  listCache = { at: Date.now(), value };
  return value;
};

/**
 * Approve: clear the flags and open the listing again if a check closed it. An approved photo
 * proof gets its badge.
 */
const approve = async ({ client, listingId, now = new Date(), remember = true }) => {
  const listing = await readListing(client, listingId);
  if (!listing) {
    return { ok: false, error: 'not-found' };
  }
  const { metadata = {}, state } = listing.attributes || {};
  const review = flags.reviewOf(metadata);
  if (review.state !== flags.STATE_OPEN && review.state !== flags.STATE_KEPT_CLOSED) {
    return { ok: false, error: 'nothing-to-review' };
  }
  const proof = review.flags.find(f => f.kind === 'photo-proof' && f.imageId);
  const proofMaybe = proof
    ? {
        photoProof: {
          imageId: proof.imageId,
          date: proof.proofDate || now.toISOString().slice(0, 10),
          at: now.toISOString(),
          by: 'review',
        },
      }
    : {};
  await client.post('listings/update', {
    id: listingId,
    // remember: false when a flag cleared by itself, so it is not kept as "approved"
    metadata: { ...proofMaybe, [flags.REVIEW_KEY]: flags.approvedReview(review, { remember }) },
  });
  const reopen = review.closedByReview && state === 'closed';
  if (reopen) {
    await client.post('listings/open', { id: listingId });
  }
  // Listing review gate: a held-back pending listing goes live with the owner's Approve
  const goLive = state === 'pendingApproval' && isFeature22On('reviewGate');
  if (goLive) {
    await client.post('listings/approve', { id: listingId });
  }
  listCache = null;
  logReview({
    action: 'approved',
    listingId,
    kinds: review.flags.map(f => f.kind),
    reopen,
    ...(goLive ? { goLive } : {}),
  });
  return { ok: true, reopened: reopen || goLive };
};

/**
 * Keep closed: the listing stays closed (it is closed now if it was open), and the reason is
 * written down.
 */
const keepClosed = async ({ client, listingId, reason }) => {
  const listing = await readListing(client, listingId);
  if (!listing) {
    return { ok: false, error: 'not-found' };
  }
  const { metadata = {}, state } = listing.attributes || {};
  const review = flags.reviewOf(metadata);
  if (review.state !== flags.STATE_OPEN) {
    return { ok: false, error: 'nothing-to-review' };
  }
  await client.post('listings/update', {
    id: listingId,
    metadata: { [flags.REVIEW_KEY]: flags.keptClosedReview(review, { reason }) },
  });
  if (state === 'published') {
    await client.post('listings/close', { id: listingId });
  }
  listCache = null;
  logReview({ action: 'kept-closed', listingId, kinds: review.flags.map(f => f.kind) });
  return { ok: true };
};

const clearCacheForTests = () => {
  listCache = null;
};

module.exports = { flagListing, listForReview, approve, keepClosed, clearCacheForTests };
