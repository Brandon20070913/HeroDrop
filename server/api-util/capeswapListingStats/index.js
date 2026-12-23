/**
 * CapeSwap listing stats (fix #33 of the "50 fixes" job): views in the last 30 days, hearts,
 * and questions asked with "Ask about this item", for the seller's own listings.
 *
 * - Views: the item page tells the server once per visit (POST /api/capeswap/listing-view).
 *   The server only adds 1 to that listing's count for the day: it keeps no IP address, user or
 *   cookie. Counts wait in memory and are saved to the listing's metadata every 10 minutes
 *   (metadata.capeswapStats, see core.js).
 * - AI questions: counted the same way when "Ask about this item" answers.
 * - Hearts: the server reads every user's saved favorites once an hour and keeps the count per
 *   listing in memory. This count is for the listing's seller. The same read feeds the totals
 *   everybody sees on the item page (capeswapInterest).
 * - Photo requests are already on the listing (metadata.photoRequests).
 *
 * Off unless CAPESWAP_LISTING_STATS_ENABLED=true and the Integration API keys
 * (SHARETRIBE_INTEGRATION_CLIENT_ID and _SECRET) are set. While it's off nothing is counted and
 * the seller doesn't see the stats. Counts waiting in memory (up to 10 minutes of them) are
 * lost when the server restarts, for example on a deploy.
 */
const { getIntegrationClient, hasIntegrationKeys } = require('../capeswapIntegration');
const { interest } = require('../capeswapInterest');
const { UUID_PATTERN, dayOf, mergeStats, countHearts } = require('./core');

const SWITCH_VAR = 'CAPESWAP_LISTING_STATS_ENABLED';
const SAVE_EVERY_MS = 10 * 60 * 1000;
const HEARTS_EVERY_MS = 60 * 60 * 1000;
const FIRST_HEARTS_DELAY_MS = 30 * 1000;
// Memory guards: the most listings waiting to be saved, and the most one listing can gain
// between two saves
const MAX_PENDING_LISTINGS = 5000;
const MAX_PENDING_PER_LISTING = 2000;
const USERS_PER_PAGE = 100;
const MAX_USER_PAGES = 100;

