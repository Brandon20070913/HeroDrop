/**
 * CapeSwap protection suite, Phase 1 on the server: a live listing that still misses something
 * it needs (the handwritten code photo, a statue's edition number, the flat-lay photo of an
 * opened set, the grading label) is closed, and the reason is noted in its metadata:
 *
 *   capeswapProtectionHold: { needs: ['proof', 'flat-lay'], at, closed: true when this closed it }
 *
 * Once nothing is missing, the note is removed and a listing this closed opens again by itself
 * (unless a review on /admin keeps it closed). A code photo that waits for the CapeSwap team
 * counts as missing until the team approves it on /admin.
 *
 * The sell form asks for the same things before publishing (src/util/capeswapProtectionCore.js
 * has the rules both use). This is the part a seller can't go around: publishing happens between
 * the browser and Sharetribe, so the server checks right after, on every change to a listing.
 *
 * A listing that was already for sale when a check was switched on is left alone by that check
 * until its seller changes the price or the photos (existingListings.js).
 *
 * It runs last in the listing checks (capeswapReview/listingChecks.js) and after an admin's
 * decision. Changes are written with the Integration API, which the listing watcher skips.
 *
 * The other checks (knockoff words, reused photos, edition numbers, certificates, banned
 * accounts, prices) only look at live listings. A listing that was held can have changed in the
 * meantime, so all of them run as soon as it opens again.
 */
const core = require('../../../src/util/capeswapProtectionCore');
const { salesOf } = require('../../../src/util/capeswapSafetyCore');
const { includedLookup, idOf } = require('../capeswapReview/listingScan');
const flags = require('../capeswapReview/flags');
const existingListings = require('./existingListings');
const settings = require('./settings');

const LIVE_STATES = ['published', 'pendingApproval'];
const MAX_IMAGES = 100;

const log = entry => {
  // Listing IDs and what is missing only. Never a person's details.
  console.log(`[capeswap-protection] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const sameNeeds = (a, b) => a.length === b.length && a.every(n => b.includes(n));

/**
 * What one listing still misses, from the listing as listings/show returns it.
 *
 * @param {Object} shown the answer of listings/show with author and images included
 * @returns {Array<string>}
 */
const needsOfShown = (shown, rules) => {
  const listing = shown?.data;
  const attributes = listing?.attributes || {};
  const lookup = includedLookup(shown?.included);
  const authorId = idOf(listing?.relationships?.author?.data?.id);
  const author = lookup.get(`user/${authorId}`);
  return core.protectionNeedsOf(
    {
      title: attributes.title,
      publicData: attributes.publicData,
      metadata: attributes.metadata,
      imageIds: (listing?.relationships?.images?.data || []).map(i => idOf(i.id)).filter(Boolean),
      priceCents: Number.isInteger(attributes.price?.amount) ? attributes.price.amount : null,
      sales: salesOf(author?.attributes?.profile?.metadata),
    },
    rules
  );
};

/**
 * Opens a listing nothing is missing on any more, and runs every listing check on it. Those end
 * here again, with a live listing: that removes the note. When a check can't be done, the
 * listing is closed again and keeps its note, so the next look tries once more.
 */
const release = async ({ client, listingId, now }) => {
  // Read here: that file reads this one
  const { runListingChecks } = require('../capeswapReview/listingChecks');
  await client.post('listings/open', { id: listingId });
  try {
    const checks = await runListingChecks({ client, listingId, from: 'released', now });
    log({ action: 'released', listingId, reopened: !checks.closed });
    return { needs: checks.protectionNeeds || [], reopened: !checks.closed, checks };
  } catch (e) {
    await client.post('listings/close', { id: listingId });
    throw e;
  }
};

/**
 * Checks one listing and holds it back or lets it go.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {string} params.listingId
 * @returns {Promise<{ needs: Array<string>, closed?: boolean, reopened?: boolean }|null>} null
 *   when the rules are off or the listing isn't for sale
 */
const guardListing = async ({ client, listingId, env = process.env, now = Date.now() }) => {
  const rulesOn = settings.anyListingRuleOn(env);
  if (!client) {
    return null;
  }
  // Until the listings that were for sale before are known, nothing is held
  if (rulesOn && !(await existingListings.isReady({ client, env, now }))) {
    return null;
  }
  const shown = await client.get('listings/show', {
    id: listingId,
    include: 'author,images',
    'limit.images': MAX_IMAGES,
  });
  const { state, metadata = {} } = shown?.data?.attributes || {};
  const hold = core.protectionHoldOf(metadata);
  const closedByHold = state === 'closed' && !!hold && hold.closed;
  if (!rulesOn && !hold) {
    return null;
  }
  if (!LIVE_STATES.includes(state) && !closedByHold) {
    return null;
  }

  // With the switches off there is nothing to ask for, so what they held opens again
  const needs = rulesOn ? needsOfShown(shown, settings.listingRules(env)) : [];

  if (needs.length > 0) {
    const willClose = state === 'published';
    if (!hold || willClose || !sameNeeds(hold.needs, needs)) {
      await client.post('listings/update', {
        id: listingId,
        metadata: {
          [core.HOLD_KEY]: {
            needs,
            at: new Date(now).toISOString(),
            closed: willClose || closedByHold,
          },
        },
      });
    }
    if (willClose) {
      await client.post('listings/close', { id: listingId });
      log({ action: 'held', listingId, needs });
    }
    return { needs, closed: willClose || closedByHold };
  }

  if (closedByHold && !flags.mustStayClosed(metadata)) {
    return release({ client, listingId, now });
  }
  if (hold) {
    await client.post('listings/update', { id: listingId, metadata: { [core.HOLD_KEY]: null } });
  }
  return { needs };
};

/**
 * The same after something else changed (an admin's decision, a new code photo). Never throws:
 * the listing watcher and the listing page check again anyway.
 */
const recheckListing = async params => {
  try {
    return await guardListing(params);
  } catch (e) {
    log({ action: 'recheck-failed', listingId: params?.listingId, status: e?.status || null });
    return null;
  }
};

module.exports = { guardListing, recheckListing, needsOfShown };
