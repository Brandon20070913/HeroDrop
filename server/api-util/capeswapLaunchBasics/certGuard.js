/**
 * CapeSwap launch basics, Build 2: after a live graded listing is saved, look for another open
 * or held listing with the same grading company and certificate number (capeswapGradesCore.js
 * certKeyOf: spaces and dashes left out, capitals). Like Edition Number Guard
 * (capeswapFirsts/editionGuard.js), but both listings are held:
 *
 *   - each live one is closed, and both go to "Certificate duplicates" on /admin/review;
 *   - each carries in its metadata (anyone can read metadata, and the number is on the listing
 *     already):
 *
 *       certReview: { status: 'pending', otherListingId, key, closedByReview, at }
 *
 *     Approve opens that listing again; Reject keeps it closed, with a short reason for the
 *     seller (capeswapFirsts/reviewQueues.js). A listing closed this way stays closed while it
 *     waits, and after a Reject (capeswapReview/flags.js mustStayClosed).
 *
 * Left out: collection items, sold-out listings (stock 0: a sold item listed again by its buyer
 * is not a duplicate), "other" companies, and a pair the team has already seen.
 *
 * Off (configLaunchBasics.js certCheck, LAUNCH_CERT_CHECK_ENABLED) = nothing is checked.
 * Changes are written with the Integration API, which the listing watcher skips, so a change
 * made here never sets off another check.
 */
const { certKeyOf } = require('../../../src/util/capeswapGradesCore');
const { scanListings, includedLookup, idOf } = require('../capeswapReview/listingScan');
const { updateListingMetadata } = require('../capeswapFirsts/integration');
const { isLaunchBasicOn } = require('./switches');

const CERT_REVIEW = 'certReview';
const LIVE_STATES = ['published', 'pendingApproval'];
const COLLECTION_LISTING_TYPE = 'capeswap-collection';
const MAX_PAGES = 20;

const log = entry => {
  console.log(`[capeswap-launch-basics] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const createdAtOf = listing => {
  const at = listing?.attributes?.createdAt;
  const time = at instanceof Date ? at.getTime() : Date.parse(at);
  return Number.isFinite(time) ? time : 0;
};

// The stock left (null when the listing has no stock record)
const stockOf = (listing, lookup) => {
  const ref = listing?.relationships?.currentStock?.data;
  if (!ref) {
    return null;
  }
  const quantity = lookup.get(`stock/${idOf(ref.id)}`)?.attributes?.quantity;
  return Number.isFinite(quantity) ? quantity : null;
};

// Open (published, waiting for approval) or held by this check, and not sold out
const isOpenOrHeld = (listing, lookup) => {
  const attributes = listing?.attributes || {};
  if (attributes.publicData?.listingType === COLLECTION_LISTING_TYPE) {
    return false;
  }
  if (stockOf(listing, lookup) === 0) {
    return false;
  }
  return (
    LIVE_STATES.includes(attributes.state) ||
    (attributes.state === 'closed' && attributes.metadata?.[CERT_REVIEW]?.status === 'pending')
  );
};

// Holds one listing of the pair: closed while live, and waiting for the team
const hold = async ({ client, id, state, otherListingId, key, at }) => {
  const closing = state === 'published';
  await updateListingMetadata(
    id,
    {
      [CERT_REVIEW]: { status: 'pending', otherListingId, key, closedByReview: closing, at },
    },
    client
  );
  if (closing) {
    await client.post('listings/close', { id });
  }
};

/**
 * Build 2's duplicate certificate check on one listing.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {string} params.listingId
 * @param {Object} params.listing the listing as listings/show returns it (data)
 * @returns {Promise<'held'|null>} what was done
 */
const certGuard = async ({ client, listingId, listing, env = process.env, now = Date.now() }) => {
  if (!isLaunchBasicOn('certCheck', env)) {
    return null;
  }
  const attributes = listing?.attributes || {};
  const { state, publicData = {}, metadata = {} } = attributes;
  const key = certKeyOf(publicData);
  if (!key || !LIVE_STATES.includes(state) || publicData.listingType === COLLECTION_LISTING_TYPE) {
    return null;
  }

  const { data, included } = await scanListings(
    client,
    { states: 'published,pendingApproval,closed', include: 'currentStock' },
    { maxPages: MAX_PAGES }
  );
  const lookup = includedLookup(included);
  const self = data.find(l => idOf(l.id) === listingId);
  if (self && stockOf(self, lookup) === 0) {
    return null;
  }
  const match = data
    .filter(l => idOf(l.id) !== listingId && isOpenOrHeld(l, lookup))
    .filter(l => certKeyOf(l.attributes?.publicData) === key)
    .sort((a, b) => createdAtOf(a) - createdAtOf(b))[0];
  if (!match) {
    return null;
  }

  const matchId = idOf(match.id);
  // The team already has (or had) this pair: nothing new to send
  if (metadata[CERT_REVIEW]?.otherListingId === matchId) {
    return null;
  }
  const at = new Date(now).toISOString();
  await hold({ client, id: listingId, state, otherListingId: matchId, key, at });

  // The other listing: held too, unless it already waits for the team (with a third listing)
  // or the team already decided on this pair
  const otherReview = match.attributes?.metadata?.[CERT_REVIEW];
  const otherWaits = otherReview?.status === 'pending';
  const otherSeen = otherReview?.otherListingId === listingId;
  if (!otherWaits && !otherSeen) {
    await hold({
      client,
      id: matchId,
      state: match.attributes?.state,
      otherListingId: listingId,
      key,
      at,
    });
  }
  log({ action: 'cert-held', listingId, otherListingId: matchId });
  return 'held';
};

module.exports = { certGuard, CERT_REVIEW };
