/**
 * CapeSwap safety rules for a listing. They run inside the listing checks
 * (capeswapReview/listingChecks.js): right after the seller saves, and from the event watcher,
 * which reads Sharetribe's listing events every minute. So a listing saved anywhere is checked.
 *
 * New seller limits (3): a new seller's listing priced over $500, or their 11th open listing,
 * is closed and the reason is noted in its metadata:
 *
 *   capeswapSellerLimit: { reason: 'price'|'count', at, closed: true when this closed it }
 *
 * Once the listing fits again (the price was lowered, the seller reached 3 sales or became a
 * founding seller, or they have room again), the note is removed and a listing this closed
 * opens again.
 *
 * Too-good-to-be-true check (4): a listing priced under 40% of its retail price waits for
 * review with the reason "Price far below retail." (a review flag of kind 'low-price': it is
 * closed until the owner taps Approve on /admin). If the seller corrects the price first, the
 * flag clears by itself. A price the owner approved once is not flagged again.
 *
 * Listing review gate (shared piece): with "listing approval" switched on in Sharetribe
 * Console, a new listing starts as "pending approval". When nothing above (and no other
 * check) holds it back, this approves it, normally within a minute. Held-back listings stay
 * pending and show on /admin.
 *
 * Changes are written with the Integration API, which the watcher skips, so a change made here
 * never sets off another check.
 */
const configFeatures22 = require('../../../src/config/configFeatures22');
const core = require('../../../src/util/capeswapSafetyCore');
const flags = require('../capeswapReview/flags');
const reviewStore = require('../capeswapReview/reviewStore');
const { isFeature22On } = require('../capeswapFeatures22/switches');
const { countOpenListings } = require('./sellerLimits');
const { needsOfShown } = require('../capeswapProtection/listingGuard');
const { anyListingRuleOn, listingRules } = require('../capeswapProtection/settings');

