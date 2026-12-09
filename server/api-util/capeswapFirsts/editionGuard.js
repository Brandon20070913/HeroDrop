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
 * Listings are read page by page (the edition fields aren't searchable), at most
 * MAX_PAGES x 100 listings.
 */
const configFirsts = require('../../../src/config/configFirsts');
const { editionOf, editionKeyOf, isSameEdition } = require('../../../src/util/capeswapProofCore');
const { scanListings } = require('../capeswapReview/listingScan');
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

const rules = () => ({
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
 * @returns {Promise<'held'|'held-other'|'unique'|'not-unique'|null>} what was done
 */
const editionGuard = async ({
  client,
  listingId,
  listing,
  env = process.env,
  now = Date.now(),
}) => {
  if (!isFirstOn('editionGuard', env)) {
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

  const { data } = await scanListings(
    client,
    {
      states: 'published,pendingApproval,closed',
      'fields.listing': 'title,state,createdAt,publicData,metadata',
    },
    { maxPages: MAX_PAGES }
  );
  const self = { title, publicData };
  const others = data.filter(l => idOf(l.id) !== listingId && isOpenOrHeld(l));
  const match = others.find(other =>
    isSameEdition(
      self,
      { title: other.attributes?.title, publicData: other.attributes?.publicData },
      rules()
    )
  );

  if (!match) {
    const saved = metadata[EDITION_CHECK];
    if (saved?.key === key && saved?.unique === true) {
      return null;
    }
    await updateListingMetadata(listingId, { [EDITION_CHECK]: { key, unique: true, at } }, client);
    return 'unique';
  }

  const matchId = idOf(match.id);
  const thisIsNewer = createdAtOf(listing) >= createdAtOf(match);
  const newer = thisIsNewer
    ? { id: listingId, state, metadata }
    : { id: matchId, state: match.attributes?.state, metadata: match.attributes?.metadata || {} };
  const older = thisIsNewer ? { id: matchId } : { id: listingId };

  const notUnique = { [EDITION_CHECK]: { key, unique: false, at } };
  // The team already has (or had) this pair: waiting, approved (two different pieces) or kept
  // closed. Nothing new to send.
  const earlier = newer.metadata[EDITION_REVIEW];
  if (earlier && earlier.otherListingId === older.id) {
    if (metadata[EDITION_CHECK]?.key !== key || metadata[EDITION_CHECK]?.unique !== false) {
      await updateListingMetadata(listingId, notUnique, client);
    }
    return 'not-unique';
  }

  const closing = newer.state === 'published';
  await updateListingMetadata(
    newer.id,
    {
      ...notUnique,
      [EDITION_REVIEW]: {
        status: 'pending',
        otherListingId: older.id,
        kind: 'duplicate',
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
