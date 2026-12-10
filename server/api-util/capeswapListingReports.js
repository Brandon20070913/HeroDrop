/**
 * CapeSwap listing reports (fix #42 of the "50 fixes" job): "Report this listing" on the item
 * page, and the "Reported listings" queue on /admin/review.
 *
 * A report is saved on the listing, in its metadata (only CapeSwap can write it, with the
 * Integration API), as { reason, at, by }. "by" is a short code made from the reporter's
 * account with a secret of this server: it tells two reports from the same person apart (so a
 * second tap adds nothing) but can't be turned back into a person. No name, email or text from
 * the reporter is saved. Details and photos come by email.
 *
 *   listing metadata.capeswapReports = {
 *     open: [{ reason, at, by }],                       waiting for the team (at most 50)
 *     decided: [{ at, action, count, reasons }],        the last 10 decisions
 *   }
 */
const crypto = require('crypto');
const { scanListings, includedLookup, imagesOf, idOf } = require('./capeswapReview/listingScan');

const KEY = 'capeswapReports';
// The first five are the "Report this listing" reasons of fix #42. The rest are the reasons of
// Block and report (22 features, 5; src/config/configFeatures22.js), which shares 'other'.
const REASONS = [
  'counterfeit',
  'copied-photos',
  'wrong-item',
  'mature-not-marked',
  'other',
  'fake-or-bootleg',
  'scam',
  'rude-or-abusive',
  'offensive-photo',
];
const ACTIONS = ['dismiss', 'close'];
const MAX_OPEN = 50;
const MAX_DECIDED = 10;
const PHOTO_VARIANT = 'scaled-small';
const LIST_CACHE_MS = 30 * 1000;

// Any long secret of this server works; a restart without one only means a person could report
// the same listing for the same reason once more.
const SECRET =
  process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET || crypto.randomBytes(32).toString('hex');

let listCache = null;

const log = entry => {
  // Listing IDs and what happened only. Never a person.
  console.log(`[capeswap-listing-reports] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const reporterCodeOf = userId =>
  crypto
    .createHmac('sha256', SECRET)
    .update(`listing-report:${userId}`)
    .digest('hex')
    .slice(0, 16);

const reportsOf = metadata => {
  const saved = metadata?.[KEY] || {};
  return {
    open: Array.isArray(saved.open) ? saved.open : [],
    decided: Array.isArray(saved.decided) ? saved.decided : [],
  };
};

const countReasons = open =>
  open.reduce((counts, r) => ({ ...counts, [r.reason]: (counts[r.reason] || 0) + 1 }), {});

/**
 * Saves one report.
 *
 * @returns {Promise<Object>} { ok: true, already? } or { ok: false, error: 'not-found' | 'own-listing' }
 */
const addReport = async ({ client, listingId, userId, reason, now = new Date() }) => {
  const shown = await client.get('listings/show', { id: listingId, include: 'author' });
  const listing = shown?.data;
  if (!listing) {
    return { ok: false, error: 'not-found' };
  }
  if (idOf(listing.relationships?.author?.data?.id) === userId) {
    return { ok: false, error: 'own-listing' };
  }
  const reports = reportsOf(listing.attributes?.metadata);
  const by = reporterCodeOf(userId);
  if (reports.open.some(r => r.by === by && r.reason === reason)) {
    return { ok: true, already: true };
  }
  const open = [...reports.open, { reason, at: now.toISOString(), by }].slice(-MAX_OPEN);
  await client.post('listings/update', {
    id: listingId,
    metadata: { [KEY]: { ...reports, open } },
  });
  listCache = null;
  log({ event: 'reported', reason, listingId, open: open.length });
  return { ok: true };
};

const summary = (listing, lookup) => {
  const attributes = listing.attributes || {};
  const authorId = idOf(listing.relationships?.author?.data?.id);
  const author = authorId ? lookup.get(`user/${authorId}`) : null;
  return {
    id: idOf(listing.id),
    title: attributes.title || '',
    state: attributes.state,
    authorName: author?.attributes?.profile?.displayName || '',
    photos: imagesOf(listing, lookup, PHOTO_VARIANT),
  };
};

/**
 * Every listing with open reports, the newest report first.
 */
const listReports = async (client, { fresh = false } = {}) => {
  if (!fresh && listCache && Date.now() - listCache.at < LIST_CACHE_MS) {
    return listCache.value;
  }
  const { data, included } = await scanListings(client, {
    states: 'published,closed,pendingApproval',
    include: 'images,author',
    'fields.image': `variants.${PHOTO_VARIANT}`,
  });
  const lookup = includedLookup(included);
  const items = data
    .map(listing => ({ listing, reports: reportsOf(listing.attributes?.metadata) }))
    .filter(({ reports }) => reports.open.length > 0)
    .map(({ listing, reports }) => {
      const times = reports.open.map(r => r.at).sort();
      return {
        listing: summary(listing, lookup),
        count: reports.open.length,
        people: new Set(reports.open.map(r => r.by)).size,
        reasons: countReasons(reports.open),
        firstAt: times[0],
        newestAt: times[times.length - 1],
      };
    })
    .sort((a, b) => (a.newestAt < b.newestAt ? 1 : -1));
  const value = { items };
  listCache = { at: Date.now(), value };
  return value;
};

/**
 * The team's decision: "dismiss" clears the reports and leaves the listing as it is; "close"
 * clears them and closes the listing, like the seller's own "Close listing". (A seller can open
 * a closed listing again; a listing that keeps coming back needs the seller's account looked at
 * in Console.)
 */
const decide = async ({ client, listingId, action, now = new Date() }) => {
  const shown = await client.get('listings/show', { id: listingId });
  const listing = shown?.data;
  if (!listing) {
    return { ok: false, error: 'not-found' };
  }
  const reports = reportsOf(listing.attributes?.metadata);
  if (reports.open.length === 0) {
    return { ok: false, error: 'nothing-open' };
  }
  const decided = [
    ...reports.decided,
    {
      at: now.toISOString(),
      action,
      count: reports.open.length,
      reasons: countReasons(reports.open),
    },
  ].slice(-MAX_DECIDED);
  await client.post('listings/update', {
    id: listingId,
    metadata: { [KEY]: { open: [], decided } },
  });
  const willClose = action === 'close' && listing.attributes?.state === 'published';
  if (willClose) {
    await client.post('listings/close', { id: listingId });
  }
  listCache = null;
  log({ event: action, listingId, count: reports.open.length, closed: willClose });
  return { ok: true, closed: willClose };
};

const clearCacheForTests = () => {
  listCache = null;
};

module.exports = {
  addReport,
  listReports,
  decide,
  reporterCodeOf,
  REASONS,
  ACTIONS,
  KEY,
  clearCacheForTests,
};
