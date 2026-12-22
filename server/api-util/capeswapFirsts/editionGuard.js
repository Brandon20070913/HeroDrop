/**
 * CapeSwap Edition Number Guard (6): after a live listing with an edition number is saved, look
 * for another open or held listing with the same edition number and size (and the same brand,
 * when both have one) and an alike title (capeswapProofCore.js isSameEdition).
 *
 * On a match, the newer of the two is closed and both go to the Edition duplicates queue on
 * /admin/review. The older one stays live. What each listing carries in its metadata (anyone
 * can read metadata, so only what the listing page may show):
 *
 *   editionCheck:  { key: '123/1000', unique: true|false, at }
 *                  "Unique on CapeSwap" shows while unique is true for the same numbers
 *   editionReview: { status: 'pending', otherListingId, kind: 'duplicate', closedByReview, at }
 *                  on the newer listing only. Approve opens it again; Reject keeps it closed,
 *                  with a short reason for the seller (reviewQueues.js).
 *   editionHandedOn: { key, at } on a listing whose buyer listed the item again (CapeSwap
 *                  History, 17). That listing no longer counts for the same numbers, so the
 *                  same item, sold and listed again, is not taken for a duplicate.
 *
 * The protection suite's edition lock (PROTECT_EDITION_LOCK) runs this too, and looks further:
 * the same number counts whatever edition size the other listing gives, and a listing also
 * matches one that was kept closed by the team or whose seller is banned. A match with one of
 * those is always held, and says so: editionReview.kind stays 'duplicate', with banned: true.
 * Listings the team already let pass beside this one are remembered in editionReview.passed, so
 * a third listing with the number is still found and no approval is asked for twice. A listing that
 * was for sale before the lock was switched on is never held by it, until its seller changes the
 * price or the photos (capeswapProtection/existingListings.js): the other one is held instead. Two
 * of those get the older check only.
 *
 * Listings are read page by page (the edition fields aren't searchable), at most
 * MAX_PAGES x 100 listings.
 */
const configFirsts = require('../../../src/config/configFirsts');
const { editionOf, editionKeyOf, isSameEdition } = require('../../../src/util/capeswapProofCore');
const { scanListings, includedLookup } = require('../capeswapReview/listingScan');
const { isLeftAlone } = require('../capeswapProtection/existingListings');
const { isProtectionOn } = require('../capeswapProtection/settings');
const { isFirstOn } = require('./switches');
const { updateListingMetadata } = require('./integration');

const EDITION_CHECK = 'editionCheck';
const EDITION_REVIEW = 'editionReview';
const LIVE_STATES = ['published', 'pendingApproval'];
const COLLECTION_LISTING_TYPE = 'capeswap-collection';
const MAX_PAGES = 20;

