/**
 * CapeSwap: what happens when Sharetribe says a listing was created or updated. The listing
 * checks (listingChecks.js) run on each listing that changed. This catches edits made anywhere,
 * not only in the editor, and a seller opening again a listing that is under review.
 *
 * The events are read by the one event watcher (../capeswapEvents/), which remembers its place
 * after a restart. It hands the listing events to createListingHandler() below.
 *
 * Changes this server made itself with the Integration API (closing a listing, writing a
 * review flag) are skipped, so a check never sets off another check.
 *
 * The handler is used only when the Integration API keys are set and one of the listing checks
 * is switched on: an AI check below, a CapeSwap 20 Firsts check (capeswapFirsts/listingGuards.js)
 * or a 22 features rule (capeswapSafety/listingRules.js).
 */
const settings = require('../capeswapAi/settings');
const { runListingChecks } = require('./listingChecks');
const { anyGuardOn, GUARDED_FEATURES } = require('../capeswapFirsts/listingGuards');
const { isFirstOn } = require('../capeswapFirsts/switches');
const { anySafetyRuleOn } = require('../capeswapSafety/listingRules');
const { isLaunchBasicOn } = require('../capeswapLaunchBasics/switches');
const { isReliabilityOn } = require('../capeswapSellerReliability/switches');
const { anyListingRuleOn, isProtectionOn } = require('../capeswapProtection/settings');

// CapeSwap launch basics whose checks run on listings (Build 2: certCheck)
const LAUNCH_LISTING_CHECKS = ['certCheck'];

// The AI checks that run on a changed listing. Each is also switched on and off on its own.
const WATCHED_FEATURES = ['knockoffCheck', 'photoReuse'];
const LISTING_EVENT_TYPES = ['listing/created', 'listing/updated'];

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid : ref) || null;

/**
 * The listings a batch of events is about, each once, without the changes this server made.
 *
 * @param {Array} events from events/query
 * @returns {Array<string>} listing IDs
 */
const changedListingIds = events => {
  const ids = new Set();
  (events || []).forEach(event => {
    const { source, resourceId } = event?.attributes || {};
    const id = idOf(resourceId);
    if (id && source !== 'source/integration-api') {
      ids.add(id);
    }
  });
  return Array.from(ids);
};

/**
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {Function?} options.check (listingId) => Promise, the checks for one listing
 * @returns {{ name, eventTypes, handle }} a handler for the event watcher
 */
const createListingHandler = ({ client, check }) => {
  const runCheck = check || (listingId => runListingChecks({ client, listingId, from: 'events' }));
  const handler = {
    name: 'listings',
    eventTypes: LISTING_EVENT_TYPES,
    // The listings whose checks could not run in the last batch. The Discord feed reads it:
    // a listing that was not checked is not posted.
    lastFailedIds: [],
    handle: async events => {
      const ids = changedListingIds(events);
      const failedIds = [];
      for (const listingId of ids) {
        try {
          await runCheck(listingId);
        } catch (e) {
          failedIds.push(listingId);
        }
      }
      handler.lastFailedIds = failedIds;
      return { listings: ids.length, failed: failedIds.length };
    },
  };
  return handler;
};

/**
 * Is any listing check switched on?
 */
const listingChecksWanted = (env = process.env) =>
  WATCHED_FEATURES.some(f => settings.isFeatureOn(f, env)) ||
  anyGuardOn(env) ||
  anySafetyRuleOn(env) ||
  LAUNCH_LISTING_CHECKS.some(id => isLaunchBasicOn(id, env)) ||
  // Seller reliability, Build 1: a paused seller's new listing is closed
  isReliabilityOn('lateShipping', env) ||
  // Protection suite: what a listing needs before it can be live
  anyListingRuleOn(env) ||
  isProtectionOn('banGraph', env);

/**
 * The names of the checks that are on, for the start-up log line.
 */
const listingChecksOn = (env = process.env) => [
  ...WATCHED_FEATURES.filter(f => settings.isFeatureOn(f, env)),
  ...GUARDED_FEATURES.filter(f => isFirstOn(f, env)),
  ...LAUNCH_LISTING_CHECKS.filter(id => isLaunchBasicOn(id, env)),
];

module.exports = {
  WATCHED_FEATURES,
  LAUNCH_LISTING_CHECKS,
  changedListingIds,
  createListingHandler,
  listingChecksOn,
  listingChecksWanted,
};
