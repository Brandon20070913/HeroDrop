/**
 * CapeSwap review: what is saved on a listing when something about it needs the owner's look,
 * and what his two buttons on /admin/review change. Plain functions, no network.
 *
 * Saved in the listing's metadata (only the marketplace, through the Integration API, can
 * write it; the seller can't change or clear it):
 *
 *   capeswapReview: {
 *     state: 'open' | 'approved' | 'kept-closed',
 *     flags: [{ kind, reason, at, words?, otherListingId?, imageIds?, imageId? }],
 *     closedByReview: true when a check closed the listing (it stays closed until Approve),
 *     decidedAt, decisionReason, decidedKinds
 *   }
 *
 * Kinds: 'knockoff' (9. Knockoff word check), 'photo-proof' (7. Photo proof, when the AI isn't
 * sure), 'photo-reuse' (8. Reused photo catcher), 'snap-knockoff' (Snap and list's warning),
 * 'low-price' (22 features, 4: a price far below the retail price), 'account-check' (protection
 * suite 4.1: something of the seller's matches a banned account. Listing metadata can be read by
 * anyone, so the flag never says that; what matched is on the admin page only).
 * The reason is a short plain sentence about the listing. Never a person's details.
 */
const { isFirstOn } = require('../capeswapFirsts/switches');
const { isLaunchBasicOn } = require('../capeswapLaunchBasics/switches');
const { isReliabilityOn } = require('../capeswapSellerReliability/switches');
const { isProtectionOn } = require('../capeswapProtection/settings');
const { closedByPause } = require('../../../src/util/capeswapLateShippingCore');

const REVIEW_KEY = 'capeswapReview';
const FLAG_KINDS = [
  'knockoff',
  'photo-proof',
  'photo-reuse',
  'snap-knockoff',
  'low-price',
  'account-check',
];
const MAX_FLAGS = 10;
const MAX_REASON = 300;

const STATE_OPEN = 'open';
const STATE_APPROVED = 'approved';
const STATE_KEPT_CLOSED = 'kept-closed';

const cleanText = (value, max) =>
  typeof value === 'string'
    ? value
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

/**
 * The review data saved on a listing, always in the same shape.
 *
 * @param {Object} metadata the listing's metadata
 */
const reviewOf = metadata => {
  const raw = metadata && typeof metadata === 'object' ? metadata[REVIEW_KEY] : null;
  if (!raw || typeof raw !== 'object') {
    return { state: null, flags: [], closedByReview: false };
  }
  return {
    ...raw,
    state: [STATE_OPEN, STATE_APPROVED, STATE_KEPT_CLOSED].includes(raw.state) ? raw.state : null,
    flags: Array.isArray(raw.flags) ? raw.flags.filter(f => f && FLAG_KINDS.includes(f.kind)) : [],
    closedByReview: raw.closedByReview === true,
  };
};

const cleanFlag = (flag, at) => {
  const clean = {
    kind: flag.kind,
    reason: cleanText(flag.reason, MAX_REASON),
    at: flag.at || at,
  };
  if (Array.isArray(flag.words) && flag.words.length > 0) {
    clean.words = flag.words
      .map(w => cleanText(w, 40))
      .filter(Boolean)
      .slice(0, 10);
  }
  if (typeof flag.otherListingId === 'string') {
    clean.otherListingId = flag.otherListingId;
  }
  if (Array.isArray(flag.imageIds) && flag.imageIds.length > 0) {
    clean.imageIds = flag.imageIds.filter(id => typeof id === 'string').slice(0, 10);
  }
  if (typeof flag.imageId === 'string') {
    clean.imageId = flag.imageId;
  }
  if (typeof flag.proofDate === 'string') {
    clean.proofDate = flag.proofDate;
  }
  // Too-good-to-be-true check: the price and the retail price it was flagged at, in cents
  if (Number.isInteger(flag.price) && Number.isInteger(flag.retail)) {
    clean.price = flag.price;
    clean.retail = flag.retail;
  }
  return clean;
};

const sameFlag = (a, b) =>
  a.kind === b.kind && (a.otherListingId || null) === (b.otherListingId || null);

/**
 * The review after a new flag. A flag of the same kind (and, for reused photos, the same other
 * listing) replaces the old one, so a listing edited twice doesn't collect copies.
 *
 * @param {Object} review from reviewOf
 * @param {Object} flag { kind, reason, ... }
 * @param {Object} options
 * @param {boolean} options.closed true when the check closes the listing
 * @param {string} options.at ISO time
 */