const LOW_PRICE_KIND = 'low-price';
const LOW_PRICE_REASON = 'Price far below retail.';
const LIVE_STATES = ['published', 'pendingApproval'];

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const log = entry => {
  // Listing IDs and what was decided only. Never a person's details.
  console.log(`[capeswap-safety] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const centsOf = price => (Number.isInteger(price?.amount) ? price.amount : null);

const retailCentsOf = publicData =>
  Number.isInteger(publicData?.retailPrice) && publicData.retailPrice > 0
    ? publicData.retailPrice
    : null;

/**
 * New seller limits (3) for one listing.
 *
 * @returns {Promise<string|null>} 'price' | 'count' when the listing is held back, else null
 */
const applySellerLimits = async ({ client, listingId, listing, now }) => {
  const { state, price, metadata = {} } = listing.attributes || {};
  const note = metadata[core.SELLER_LIMIT_KEY];
  const closedByLimit = state === 'closed' && note?.closed === true;
  if (!LIVE_STATES.includes(state) && !closedByLimit) {
    return null;
  }
  const authorId = idOf(listing.relationships?.author?.data?.id);
  if (!authorId) {
    return null;
  }
  const author = (await client.get('users/show', { id: authorId }))?.data;
  const sellerMetadata = author?.attributes?.profile?.metadata || {};

  let problem = null;
  if (core.isNewSeller(sellerMetadata, configFeatures22)) {
    const open = await countOpenListings(client, authorId);
    problem = core.limitProblem(
      // A listing this closed would be one more open listing if it opened again
      { priceCents: centsOf(price), openListings: closedByLimit ? open + 1 : open },
      configFeatures22
    );
  }

  if (problem) {
    if (closedByLimit && note.reason === problem) {
      return problem;
    }
    const willClose = state === 'published';
    await client.post('listings/update', {
      id: listingId,
      metadata: {
        [core.SELLER_LIMIT_KEY]: {
          reason: problem,
          at: new Date(now).toISOString(),
          closed: willClose || closedByLimit,
        },
      },
    });
    if (willClose) {
      await client.post('listings/close', { id: listingId });
    }
    log({ action: 'seller-limit', reason: problem, listingId, closed: willClose });
    return problem;
  }

  if (note) {
    await client.post('listings/update', {
      id: listingId,
      metadata: { [core.SELLER_LIMIT_KEY]: null },
    });
    // Open again what this closed, unless a review keeps it closed
    if (closedByLimit && !flags.mustStayClosed(metadata)) {
      await client.post('listings/open', { id: listingId });
      log({ action: 'seller-limit-cleared', listingId, reopened: true });
    }
  }
  return null;
};

/**
 * Too-good-to-be-true check (4) for one listing.
 *
 * @returns {Promise<'flagged'|'cleared'|null>}
 */
const applyPriceCheck = async ({ client, listingId, listing }) => {
  const { state, price, publicData = {}, metadata = {} } = listing.attributes || {};
  const review = flags.reviewOf(metadata);
  const priceCents = centsOf(price);
  const retailCents = retailCentsOf(publicData);
  const isLow = core.isFarBelowRetail(priceCents, retailCents, configFeatures22.lowPricePercent);
  const waiting =
    review.state === flags.STATE_OPEN && review.flags.some(f => f.kind === LOW_PRICE_KIND);

  if (waiting && !isLow) {
    // The seller corrected the price (or the retail price). Nothing else is waiting: clear it.
    if (review.flags.every(f => f.kind === LOW_PRICE_KIND)) {
      // Nobody approved the low price: the same low price would be flagged again
      await reviewStore.approve({ client, listingId, remember: false });
      log({ action: 'low-price-cleared', listingId });
      return 'cleared';
    }
    return null;
  }
  if (!isLow || waiting || !LIVE_STATES.includes(state)) {
    return waiting ? 'flagged' : null;
  }
  const approvedBefore = (review.approvedFlags || []).some(
    f => f.kind === LOW_PRICE_KIND && f.price === priceCents && f.retail === retailCents
  );
  if (approvedBefore || review.state === flags.STATE_KEPT_CLOSED) {
    return null;
  }
  await reviewStore.flagListing({
    client,
    listingId,
    flag: {
      kind: LOW_PRICE_KIND,
      reason: LOW_PRICE_REASON,
      price: priceCents,
      retail: retailCents,
    },
    close: true,
  });
  return 'flagged';
};

/**
 * Listing review gate: approve a pending listing that nothing holds back.
 *
 * @returns {Promise<boolean>} true when it was approved
 */
const applyReviewGate = async ({ client, listingId }) => {
  const fresh = (await client.get('listings/show', { id: listingId }))?.data;
  const { state, metadata = {} } = fresh?.attributes || {};
  if (state !== 'pendingApproval') {
    return false;
  }
  const review = flags.reviewOf(metadata);
  const held =
    flags.mustStayClosed(metadata) ||
    review.state === flags.STATE_KEPT_CLOSED ||
    !!metadata[core.SELLER_LIMIT_KEY] ||
    !!metadata.inHandBlock;
  if (held) {
    return false;
  }
  // The protection suite: a new listing that still misses something it needs stays pending
  if (anyListingRuleOn()) {
    const shown = await client.get('listings/show', {
      id: listingId,
      include: 'author,images',
      'limit.images': 100,
    });
    if (needsOfShown(shown, listingRules()).length > 0) {
      return false;
    }
  }
  await client.post('listings/approve', { id: listingId });
  log({ action: 'approved-by-gate', listingId });
  return true;
};

/**
 * Runs the safety rules that are switched on, for one listing.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {string} params.listingId
 * @param {Object} params.listing the listing as read just now (listings/show)
 * @param {boolean?} params.reclosed true when the listing was closed again a moment ago
 * @returns {Promise<{ sellerLimit?, lowPrice?, approved? }>}
 */
const runSafetyListingRules = async ({
  client,
  listingId,
  listing,
  reclosed = false,
  now = Date.now(),
}) => {
  const result = {};
  if (isFeature22On('sellerLimits')) {
    const problem = await applySellerLimits({ client, listingId, listing, now });
    if (problem) {
      result.sellerLimit = problem;
    }
  }
  if (isFeature22On('priceCheck') && !result.sellerLimit && !reclosed) {
    const outcome = await applyPriceCheck({ client, listingId, listing });
    if (outcome === 'flagged') {
      result.lowPrice = true;
    }
  }
  if (isFeature22On('reviewGate') && listing.attributes?.state === 'pendingApproval') {
    result.approved = await applyReviewGate({ client, listingId });
  }
  return result;
};

const anySafetyRuleOn = (env = process.env) =>
  ['sellerLimits', 'priceCheck', 'reviewGate'].some(id => isFeature22On(id, env));

module.exports = {
  LOW_PRICE_KIND,
  LOW_PRICE_REASON,
  anySafetyRuleOn,
  runSafetyListingRules,
};
