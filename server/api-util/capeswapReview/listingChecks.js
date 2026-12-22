/**
 * CapeSwap: the checks that run when a listing is published or edited.
 *
 *   - a listing a check closed stays closed until the owner approves it on /admin/review
 *     (a seller who opens it again sees it closed again)
 *   - 9. Knockoff word check (knockoffCheck.js), and the knockoff signs Snap and list saw in
 *     the photos (flagged for the team, the listing stays open)
 *   - 8. Reused photo catcher (photoReuse.js): a photo that looks the same as one in another
 *     seller's listing is flagged for the team; the listing stays open
 *   - CapeSwap 20 Firsts (capeswapFirsts/listingGuards.js): In-Hand Promise (8) closes a live
 *     listing that says "preorder" and opens it again once the words are gone
 *   - CapeSwap launch basics, Build 2 (capeswapLaunchBasics/certGuard.js): two listings with
 *     the same grading company and certificate number are both closed for the team
 *   - CapeSwap 22 features (capeswapSafety/listingRules.js): New seller limits (3), the
 *     Too-good-to-be-true check (4) and the listing review gate
 *   - CapeSwap protection suite (capeswapProtection/bans.js): a listing by a banned account, or
 *     by a seller whose email, phone, address or payout bank is a banned account's, is closed
 *     for the team
 *   - CapeSwap protection suite (capeswapProtection/listingGuard.js): a live listing that still
 *     misses its handwritten code photo, edition number, flat-lay photo or grading label is
 *     closed until it has it
 *
 * They run from two places: the browser asks right after the seller saves (so the seller sees
 * the result at once), and the event watcher (capeswapEvents/) reads Sharetribe's listing
 * events, so a change made anywhere is checked. The same text is checked once: a second run
 * within the hour costs nothing.
 *
 * Everything is read and written with the Integration API. Collection items are never checked.
 */
const crypto = require('crypto');

const settings = require('../capeswapAi/settings');
const budget = require('../capeswapAi/budget');
const flags = require('./flags');
const reviewStore = require('./reviewStore');
const knockoffCheck = require('./knockoffCheck');
const { checkPhotoReuse } = require('./photoReuse');
const { runFirstsListingGuards } = require('../capeswapFirsts/listingGuards');
const { certGuard } = require('../capeswapLaunchBasics/certGuard');
const { anySafetyRuleOn, runSafetyListingRules } = require('../capeswapSafety/listingRules');
const { holdListingForPause } = require('../capeswapSellerReliability/lateShipping');
const { isProtectionOn } = require('../capeswapProtection/settings');
const { recheckListing } = require('../capeswapProtection/listingGuard');
const { sellerMatchOf } = require('../capeswapProtection/bans');

const COLLECTION_LISTING_TYPE = 'capeswap-collection';
const CHECKED_MS = 60 * 60 * 1000;
const CHECKED_MAX = 5000;
const LIVE_STATES = ['published', 'pendingApproval'];

// listingId + check => { hash, at }
const checked = new Map();

const hashOf = (...parts) =>
  crypto
    .createHash('sha256')
    .update(JSON.stringify(parts))
    .digest('hex')
    .slice(0, 32);

const seenRecently = (key, hash, now) => {
  const entry = checked.get(key);
  return !!entry && entry.hash === hash && now - entry.at < CHECKED_MS;
};

const remember = (key, hash, now) => {
  if (checked.size >= CHECKED_MAX) {
    checked.clear();
  }
  checked.set(key, { hash, at: now });
};

const categoryIdsOf = publicData =>
  [1, 2, 3, 4].map(i => publicData?.[`categoryLevel${i}`]).filter(id => typeof id === 'string');

