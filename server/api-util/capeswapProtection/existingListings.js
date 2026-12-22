/**
 * CapeSwap protection suite, Phase 1: listings that were already for sale when a check was
 * switched on. That check leaves them alone until their seller changes the price or the photos.
 *
 * The first time the server runs with a check on, it looks through every listing for sale and
 * notes its price and photos on it (listing metadata, configProtectionSuite.js existingKey). So it
 * can tell them from listings that go live later. A listing that is closed only for a while counts
 * as for sale too: its seller is away, or paused for late shipping.
 *
 * That the look happened is remembered in private storage, for each check by its name:
 *
 *   listing-checks-start.json: { v: 1, started: { proofCode: '<ISO time>', flatLay: ... } }
 *
 * - A check switched on later gets its own look, so listings that went live in between are left
 *   alone by the new check, and not by the earlier ones.
 * - A check that is switched off is forgotten at the next start. Switched on again, it starts over.
 * - Without private storage nothing can be remembered: every listing is checked, as before.
 *
 * While the look isn't finished (or storage or Sharetribe can't be reached), no listing is held.
 */
const core = require('../../../src/util/capeswapProtectionCore');
const { closedByPause } = require('../../../src/util/capeswapLateShippingCore');
const away = require('../capeswapAway/core');
const storage = require('../capeswapFirsts/privateStorage');
const { hasPrivateStorage } = require('../capeswapFirsts/switches');
const { scanListings, includedLookup, idOf } = require('../capeswapReview/listingScan');
const settings = require('./settings');

const FILE = 'listing-checks-start';
const VERSION = 1;
const MAX_IMAGES = 100;
const RETRY_MS = 60 * 1000;
const COLLECTION_LISTING_TYPE = 'capeswap-collection';

const log = entry => {
  // Counts and names of checks only. Never a person's details.
  console.log(`[capeswap-protection] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const imageIdsOf = listing =>
  (listing?.relationships?.images?.data || []).map(i => idOf(i.id)).filter(Boolean);

const priceCentsOf = listing => {
  const amount = listing?.attributes?.price?.amount;
  return Number.isInteger(amount) ? amount : null;
};

const inputOf = listing => ({
  metadata: listing?.attributes?.metadata,
  imageIds: imageIdsOf(listing),
  priceCents: priceCentsOf(listing),
});

// For sale now, or closed only while its seller is away or paused
const isForSale = (listing, lookup) => {
  const { state, publicData = {}, metadata = {} } = listing.attributes || {};
  if (publicData.listingType === COLLECTION_LISTING_TYPE || publicData.capeswapHolder) {
    return false;
  }
  if (state === 'published') {
    return true;
  }
  const author = lookup.get(`user/${idOf(listing.relationships?.author?.data?.id)}`);
  const awayIds = away.listingIdsOf(author?.attributes?.profile?.privateData);
  return state === 'closed' && (awayIds.includes(idOf(listing.id)) || closedByPause(metadata));
};

/**
 * Notes the price and photos of every listing for sale, for the checks that just started.
 *
 * @returns {Promise<number>} how many listings were noted
 */
const noteListings = async ({ client, rules, at }) => {
  const { data, included } = await scanListings(client, {
    states: 'published,closed',
    include: 'author,images',
    'limit.images': MAX_IMAGES,
  });
  const lookup = includedLookup(included);
  let noted = 0;
  for (const listing of data.filter(l => isForSale(l, lookup))) {
    // Checks that started earlier keep leaving it alone only if it hasn't changed since
    const before = core.leftAloneRulesOf(inputOf(listing));
    if (rules.some(rule => !before.includes(rule))) {
      const note = {
        price: priceCentsOf(listing),
        images: imageIdsOf(listing),
        rules: [...new Set([...before, ...rules])],
        at,
      };
      await client.post('listings/update', {
        id: idOf(listing.id),
        metadata: { [core.EXISTING_KEY]: note },
      });
      noted += 1;
    }
  }
  return noted;
};

/**
 * Finds the checks that were switched on or off since the last look, and notes the listings for
 * the new ones. Safe to run twice: it saves "started" only after every listing has its note.
 */
const lookForNewChecks = async ({ client, env, now }) => {
  const on = settings.listingRulesOn(env);
  const saved = await storage.getPrivateJson(FILE, { env });
  const started = (saved && saved.started) || {};
  const fresh = on.filter(rule => !started[rule]);
  const ended = Object.keys(started).filter(rule => !on.includes(rule));
  if (fresh.length === 0 && ended.length === 0) {
    return;
  }
  const at = new Date(now).toISOString();
  const noted = fresh.length > 0 ? await noteListings({ client, rules: fresh, at }) : 0;
  await storage.putPrivateJson(
    FILE,
    {
      v: VERSION,
      started: on.reduce((all, rule) => ({ ...all, [rule]: started[rule] || at }), {}),
    },
    { env }
  );
  log({ event: 'listing-checks-changed', started: fresh, ended, listingsLeftAlone: noted });
};

let look = null; // { checks, promise, failedAt }

/**
 * Are the listings that were for sale before noted? The look itself happens once for each
 * server start; a look that failed is tried again a minute later.
 *
 * @param {Object} params { client, env, now }
 * @returns {Promise<boolean>} false: not known, so nothing may be held. Never throws.
 */
const isReady = async ({ client, env = process.env, now = Date.now() }) => {
  if (!client || !hasPrivateStorage(env)) {
    return true;
  }
  const checks = settings.listingRulesOn(env).join(',');
  const isUsable =
    look && look.checks === checks && !(look.failedAt !== null && now - look.failedAt >= RETRY_MS);
  if (!isUsable) {
    const started = { checks, failedAt: null };
    started.promise = lookForNewChecks({ client, env, now }).then(
      () => true,
      e => {
        started.failedAt = now;
        log({ event: 'listing-checks-not-started', status: e?.status || e?.message || null });
        return false;
      }
    );
    look = started;
  }
  return look.promise;
};

/**
 * Does one check leave this listing alone? Reads the listing again, with all of its photos.
 *
 * @param {Object} params { client, listingId, rule: 'editionLock', env, now }
 * @returns {Promise<boolean>}
 */
const isLeftAlone = async ({ client, listingId, rule, env = process.env, now = Date.now() }) => {
  if (!(await isReady({ client, env, now }))) {
    return true;
  }
  const shown = await client.get('listings/show', {
    id: listingId,
    include: 'images',
    'limit.images': MAX_IMAGES,
  });
  return core.leftAloneRulesOf(inputOf(shown?.data)).includes(rule);
};

const clearForTests = () => {
  look = null;
};

module.exports = { isReady, isLeftAlone, clearForTests, FILE };
