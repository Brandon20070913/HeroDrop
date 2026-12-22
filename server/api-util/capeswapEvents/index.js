/**
 * CapeSwap event watcher: start it. Called once from server/index.js after the server starts
 * listening.
 *
 * One job reads Sharetribe's events feed every minute and hands each event to the checks that
 * are switched on:
 *
 *   - listings created or changed -> the listing checks (capeswapReview/listingChecks.js):
 *     knockoff words, reused photos, the 20 Firsts guards, New seller limits, the
 *     Too-good-to-be-true check and the listing review gate
 *   - new chat messages -> the off-site deal blocker and Block (capeswapSafety/messageWatch.js)
 *   - listings that went live -> the Discord new-listing feed (capeswapDiscord/newListings.js),
 *     always after the listing checks
 *   - orders that were paid, completed or cancelled -> the Batch 3 money features
 *     (capeswapDeals/orderWatch.js): bundle stock, code counts, creator credit, invite rewards
 *   - orders cancelled before they were marked shipped -> their CapeSwap label is cancelled
 *     (capeswapLabels/cancelWatch.js), while the labels payout deduction is on
 *   - orders that completed, or were cancelled or refunded, and live listings whose price
 *     changed -> Price Check's sold records and price changes (capeswapPriceCheck/), while
 *     PRICE_CHECK is on
 *   - offers that were accepted, holds that ended, orders that were paid, and listings that
 *     were closed or deleted -> the hold mark, the failed-deal mark of an unpaid hold, and
 *     ending the other open offers (capeswapOffers/watch.js), while OFFERS is on
 *   - listings that were listed, and live listings whose price went down, that got a private
 *     price for their hearts, or whose hold ended -> alerts for the members who wait for them
 *     (capeswapAlerts/), while ALERTS is on, always after the listing checks
 *   - orders that start waiting for a Klarna payment -> the job that finishes an order whose
 *     buyer paid at Klarna and never came back (capeswapKlarna/watch.js), while
 *     CHECKOUT_KLARNA is on. It also looks at the waiting orders once a minute by itself.
 *   - new accounts -> a match with a banned account is noted for the admins
 *     (capeswapProtection/bans.js), while PROTECT_BAN_GRAPH is on
 *
 * (Finished orders are still read by the seller numbers job, capeswapSellerStats/, which
 * counts each seller's sales. It looks back a week at every start, so it misses nothing.)
 *
 * It starts only when the Integration API keys are set and at least one check is on. Each
 * look writes one log line, "[capeswap-events] {...}", with counts only.
 */
const { getIntegrationClient } = require('../capeswapIntegration');
const { getKeeper } = require('../capeswapSafety/keeper');
const { createMessageHandler, messageWatchWanted } = require('../capeswapSafety/messageWatch');
const {
  createListingHandler,
  listingChecksOn,
  listingChecksWanted,
} = require('../capeswapReview/listingWatcher');
const { feature22Switches } = require('../capeswapFeatures22/switches');
const { createDiscordHandler, discordFeedWanted } = require('../capeswapDiscord/newListings');
const { createOrderHandler, orderWatchWanted } = require('../capeswapDeals/orderWatch');
const { createLabelsCancelHandler, labelsCancelWanted } = require('../capeswapLabels/cancelWatch');
const {
  createSoldHandler,
  createPriceHistoryHandler,
  priceCheckWanted,
} = require('../capeswapPriceCheck');
const { createOffersHandler, offersWatchWanted } = require('../capeswapOffers/watch');
const { createAlertsHandler, alertsWanted } = require('../capeswapAlerts');
const {
  createKlarnaHandler,
  klarnaWatchWanted,
  startKlarnaSweep,
} = require('../capeswapKlarna/watch');
const { createVaultHandler, vaultWanted } = require('../capeswapProtection/vault');
const bans = require('../capeswapProtection/bans');
const existingListings = require('../capeswapProtection/existingListings');
const { createEventWatcher, createPlace } = require('./eventWatcher');