const withFlag = (review, flag, { closed = false, at = new Date().toISOString() } = {}) => {
  if (!FLAG_KINDS.includes(flag?.kind)) {
    throw new Error(`Unknown review kind: ${flag && flag.kind}`);
  }
  const fresh = cleanFlag(flag, at);
  // Flags from an earlier, finished review are history: a new review starts with the new flag
  const earlier = review.state === STATE_OPEN ? review.flags : [];
  const flags = [...earlier.filter(f => !sameFlag(f, fresh)), fresh].slice(-MAX_FLAGS);
  return {
    state: STATE_OPEN,
    flags,
    closedByReview: (review.state === STATE_OPEN && review.closedByReview) || closed,
    openedAt: review.state === STATE_OPEN && review.openedAt ? review.openedAt : at,
    // Earlier false alarms stay known, so the same words don't flag this listing again
    ...(Array.isArray(review.approvedFlags) && review.approvedFlags.length > 0
      ? { approvedFlags: review.approvedFlags }
      : {}),
  };
};

/**
 * Approve: the flags are cleared and, if a check closed the listing, it opens again.
 *
 * "remember: false" is for a flag that went away by itself (the seller corrected a price that
 * was far below retail): nobody approved anything, so nothing is added to the approved list.
 */
const approvedReview = (review, { at = new Date().toISOString(), remember = true } = {}) => ({
  state: STATE_APPROVED,
  flags: [],
  closedByReview: false,
  decidedAt: at,
  decidedKinds: [...new Set(review.flags.map(f => f.kind))],
  // Kept, so the list of false alarms (approved knockoff words) can be read back later, and
  // an approved pair of listings with the same photos is not flagged again
  approvedFlags: [
    ...(Array.isArray(review.approvedFlags) ? review.approvedFlags : []),
    ...(remember ? review.flags : [])
      .filter(f => f.kind === 'knockoff' || f.kind === 'snap-knockoff')
      .map(f => ({ kind: f.kind, words: f.words || [], at: f.at })),
    ...(remember ? review.flags : [])
      .filter(f => f.kind === 'photo-reuse' && f.otherListingId)
      .map(f => ({ kind: f.kind, otherListingId: f.otherListingId, at: f.at })),
    // An approved low price is not flagged again while the two prices stay the same
    ...(remember ? review.flags : [])
      .filter(f => f.kind === 'low-price' && Number.isInteger(f.price))
      .map(f => ({ kind: f.kind, price: f.price, retail: f.retail, at: f.at })),
    // An approved match isn't flagged again on this listing
    ...(remember ? review.flags : [])
      .filter(f => f.kind === 'account-check')
      .map(f => ({ kind: f.kind, at: f.at })),
  ].slice(-20),
});

/**
 * Keep closed: the listing stays closed, and the reason is written down.
 */
const keptClosedReview = (review, { reason, at = new Date().toISOString() } = {}) => ({
  state: STATE_KEPT_CLOSED,
  flags: review.flags,
  closedByReview: true,
  decidedAt: at,
  decisionReason: cleanText(reason, MAX_REASON),
  decidedKinds: [...new Set(review.flags.map(f => f.kind))],
});

const isOpenReview = metadata => reviewOf(metadata).state === STATE_OPEN;

/**
 * Must this listing stay closed? (A check closed it and the owner hasn't approved it.)
 */
const mustStayClosed = metadata => {
  const review = reviewOf(metadata);
  // CapeSwap Edition Number Guard (6): a listing it closed stays closed while the team looks at
  // it, and after they decided to keep it closed (while the feature is on)
  const edition = metadata?.editionReview;
  const closedForEdition =
    !!edition &&
    (isFirstOn('editionGuard') ||
      isProtectionOn('editionLock') ||
      (edition.kind === 'history' && isFirstOn('capeswapHistory'))) &&
    edition.closedByReview === true &&
    (edition.status === 'pending' || edition.status === 'rejected');
  // CapeSwap launch basics, Build 2: the same for a listing closed because another listing has
  // the same certificate (capeswapLaunchBasics/certGuard.js), while Build 2 is on
  const cert = metadata?.certReview;
  const closedForCert =
    !!cert &&
    isLaunchBasicOn('certCheck') &&
    cert.closedByReview === true &&
    (cert.status === 'pending' || cert.status === 'rejected');
  // CapeSwap seller reliability, Build 1: a listing closed because its seller is paused for
  // late shipping, while Build 1 is on (capeswapSellerReliability/lateShipping.js)
  const closedForPause = closedByPause(metadata) && isReliabilityOn('lateShipping');
  return (
    closedForEdition ||
    closedForCert ||
    closedForPause ||
    (review.closedByReview && (review.state === STATE_OPEN || review.state === STATE_KEPT_CLOSED))
  );
};

module.exports = {
  REVIEW_KEY,
  FLAG_KINDS,
  STATE_OPEN,
  STATE_APPROVED,
  STATE_KEPT_CLOSED,
  reviewOf,
  withFlag,
  approvedReview,
  keptClosedReview,
  isOpenReview,
  mustStayClosed,
};
