/**
 * CapeSwap 20 Firsts: Photo Request (2).
 *
 *   POST /api/firsts/photo-requests          { listingId, angle, note }
 *        a signed-in buyer (not the seller) asks for one more photo of a live listing
 *        answers { ok, joined, photoRequests, myPhotoRequests }
 *   POST /api/firsts/photo-requests/answer   { listingId, requestId, imageId }
 *        the seller adds the photo they just uploaded (imageId) to the listing for a request
 *        answers { ok, photoRequests }
 *
 * What is saved where (the rules are in src/util/capeswapProofCore.js):
 *   - the listing's metadata.photoRequests: [{ id, angle, note, count, createdAt, status }],
 *     with no user IDs, because anyone can read metadata,
 *   - each buyer's own requests: their privateData.myPhotoRequests
 *     [{ listingId, requestId, angle, createdAt }], which only they can read,
 *   - the photo added on request joins the listing photos with the label
 *     "request:<angle>:<id>" (publicData.imageLabels), shown as "Added on request: Feet or base".
 *
 * The site can't send custom emails, so buyers see "Answered: Feet or base" on the listing page.
 * Both addresses answer "not found" while the feature is off.
 */
const crypto = require('crypto');
const { types } = require('sharetribe-flex-sdk');

const configFirsts = require('../../../src/config/configFirsts');
const core = require('../../../src/util/capeswapProofCore');
const { isFirstOn } = require('../../api-util/capeswapFirsts/switches');
const { getIntegrationClient } = require('../../api-util/capeswapIntegration');
const { idOf, updateListingMetadata } = require('../../api-util/capeswapFirsts/integration');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../../api-util/capeswapFirsts/routeHelpers');

const FEATURE = 'photoRequest';
const REQUEST_ID = /^[a-z0-9]{6,24}$/;

// A brake in this server's memory. The rule of 3 a day is counted from the buyer's own list.
const askLimit = createUserLimit({ perMinute: 3, perDay: 10 });
const answerLimit = createUserLimit({ perMinute: 10, perDay: 100 });

const log = entry => {
  // What happened only. Never a person, and never the note.
  console.log(`[capeswap-firsts-photo-request] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const rulesOf = () => ({
  perDay: configFirsts.photoRequestsPerBuyerPerDay,
  maxOpen: configFirsts.photoRequestsOpenPerListing,
});

const readOptions = now => ({
  now,
  openDays: configFirsts.photoRequestOpenDays,
  angles: configFirsts.photoRequestAngles,
});

// What the browser gets back: the requests as the listing page shows them
const publicList = requests =>
  requests.map(({ id, angle, note, count, createdAt, status }) => ({
    id,
    angle,
    note,
    count,
    createdAt,
    status,
  }));

const newRequestId = () => crypto.randomBytes(6).toString('hex');

const ask = async (req, res, { now = Date.now() } = {}) => {
  if (!isFirstOn(FEATURE)) {
    return sendError(res, 'not-found');
  }
  const { listingId, angle, note = '' } = req.body || {};
  if (
    !isUuid(listingId) ||
    !configFirsts.photoRequestAngles.includes(angle) ||
    typeof note !== 'string'
  ) {
    return sendError(res, 'bad-request');
  }
  const noteError = core.photoNoteError(note, configFirsts.photoRequestNoteMax);
  if (noteError) {
    return sendError(res, 'bad-request', { reason: noteError });
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  if (!askLimit(res, who.userId)) {
    return null;
  }

  try {
    const shown = await client.get('listings/show', { id: listingId });
    const listing = shown?.data;
    if (!listing) {
      return sendError(res, 'not-found');
    }
    if (idOf(listing.relationships?.author?.data?.id) === who.userId) {
      return sendError(res, 'not-allowed');
    }
    if (listing.attributes?.state !== 'published') {
      return sendError(res, 'conflict', { reason: 'not-open' });
    }

    const requests = core.photoRequestsOf(listing.attributes?.metadata, readOptions(now));
    const mine = core.myPhotoRequestsOf(who.user.attributes?.profile?.privateData);
    const result = core.addPhotoRequest({
      requests,
      mine,
      listingId,
      angle,
      note: note.trim(),
      newId: newRequestId(),
      rules: rulesOf(),
      now,
    });
    if (!result.ok) {
      const status = result.error === 'daily-limit' ? 'limit-day' : 'conflict';
      return sendError(res, status, { reason: result.error });
    }

    await updateListingMetadata(listingId, { photoRequests: publicList(result.requests) }, client);
    try {
      await who.sdk.currentUser.updateProfile({
        privateData: { myPhotoRequests: result.mine },
      });
    } catch (e) {
      // The request is on the listing; only the buyer's own list missed it
      log({ event: 'own-list-failed' });
    }
    log({ event: result.joined ? 'joined' : 'asked', angle });
    return sendOk(res, {
      joined: result.joined,
      photoRequests: publicList(result.requests),
      myPhotoRequests: result.mine,
    });
  } catch (e) {
    log({ event: 'ask-failed', status: e?.status || null });
    return sendError(res, 'failed');
  }
};

const answer = async (req, res, { now = Date.now() } = {}) => {
  if (!isFirstOn(FEATURE)) {
    return sendError(res, 'not-found');
  }
  const { listingId, requestId, imageId } = req.body || {};
  if (!isUuid(listingId) || !isUuid(imageId) || !REQUEST_ID.test(`${requestId || ''}`)) {
    return sendError(res, 'bad-request');
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  if (!answerLimit(res, who.userId)) {
    return null;
  }

  // The seller's own listing: Sharetribe answers only to its seller
  let listing = null;
  try {
    const response = await who.sdk.ownListings.show({
      id: new types.UUID(listingId),
      include: ['images'],
    });
    listing = response?.data?.data || null;
  } catch (e) {
    return sendError(res, e?.status === 403 || e?.status === 404 ? 'not-found' : 'failed');
  }
  if (!listing) {
    return sendError(res, 'not-found');
  }

  const requests = core.photoRequestsOf(listing.attributes?.metadata, readOptions(now));
  const request = requests.find(r => r.id === requestId);
  if (!request) {
    return sendError(res, 'not-found');
  }
  if (request.status !== 'open') {
    return sendError(res, 'conflict', { reason: request.status });
  }

  try {
    const imageIds = (listing.relationships?.images?.data || []).map(ref => idOf(ref.id));
    const labels = listing.attributes?.publicData?.imageLabels || {};
    await who.sdk.ownListings.update({
      id: new types.UUID(listingId),
      images: [...imageIds.filter(id => id !== imageId), imageId].map(id => new types.UUID(id)),
      publicData: {
        imageLabels: { ...labels, [imageId]: core.photoRequestLabel(request.angle, request.id) },
      },
    });
  } catch (e) {
    log({ event: 'add-photo-failed', status: e?.status || null });
    return sendError(res, e?.status === 400 ? 'bad-request' : 'failed');
  }

  const answered = requests.map(r => (r.id === requestId ? { ...r, status: 'answered' } : r));
  try {
    await updateListingMetadata(listingId, { photoRequests: publicList(answered) }, client);
  } catch (e) {
    // The photo is on the listing with its label; the request still reads as open
    log({ event: 'answer-save-failed' });
    return sendError(res, 'failed');
  }
  log({ event: 'answered', angle: request.angle });
  return sendOk(res, { photoRequests: publicList(answered) });
};

module.exports = { ask, answer };
