/**
 * CapeSwap: every minute, read Sharetribe's listing events (created and updated) and run the
 * listing checks (listingChecks.js) on each listing that changed. This catches edits made
 * anywhere, not only in the editor, and a seller opening again a listing that is under review.
 *
 * Changes this server made itself with the Integration API (closing a listing, writing a
 * review flag) are skipped, so a check never sets off another check.
 *
 * It starts only when the Integration API keys are set and one of the listing checks is
 * switched on (or a CapeSwap 20 Firsts check, see capeswapFirsts/listingGuards.js). Where it starts: events from the last 10 minutes, then on from the last one
 * seen. The place is kept in memory, so after a restart it looks back 10 minutes again.
 */
const { getIntegrationClient } = require('../capeswapIntegration');
const settings = require('../capeswapAi/settings');
const { runListingChecks } = require('./listingChecks');
const { anyGuardOn, GUARDED_FEATURES } = require('../capeswapFirsts/listingGuards');
const { isFirstOn } = require('../capeswapFirsts/switches');

const POLL_MS = 60 * 1000;
const FIRST_POLL_MS = 20 * 1000;
const LOOKBACK_MS = 10 * 60 * 1000;
const PER_PAGE = 100;
const MAX_PAGES = 10;
// The checks this watcher runs. Each is also switched on and off on its own.
const WATCHED_FEATURES = ['knockoffCheck', 'photoReuse'];

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid : ref) || null;

const log = entry => {
  console.log(`[capeswap-listing-watch] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {Function?} options.check (listingId) => Promise, the checks for one listing
 * @param {Function?} options.now
 * @returns {{ pollOnce: Function }}
 */
const createListingWatcher = ({ client, check, now = () => Date.now() }) => {
  let lastSequenceId = null;
  let running = false;
  const runCheck = check || (listingId => runListingChecks({ client, listingId, from: 'events' }));

  const readChangedListings = async () => {
    const listings = new Set();
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const where =
        lastSequenceId != null
          ? { startAfterSequenceId: lastSequenceId }
          : { createdAtStart: new Date(now() - LOOKBACK_MS).toISOString() };
      const res = await client.get('events/query', {
        ...where,
        eventTypes: 'listing/created,listing/updated',
        perPage: PER_PAGE,
      });
      const events = res?.data || [];
      events.forEach(event => {
        const { sequenceId, source, resourceId } = event?.attributes || {};
        if (Number.isFinite(sequenceId)) {
          lastSequenceId = Math.max(lastSequenceId ?? sequenceId, sequenceId);
        }
        if (source === 'source/integration-api') {
          return;
        }
        const id = idOf(resourceId);
        if (id) {
          listings.add(id);
        }
      });
      if (events.length < PER_PAGE) {
        break;
      }
    }
    return listings;
  };

  const pollOnce = async () => {
    if (running) {
      return { busy: true };
    }
    running = true;
    let failed = 0;
    let listings = new Set();
    try {
      listings = await readChangedListings();
      for (const listingId of listings) {
        try {
          await runCheck(listingId);
        } catch (e) {
          failed += 1;
        }
      }
      if (listings.size > 0) {
        log({ event: 'poll', listings: listings.size, failed });
      }
      return { listings: listings.size, failed };
    } catch (e) {
      log({ event: 'poll-failed', status: e?.status || null });
      return { failed: true };
    } finally {
      running = false;
    }
  };

  return { pollOnce };
};

/**
 * Starts the watcher when it has something to do. Safe to call once at start-up.
 */
const startListingWatcher = (env = process.env) => {
  const client = getIntegrationClient();
  const anyOn = WATCHED_FEATURES.some(f => settings.isFeatureOn(f, env)) || anyGuardOn(env);
  if (!client || !anyOn) {
    return null;
  }
  const watcher = createListingWatcher({ client });
  const first = setTimeout(() => watcher.pollOnce(), FIRST_POLL_MS);
  const interval = setInterval(() => watcher.pollOnce(), POLL_MS);
  // Never keep the process alive just for this
  first.unref && first.unref();
  interval.unref && interval.unref();
  log({
    event: 'started',
    features: [
      ...WATCHED_FEATURES.filter(f => settings.isFeatureOn(f, env)),
      ...GUARDED_FEATURES.filter(f => isFirstOn(f, env)),
    ],
  });
  return watcher;
};

module.exports = { createListingWatcher, startListingWatcher, WATCHED_FEATURES };
