/**
 * CapeSwap 20 Firsts: small helpers around the shared Integration API client
 * (server/api-util/capeswapIntegration.js, the one the Trusted Seller numbers use).
 *
 * Only this server writes metadata. Note that anyone can read a listing's metadata, so nothing
 * private (user IDs, prices paid, private photo names) ever goes into it.
 *
 * Every helper answers null when the Integration API keys are not set, so a feature that needs
 * them simply does nothing.
 */
const { getIntegrationClient } = require('../capeswapIntegration');
const { scanListings } = require('../capeswapReview/listingScan');

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

/**
 * Writes some metadata keys on a listing. Other metadata keys stay as they are (Sharetribe
 * replaces only the top-level keys that are sent; null removes a key).
 *
 * @param {string} listingId
 * @param {Object} patch e.g. { matureFlag: 'pending' }
 * @param {Object?} client tests: a fake client
 * @returns {Promise<Object|null>} the updated listing, or null without keys
 */
const updateListingMetadata = async (listingId, patch, client = getIntegrationClient()) => {
  if (!client) {
    return null;
  }
  const res = await client.post('listings/update', { id: listingId, metadata: patch });
  return res?.data || null;
};

/**
 * Writes some metadata keys on a user's profile (only this server can).
 *
 * @param {string} userId
 * @param {Object} patch e.g. { packingScore: { avg: 4.8, count: 5 } }
 */
const updateUserMetadata = async (userId, patch, client = getIntegrationClient()) => {
  if (!client) {
    return null;
  }
  const res = await client.post('users/update_profile', { id: userId, metadata: patch });
  return res?.data || null;
};

/**
 * Closes a published listing. A listing that is not published is left alone.
 *
 * @returns {Promise<boolean>} true when it was closed now
 */
const closeListing = async (listingId, client = getIntegrationClient()) => {
  if (!client) {
    return false;
  }
  const shown = await client.get('listings/show', { id: listingId });
  if (shown?.data?.attributes?.state !== 'published') {
    return false;
  }
  await client.post('listings/close', { id: listingId });
  return true;
};

/**
 * Opens a closed listing again. A listing that is not closed is left alone.
 *
 * @returns {Promise<boolean>} true when it was opened now
 */
const openListing = async (listingId, client = getIntegrationClient()) => {
  if (!client) {
    return false;
  }
  const shown = await client.get('listings/show', { id: listingId });
  if (shown?.data?.attributes?.state !== 'closed') {
    return false;
  }
  await client.post('listings/open', { id: listingId });
  return true;
};

/**
 * Reads listings with the Integration API, page by page.
 *
 * @param {Object} filters Integration API listings/query parameters, e.g.
 *   { states: 'published,closed', pub_editionSize: 1000, include: 'images' }
 * @param {Object?} options { maxPages }
 * @returns {Promise<{ data: Array, included: Array }|null>}
 */
const queryListings = async (filters = {}, options = {}, client = getIntegrationClient()) => {
  if (!client) {
    return null;
  }
  return scanListings(client, filters, options);
};

/**
 * One listing, with its images and author when asked for.
 */
const showListing = async (listingId, query = {}, client = getIntegrationClient()) => {
  if (!client) {
    return null;
  }
  const res = await client.get('listings/show', { id: listingId, ...query });
  return res || null;
};

module.exports = {
  idOf,
  updateListingMetadata,
  updateUserMetadata,
  closeListing,
  openListing,
  queryListings,
  showListing,
};