const log = entry => {
  console.log(`[capeswap-listing-stats] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const isOn = (env = process.env) => env[SWITCH_VAR] === 'true' && hasIntegrationKeys(env);

/**
 * @param {Object} options
 * @param {Function} options.getClient () => Integration API client or null
 * @param {Function?} options.now
 * @param {Function?} options.onUsers (users, startedAt) => void, after each full read
 */
const createListingStats = ({ getClient, now = () => Date.now(), onUsers = () => {} }) => {
  // listingId => { views: { day: n }, aiQuestions: n }
  let pending = new Map();
  let saving = false;
  let hearts = null; // Map listingId => n, once read
  let heartsAsOf = null;
  let readingHearts = false;

  const add = (listingId, kind) => {
    if (typeof listingId !== 'string' || !UUID_PATTERN.test(listingId)) {
      return false;
    }
    const id = listingId.toLowerCase();
    if (!pending.has(id) && pending.size >= MAX_PENDING_LISTINGS) {
      return false;
    }
    const entry = pending.get(id) || { views: {}, aiQuestions: 0 };
    const total = Object.values(entry.views).reduce((a, b) => a + b, 0) + entry.aiQuestions;
    if (total >= MAX_PENDING_PER_LISTING) {
      return false;
    }
    if (kind === 'view') {
      const day = dayOf(now());
      entry.views[day] = (entry.views[day] || 0) + 1;
    } else {
      entry.aiQuestions += 1;
    }
    pending.set(id, entry);
    return true;
  };

  /**
   * Saves the waiting counts, one listing at a time. A listing that can't be saved now keeps its
   * counts for the next time; one that no longer exists is dropped.
   */
  const save = async () => {
    const client = getClient();
    if (!client || saving || pending.size === 0) {
      return { saved: 0 };
    }
    saving = true;
    const batch = pending;
    pending = new Map();
    let saved = 0;
    let failed = 0;
    try {
      for (const [id, counts] of batch) {
        try {
          const shown = await client.get('listings/show', { id });
          const savedStats = shown?.data?.attributes?.metadata?.capeswapStats;
          const next = mergeStats(savedStats, counts, now());
          await client.post('listings/update', { id, metadata: { capeswapStats: next } });
          saved += 1;
        } catch (e) {
          if (e && e.status === 404) {
            continue;
          }
          failed += 1;
          // Back in the queue, added to anything counted meanwhile
          const later = pending.get(id) || { views: {}, aiQuestions: 0 };
          Object.entries(counts.views).forEach(([day, n]) => {
            later.views[day] = (later.views[day] || 0) + n;
          });
          later.aiQuestions += counts.aiQuestions;
          pending.set(id, later);
        }
      }
    } finally {
      saving = false;
    }
    if (saved || failed) {
      log({ event: 'saved', listings: saved, failed });
    }
    return { saved, failed };
  };

  /**
   * Reads every user's favorites and counts the hearts per listing.
   */
  const readHearts = async () => {
    const client = getClient();
    if (!client || readingHearts) {
      return null;
    }
    readingHearts = true;
    const startedAt = now();
    try {
      const users = [];
      for (let page = 1; page <= MAX_USER_PAGES; page += 1) {
        const res = await client.get('users/query', { perPage: USERS_PER_PAGE, page });
        (res?.data || []).forEach(u => users.push(u));
        const totalPages = res?.meta?.totalPages || 1;
        if (page >= totalPages) {
          break;
        }
      }
      hearts = countHearts(users);
      onUsers(users, startedAt);
      heartsAsOf = new Date(now()).toISOString();
      log({ event: 'hearts', users: users.length, listings: hearts.size });
      return hearts;
    } catch (e) {
      log({ event: 'hearts-failed', status: e?.status || null });
      return null;
    } finally {
      readingHearts = false;
    }
  };

  return {
    recordView: id => add(id, 'view'),
    recordQuestion: id => add(id, 'question'),
    save,
    readHearts,
    // null until the first read
    heartsFor: ids =>
      hearts
        ? ids.reduce((all, id) => ({ ...all, [id]: hearts.get(id.toLowerCase()) || 0 }), {})
        : null,
    heartsAsOf: () => heartsAsOf,
    pendingCount: () => pending.size,
  };
};

let shared = null;

/**
 * The one counter this server uses. Counting is quietly skipped while it's off.
 */
const listingStats = () => {
  if (!shared) {
    shared = createListingStats({
      getClient: () => (isOn() ? getIntegrationClient() : null),
      onUsers: (users, startedAt) => interest().setEveryone(users, startedAt),
    });
  }
  return shared;
};

/**
 * Starts the timers: save every 10 minutes, hearts every hour. Called once from server/index.js.
 *
 * @returns {{ stop: Function }|null}
 */
const startListingStats = (env = process.env) => {
  if (!isOn(env)) {
    return null;
  }
  const stats = listingStats();
  const saveTimer = setInterval(() => stats.save(), SAVE_EVERY_MS);
  const firstHearts = setTimeout(() => stats.readHearts(), FIRST_HEARTS_DELAY_MS);
  const heartsTimer = setInterval(() => stats.readHearts(), HEARTS_EVERY_MS);
  [saveTimer, firstHearts, heartsTimer].forEach(t => t.unref?.());
  log({ event: 'on', saveEveryMinutes: SAVE_EVERY_MS / 60000 });
  return {
    stop: () => {
      clearInterval(saveTimer);
      clearTimeout(firstHearts);
      clearInterval(heartsTimer);
    },
  };
};

// Tests only
const setListingStatsForTests = stats => {
  shared = stats;
};

module.exports = {
  createListingStats,
  listingStats,
  startListingStats,
  isOn,
  setListingStatsForTests,
  SWITCH_VAR,
};
