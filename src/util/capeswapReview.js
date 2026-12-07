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