const log = entry => {
  console.log(`[capeswap-firsts-guard] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const rules = locked => ({
  anySize: locked,
  minLikeness: configFirsts.editionMinTitleLikeness,
  ignoredWords: configFirsts.editionTitleIgnoredWords,
});

// The item was sold and its buyer listed it again (17): this listing no longer counts for
// these numbers
const isHandedOn = attributes => {
  const handedOn = attributes?.metadata?.editionHandedOn;
  const edition = editionOf(attributes?.publicData);
  return !!handedOn && !!edition && handedOn.key === editionKeyOf(edition);
};

// Open (published, waiting for approval) or held (closed by this check, waiting for a decision)
const isOpenOrHeld = listing => {
  const attributes = listing?.attributes || {};
  if (attributes.publicData?.listingType === COLLECTION_LISTING_TYPE || isHandedOn(attributes)) {
    return false;
  }
  return (
    LIVE_STATES.includes(attributes.state) ||
    (attributes.state === 'closed' && attributes.metadata?.[EDITION_REVIEW]?.status === 'pending')
  );
};

// The team kept this listing closed, or turned down its edition or certificate number
const isKeptClosed = metadata =>
  metadata?.capeswapReview?.state === 'kept-closed' ||
  metadata?.[EDITION_REVIEW]?.status === 'rejected' ||
  metadata?.certReview?.status === 'rejected';

// A listing that counts although it is closed: kept closed by the team, or of a banned seller
const isTiedToBan = (listing, lookup) => {
  const attributes = listing?.attributes || {};
  if (attributes.publicData?.listingType === COLLECTION_LISTING_TYPE) {
    return false;
  }
  const author = lookup.get(`user/${idOf(listing?.relationships?.author?.data?.id)}`);
  return isKeptClosed(attributes.metadata) || author?.attributes?.banned === true;
};

// The listings the team approved this one beside
const passedOf = metadata => {
  const review = metadata?.[EDITION_REVIEW];
  return [
    ...(Array.isArray(review?.passed) ? review.passed : []),
    ...(review?.status === 'approved' && review.otherListingId ? [review.otherListingId] : []),
  ];
};

const createdAtOf = listing => {
  const at = listing?.attributes?.createdAt;
  const time = at instanceof Date ? at.getTime() : Date.parse(at);
  return Number.isFinite(time) ? time : 0;
};

/**
 * Edition Number Guard (6) on one listing.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {string} params.listingId
 * @param {Object} params.listing the listing as listings/show returns it (data)
 * @param {boolean?} params.locked with the protection suite's edition lock
 * @returns {Promise<'held'|'held-other'|'unique'|'not-unique'|null>} what was done
 */
const editionGuard = async ({
  client,
  listingId,
  listing,
  env = process.env,
  now = Date.now(),
  locked = isProtectionOn('editionLock', env),
}) => {
  if (!isFirstOn('editionGuard', env) && !locked) {
    return null;
  }
  const attributes = listing?.attributes || {};
  const { title = '', state, publicData = {}, metadata = {} } = attributes;
  const edition = editionOf(publicData);
  if (!edition || !LIVE_STATES.includes(state)) {
    return null;
  }
  if (publicData.listingType === COLLECTION_LISTING_TYPE || isHandedOn(attributes)) {
    return null;
  }
  const key = editionKeyOf(edition);
  const at = new Date(now).toISOString();

  const { data, included } = await scanListings(
    client,
    {
      states: 'published,pendingApproval,closed',
      'fields.listing': 'title,state,createdAt,publicData,metadata',
      ...(locked ? { include: 'author' } : {}),
    },
    { maxPages: MAX_PAGES }
  );
  const self = { title, publicData };
  const lookup = includedLookup(included);
  const isBanned = l => locked && isTiedToBan(l, lookup);
  const matches = data
    .filter(l => idOf(l.id) !== listingId && (isOpenOrHeld(l) || isBanned(l)))
    .filter(other =>
      isSameEdition(
        self,
        { title: other.attributes?.title, publicData: other.attributes?.publicData },
        rules(locked)
      )
    );
  const notUnique = { [EDITION_CHECK]: { key, unique: false, at } };
  const noteNotUnique = async () => {
    if (metadata[EDITION_CHECK]?.key !== key || metadata[EDITION_CHECK]?.unique !== false) {
      await updateListingMetadata(listingId, notUnique, client);
    }
    return 'not-unique';
  };
  // With the lock, a pair the team let pass is skipped and the next listing still counts
  const isPassed = m =>
    passedOf(metadata).includes(idOf(m.id)) || passedOf(m.attributes?.metadata).includes(listingId);
  const match = locked ? matches.find(m => !isPassed(m)) : matches[0];
  if (!match && matches.length > 0) {
    return noteNotUnique();
  }

  if (!match) {
    const saved = metadata[EDITION_CHECK];
    if (saved?.key === key && saved?.unique === true) {
      return null;
    }
    await updateListingMetadata(listingId, { [EDITION_CHECK]: { key, unique: true, at } }, client);
    return 'unique';
  }

  const matchId = idOf(match.id);
  const matchBanned = isBanned(match);
  const lockLeavesAlone = id =>
    isLeftAlone({ client, listingId: id, rule: 'editionLock', env, now });
  // A listing tied to a ban is closed already, and one the lock leaves alone stays open: then the
  // other one is the one that is held
  const thisStays = locked && (await lockLeavesAlone(listingId));
  const matchStays = matchBanned || (locked && (await lockLeavesAlone(matchId)));
  if (thisStays && matchStays) {
    return editionGuard({ client, listingId, listing, env, now, locked: false });
  }
  const thisIsNewer = matchStays || (!thisStays && createdAtOf(listing) >= createdAtOf(match));
  const newer = thisIsNewer
    ? { id: listingId, state, metadata }
    : { id: matchId, state: match.attributes?.state, metadata: match.attributes?.metadata || {} };
  const older = thisIsNewer ? { id: matchId } : { id: listingId };

  // The team already has (or had) this pair: waiting, approved (two different pieces) or kept
  // closed. Nothing new to send.
  const earlier = newer.metadata[EDITION_REVIEW];
  if (earlier && earlier.otherListingId === older.id) {
    return noteNotUnique();
  }

  const passed = locked ? passedOf(newer.metadata) : [];
  const closing = newer.state === 'published';
  await updateListingMetadata(
    newer.id,
    {
      ...notUnique,
      [EDITION_REVIEW]: {
        status: 'pending',
        otherListingId: older.id,
        kind: 'duplicate',
        ...(matchBanned ? { banned: true } : {}),
        ...(passed.length ? { passed } : {}),
        closedByReview: closing,
        at,
      },
    },
    client
  );
  if (closing) {
    await client.post('listings/close', { id: newer.id });
  }
  await updateListingMetadata(older.id, notUnique, client);
  log({ action: 'edition-held', listingId: newer.id, otherListingId: older.id });
  return thisIsNewer ? 'held' : 'held-other';
};

module.exports = { editionGuard, EDITION_CHECK, EDITION_REVIEW };