const log = entry => {
  console.log(`[capeswap-ai-review] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * Runs the checks on one listing.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {string} params.listingId
 * @param {string} params.from 'browser' or 'events', for the log
 * @returns {Promise<{ skipped?, reclosed?, knockoff?, underReview, closed }>}
 */
const runListingChecks = async ({ client, listingId, from = 'browser', now = Date.now() }) => {
  const shown = await client.get('listings/show', { id: listingId });
  const listing = shown?.data;
  if (!listing) {
    return { skipped: 'not-found', underReview: false, closed: false };
  }
  const { title = '', description = '', state, publicData = {}, metadata = {}, privateData = {} } =
    listing.attributes || {};
  if (publicData.listingType === COLLECTION_LISTING_TYPE) {
    return { skipped: 'collection', underReview: false, closed: false };
  }
  // CapeSwap photo holders (22 features, 16 and 22): a draft that only keeps a shop banner or
  // review photos. It is never for sale, so there is nothing to check.
  if (publicData.capeswapHolder) {
    return { skipped: 'photo-holder', underReview: false, closed: false };
  }
  const result = {};

  // A listing a check closed stays closed while it is under review
  if (state === 'published' && flags.mustStayClosed(metadata)) {
    await client.post('listings/close', { id: listingId });
    log({ action: 'closed-again', listingId, from });
    result.reclosed = true;
  }

  // CapeSwap seller reliability, Build 1: a new listing from a seller paused for late shipping
  // is closed too. Its own switch; a failure never stops the other checks.
  if (!result.reclosed) {
    try {
      if (await holdListingForPause({ client, listingId, listing, now })) {
        log({ action: 'closed-seller-paused', listingId, from });
        result.reclosed = true;
      }
    } catch (e) {
      log({ action: 'pause-check-failed', listingId, from });
    }
  }

  // CapeSwap protection suite 4.1: a banned seller, or one who shares something with a banned
  // account. Its own switch; it never throws. An approved listing isn't stopped again.
  if (LIVE_STATES.includes(state) && !result.reclosed && isProtectionOn('banGraph')) {
    const { state: reviewState, approvedFlags = [], flags: open } = flags.reviewOf(metadata);
    const known =
      approvedFlags.some(f => f.kind === 'account-check') ||
      (reviewState === flags.STATE_OPEN && open.some(f => f.kind === 'account-check'));
    const match = known ? null : await sellerMatchOf({ client, listingId });
    if (match) {
      await reviewStore.flagListing({
        client,
        listingId,
        flag: match.flag,
        close: true,
      });
      log({ action: 'closed-account-check', listingId, from });
      result.accountCheck = true;
      result.reclosed = true;
    }
  }

  // CapeSwap 20 Firsts: In-Hand Promise (8). Each check has its own switch.
  const firsts = await runFirstsListingGuards({ client, listingId, listing });
  Object.assign(result, firsts);

  // CapeSwap launch basics, Build 2: another listing with the same grading company and
  // certificate number holds both. Its own switch; a failure never stops the other checks.
  try {
    const cert = await certGuard({ client, listingId, listing });
    if (cert) {
      result.cert = cert;
    }
  } catch (e) {
    log({ action: 'cert-check-failed', listingId, from });
  }

  if (settings.isFeatureOn('knockoffCheck') && LIVE_STATES.includes(state) && !result.reclosed) {
    const hash = hashOf(title, description, categoryIdsOf(publicData));
    const key = `${listingId}:knockoff`;
    if (!seenRecently(key, hash, now)) {
      const decision = await knockoffCheck.decide({
        listing: { title, description, categoryIds: categoryIdsOf(publicData) },
        review: flags.reviewOf(metadata),
        aiOn: settings.canUseAi('knockoffCheck') && !budget.isReached(),
      });
      remember(key, hash, now);
      result.knockoff = decision.action;
      if (decision.action !== 'none') {
        await reviewStore.flagListing({
          client,
          listingId,
          flag: { kind: 'knockoff', reason: decision.reason, words: decision.words },
          close: decision.action === 'close',
        });
      }
    }
  }

  // Snap and list saw signs of a knockoff in the photos: the team looks once it is published
  const snapSigns = privateData?.capeswapAi?.knockoffSigns;
  const review = flags.reviewOf(metadata);
  const snapFlagged =
    review.flags.some(f => f.kind === 'snap-knockoff') ||
    (review.approvedFlags || []).some(f => f.kind === 'snap-knockoff') ||
    review.state === flags.STATE_KEPT_CLOSED;
  if (
    settings.isFeatureOn('knockoffCheck') &&
    LIVE_STATES.includes(state) &&
    Array.isArray(snapSigns) &&
    snapSigns.length > 0 &&
    !snapFlagged
  ) {
    await reviewStore.flagListing({
      client,
      listingId,
      flag: {
        kind: 'snap-knockoff',
        reason: `Snap and list saw: ${snapSigns
          .map(sign => `${sign}`.slice(0, 80))
          .slice(0, 3)
          .join('; ')}`,
      },
      close: false,
    });
    result.snapKnockoff = 'flag';
  }

  // 8. Reused photo catcher. A photo that can't be read or a slow image service never stops
  // the other checks. The protection suite's edition lock runs it too, and holds the listing.
  const photosWanted = settings.isFeatureOn('photoReuse') || isProtectionOn('editionLock');
  if (photosWanted && LIVE_STATES.includes(state) && !result.reclosed) {
    try {
      const reuse = await checkPhotoReuse({ client, listingId, now });
      result.photoReuse = reuse.matched;
    } catch (e) {
      log({ action: 'photo-reuse-failed', listingId, from });
    }
  }

  // CapeSwap 22 features: New seller limits (3), Too-good-to-be-true check (4), review gate.
  // Each has its own switch. They run last, so the gate approves only what passed the rest.
  const afterChecks = anySafetyRuleOn()
    ? await client.get('listings/show', { id: listingId })
    : null;
  if (afterChecks?.data) {
    const safety = await runSafetyListingRules({
      client,
      listingId,
      listing: afterChecks.data,
      reclosed: !!result.reclosed,
      now,
    });
    Object.assign(result, safety);
  }

  // CapeSwap protection suite: what the listing still needs before it can be live. Its own
  // switches; it reads the listing again, so it sees what the checks above did.
  const protection = await recheckListing({ client, listingId, now });
  if (protection) {
    // (a held listing that just opened went through all of these checks once more)
    Object.assign(result, protection.checks);
    result.protectionNeeds = protection.needs;
  }

  // What the seller is told: under review while a review is open
  const after = await client.get('listings/show', { id: listingId });
  const afterMeta = after?.data?.attributes?.metadata || {};
  return {
    ...result,
    underReview: flags.isOpenReview(afterMeta),
    closed: after?.data?.attributes?.state === 'closed',
  };
};

const clearForTests = () => checked.clear();

module.exports = { runListingChecks, clearForTests, hashOf, categoryIdsOf };
