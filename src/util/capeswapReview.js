/**
 * CapeSwap review (server/api-util/capeswapReview/flags.js): what the browser needs to know
 * about a listing a check flagged. The server writes listing metadata.capeswapReview; sellers
 * can read it but never change it.
 */
const reviewOf = metadata => {
  const raw = metadata?.capeswapReview;
  return raw && typeof raw === 'object' ? raw : {};
};

/**
 * Is the CapeSwap team checking this listing right now?
 */
export const isUnderReview = metadata => reviewOf(metadata).state === 'open';

/**
 * Was the listing closed by a check, and not approved yet? It then can't be opened again by
 * the seller (the server closes it again if they try).
 */
export const isClosedForReview = metadata => {
  const review = reviewOf(metadata);
  return review.closedByReview === true && ['open', 'kept-closed'].includes(review.state);
};

/**
 * Did the CapeSwap team look at this listing and decide to keep it closed?
 */
export const isKeptClosed = metadata =>
  reviewOf(metadata).state === 'kept-closed' ||
  [metadata?.editionReview, metadata?.certReview].some(review => review?.status === 'rejected');

/**
 * CapeSwap Edition Number Guard (6): is this listing held because another listing has the
 * same edition number? (server/api-util/capeswapFirsts/editionGuard.js writes
 * metadata.editionReview.)
 *
 * @param {Object} metadata the listing's metadata
 * @returns {{ status: 'pending'|'rejected', reason: string }|null} null when it isn't held
 */
export const editionHoldOf = metadata => {
  const review = metadata?.editionReview;
  if (!review || typeof review !== 'object') {
    return null;
  }
  // CapeSwap History (17): a changed edition number waiting for the team leaves the listing open
  if (review.status === 'pending' && review.kind === 'history') {
    return null;
  }
  if (review.status === 'pending') {
    return { status: 'pending', reason: '' };
  }
  if (review.status === 'rejected') {
    return { status: 'rejected', reason: typeof review.reason === 'string' ? review.reason : '' };
  }
  return null;
};

/**
 * CapeSwap launch basics, Build 2: is this listing held because another listing has the same
 * grading company and certificate number? (server/api-util/capeswapLaunchBasics/certGuard.js
 * writes metadata.certReview.)
 *
 * @param {Object} metadata the listing's metadata
 * @returns {{ status: 'pending'|'rejected', reason: string }|null} null when it isn't held
 */
export const certHoldOf = metadata => {
  const review = metadata?.certReview;
  if (!review || typeof review !== 'object') {
    return null;
  }
  if (review.status === 'pending') {
    return { status: 'pending', reason: '' };
  }
  if (review.status === 'rejected') {
    return { status: 'rejected', reason: typeof review.reason === 'string' ? review.reason : '' };
  }
  return null;
};