const POLL_MS = 60 * 1000;
const FIRST_POLL_MS = 20 * 1000;

const log = entry => {
  console.log(`[capeswap-events] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * @param {Object?} env the environment, process.env by default
 * @returns {{ watcher: Object, stop: Function }|null} null when there is nothing to watch
 */
const startEventWatcher = (env = process.env) => {
  const client = getIntegrationClient();
  if (!client) {
    return null;
  }
  const keeper = getKeeper(env);
  // CapeSwap protection suite: note the listings for sale before a listing check that was just
  // switched on holds any (also run with every check off, so a check switched on again later
  // starts over). It never throws.
  existingListings.isReady({ client, env });
  const handlers = [];
  const listingHandler = listingChecksWanted(env) ? createListingHandler({ client }) : null;
  if (listingHandler) {
    handlers.push(listingHandler);
  }
  if (messageWatchWanted(env)) {
    handlers.push(createMessageHandler({ client, keeper }));
  }
  // After the listing checks, so a listing is posted only once they have run on it
  if (discordFeedWanted(env)) {
    handlers.push(
      createDiscordHandler({
        client,
        env,
        log,
        uncheckedIds: () => (listingHandler ? listingHandler.lastFailedIds : []),
      })
    );
  }
  if (orderWatchWanted(env)) {
    handlers.push(createOrderHandler({ client, keeper, env }));
  }
  if (labelsCancelWanted(env)) {
    handlers.push(createLabelsCancelHandler({ client, env }));
  }
  // CapeSwap Price Check (Build 5): sold records and price changes
  if (priceCheckWanted(env)) {
    handlers.push(createSoldHandler({ client }));
    handlers.push(createPriceHistoryHandler({ client }));
  }
  // CapeSwap offers (Build 6): hold marks, unpaid holds, and ending the other open offers
  if (offersWatchWanted(env)) {
    handlers.push(createOffersHandler({ client }));
  }
  // CapeSwap alerts (Build 7): after the listing checks, so nobody is told about a listing
  // before they have run on it
  if (alertsWanted(env)) {
    handlers.push(
      createAlertsHandler({
        env,
        uncheckedIds: () => (listingHandler ? listingHandler.lastFailedIds : []),
      })
    );
  }
  // Klarna at checkout (CHECKOUT_KLARNA): finish the orders whose buyer paid at Klarna and
  // never came back
  const klarnaHandler = klarnaWatchWanted(env) ? createKlarnaHandler({ client }) : null;
  if (klarnaHandler) {
    handlers.push(klarnaHandler);
  }
  // CapeSwap protection suite: the order vault (PROTECT_ORDER_VAULT), a record that only grows
  if (vaultWanted(env)) {
    handlers.push(createVaultHandler({ client, env }));
  }
  // CapeSwap protection suite: a new account that matches a banned one (PROTECT_BAN_GRAPH)
  if (bans.isOn(env)) {
    handlers.push(bans.createSignupHandler({ env }));
  }
  if (handlers.length === 0) {
    return null;
  }
  const klarnaSweep = klarnaHandler ? startKlarnaSweep(klarnaHandler) : null;
  const watcher = createEventWatcher({ client, handlers, place: createPlace(keeper), log });
  const first = setTimeout(() => watcher.pollOnce(), FIRST_POLL_MS);
  const interval = setInterval(() => watcher.pollOnce(), POLL_MS);
  // Never keep the process alive just for this
  first.unref && first.unref();
  interval.unref && interval.unref();
  const switches = feature22Switches(env);
  log({
    event: 'started',
    handlers: handlers.map(h => h.name),
    checks: [...listingChecksOn(env), ...Object.keys(switches).filter(id => switches[id])],
    // false: the place is kept in memory only (set ADMIN_USER_IDS to save it)
    placeSaved: !!keeper,
  });
  return {
    watcher,
    stop: () => {
      clearTimeout(first);
      clearInterval(interval);
      if (klarnaSweep) {
        klarnaSweep.stop();
      }
    },
  };
};

module.exports = { startEventWatcher };
