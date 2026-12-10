/**
 * CapeSwap Shelf shot reviews (22 features, 22): after an order is done and the buyer has left
 * their review, the buyer can add up to 2 photos of the item on their shelf. The photos wait
 * on /admin until the owner approves them; then they show on the seller's shop and in the
 * "Fresh on shelves" row on the home page.
 *
 * The server side (who may send photos, approving, where things are kept) is in
 * server/api-util/capeswapShelfShots/index.js.
 */
import configFeatures22 from '../config/configFeatures22';
import { safetyFetch } from './capeswapFeatures22';
import { HOLDER_KEY, HOLDER_SHELF_SHOT, isOwnPhotoUrl } from './capeswapPhotoHolder';
import * as log from './log';

export const SHOTS_KEY = 'capeswapShelfShots';
export const SHOTS_PER_REVIEW = configFeatures22.shelfShotsPerReview;
export const SHOT_FILE_TYPES = ['image/jpeg', 'image/png'];
// Sharetribe takes photos up to 20 MB
export const SHOT_MAX_BYTES = 20 * 1024 * 1024;

export const SHOTS_NONE = 'none';
export const SHOTS_OPEN = 'open';
export const SHOTS_WAITING = 'waiting';
export const SHOTS_APPROVED = 'approved';
export const SHOTS_REJECTED = 'rejected';

const HOLDER_TITLE = 'CapeSwap shelf shots';
const CUSTOMER_REVIEWS = ['transition/review-1-by-customer', 'transition/review-2-by-customer'];

/**
 * Where an order's shelf photos stand, for the buyer's order page:
 *   'none'      nothing to show yet (the buyer hasn't left their review)
 *   'open'      the buyer can add photos
 *   'waiting'   photos were sent and wait for approval
 *   'approved'  the photos are on the seller's shop
 *   'rejected'  the photos were not approved; the buyer can send other ones
 *
 * @param {Object} params
 * @param {Array<Object>} params.transitions the order's steps so far
 * @param {Object?} params.metadata the order's metadata
 */
export const shotsStateOf = ({ transitions = [], metadata }) => {
  const status = metadata?.[SHOTS_KEY]?.status;
  if (status === SHOTS_WAITING || status === SHOTS_APPROVED) {
    return status;
  }
  const hasReviewed = (transitions || []).some(t => CUSTOMER_REVIEWS.includes(t?.transition));
  if (!hasReviewed) {
    return SHOTS_NONE;
  }
  return status === SHOTS_REJECTED ? SHOTS_REJECTED : SHOTS_OPEN;
};

/**
 * Approved photos as they are shown: only Sharetribe photos, with the buyer's public name and
 * the item's title.
 *
 * @returns {Array<{ url, by, title, listing, seller }>}
 */
export const cleanShots = value =>
  (Array.isArray(value) ? value : [])
    .filter(shot => shot && isOwnPhotoUrl(shot.url))
    .map(shot => ({
      url: shot.url,
      by: typeof shot.by === 'string' ? shot.by : '',
      title: typeof shot.title === 'string' ? shot.title : '',
      listing: typeof shot.listing === 'string' ? shot.listing : null,
      seller: typeof shot.seller === 'string' ? shot.seller : null,
    }));

/**
 * The approved photos on a seller's shop, newest first. Only CapeSwap's server can write them.
 */
export const shotsOfSeller = user => cleanShots(user?.attributes?.profile?.metadata?.[SHOTS_KEY]);

/**
 * Why a picked file can't be sent, or null: 'type' (not a JPG or PNG) or 'size' (over 20 MB).
 */
export const shotFileProblem = file =>
  !file || !SHOT_FILE_TYPES.includes(file.type)
    ? 'type'
    : file.size > SHOT_MAX_BYTES
    ? 'size'
    : null;

/**
 * Sends an order's shelf photos: Sharetribe keeps them in the buyer's photo holder (a draft
 * that is never published), and the server is told about them so they can be approved.
 *
 * @param {string} transactionId
 * @param {Array<File>} files 1 or 2 photos
 * @returns {Function} a thunk that resolves { ok, count } or { ok: false, error }
 */
export const sendShelfShots = (transactionId, files) => async (dispatch, getState, sdk) => {
  let holder = null;
  try {
    const imageIds = [];
    for (const file of files.slice(0, SHOTS_PER_REVIEW)) {
      // One after another: the order of the photos stays as the buyer picked them
      // eslint-disable-next-line no-await-in-loop
      const uploaded = await sdk.images.upload({ image: file }, { expand: true });
      imageIds.push(uploaded.data.data.id);
    }
    const created = await sdk.ownListings.createDraft(
      {
        title: HOLDER_TITLE,
        images: imageIds,
        publicData: { [HOLDER_KEY]: HOLDER_SHELF_SHOT, transactionId },
      },
      { expand: true }
    );
    holder = created.data.data;
    const answer = await safetyFetch('/api/capeswap/shelf-shots/submit', {
      transactionId,
      holderId: holder.id.uuid,
    });
    if (answer.ok) {
      return { ok: true, count: answer.count };
    }
    // Not taken: the photos are thrown away again
    await sdk.ownListings.discardDraft({ id: holder.id }).catch(() => null);
    return { ok: false, error: answer.reason || answer.error || 'failed' };
  } catch (e) {
    log.error(e, 'capeswap-shelf-shots-failed', {});
    if (holder) {
      await sdk.ownListings.discardDraft({ id: holder.id }).catch(() => null);
    }
    return { ok: false, error: e?.status === 413 ? 'too-large' : 'failed' };
  }
};

/**
 * The home page row: the newest approved photos (none while there are fewer than 4).
 *
 * @returns {Promise<Array<Object>>}
 */
export const loadFreshShots = () =>
  safetyFetch('/api/capeswap/shelf-shots/fresh').then(answer =>
    answer.ok ? cleanShots(answer.shots) : []
  );
