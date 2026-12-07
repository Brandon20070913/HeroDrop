/**
 * CapeSwap collection values on the server: CapeSwap values for collection items, items that
 * sold leaving the collection, and the weekly snapshots for the chart.
 *
 * It runs with the seller numbers job (server/api-util/capeswapSellerStats/) and uses the same
 * Integration API keys, so it is on wherever that job is on. To switch only this part off, set
 * CAPESWAP_COLLECTION_VALUES_ENABLED=false.
 *
 * When it runs
 * - Once a day (and a few minutes after the server starts): every owner with a collection.
 * - When one of a seller's orders moves (the job's event check): that seller's collection, so a
 *   sold item leaves it within minutes.
 * - When an owner opens their own profile (POST /api/capeswap/collection/refresh): their own
 *   collection, at most once a minute.
 * Each run writes one log line, "[capeswap-collection-values] {...}", with counts only.
 */
const sellerStatsSettings = require('../capeswapSellerStats/settings');
const { createSalesIndex } = require('./salesIndex');
const { refreshOwner, fetchCollectionOwners } = require('./refreshOwner');

const SWITCH_VAR = 'CAPESWAP_COLLECTION_VALUES_ENABLED';
const SWEEP_EVERY_MS = 24 * 60 * 60 * 1000;
const FIRST_SWEEP_DELAY_MS = 3 * 60 * 1000;

const logLine = entry => {
  console.log(`[capeswap-collection-values] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * On when the seller numbers job is on and this part was not switched off.
 */
const isEnabled = (env = process.env) =>
  sellerStatsSettings.isEnabled(env) && env[SWITCH_VAR] !== 'false';

/**
 * @param {Object} options
 * @param {Object} options.client from createIntegrationClient
 * @param {Function?} options.now () => milliseconds
 * @param {Function?} options.log
 * @returns {{ refresh: Function, sweep: Function, sellerChanged: Function }}
 */
const createCollectionValues = ({ client, now = Date.now, log = logLine }) => {
  const salesIndex = createSalesIndex(client, { now });
  const refresh = userId =>
    refreshOwner(client, userId, {
      getSales: () => salesIndex.get(),
      now: () => new Date(now()),
    });

  let sweeping = false;
  const sweep = async () => {
    if (sweeping) {
      return { busy: true };
    }
    sweeping = true;
    let owners = [];
    let updated = 0;
    let sold = 0;
    let failed = 0;
    try {
      owners = await fetchCollectionOwners(client);
      for (const ownerId of owners) {
        try {
          const result = await refresh(ownerId);
          updated += result.updated || 0;
          sold += result.sold || 0;
        } catch (e) {
          failed += 1;
        }
      }
      log({ event: 'sweep', owners: owners.length, updated, sold, failed });
      return { owners: owners.length, updated, sold, failed };
    } catch (e) {
      log({ event: 'sweep-failed', status: e?.status || null });
      return { owners: owners.length, updated, sold, failed: failed + 1 };
    } finally {
      sweeping = false;
    }
  };

  // An order of this seller moved: the sales list may be new, and an item may have sold
  const sellerChanged = async sellerId => {
    salesIndex.invalidate({ olderThanMs: 60 * 1000 });
    try {
      const result = await refresh(sellerId);
      if (result.sold > 0) {
        log({ event: 'sold', items: result.sold });
      }
      return result;
    } catch (e) {
      return null;
    }
  };

  return { refresh, sweep, sellerChanged };
};

let service = null;

/**
 * The one running service, or null while it is off. Started by startCollectionValues.
 */
const getCollectionValues = () => service;

/**
 * Start the daily sweep. Called by the seller numbers job when it starts, with its client.
 *
 * @returns {Object|null} the service, or null when off
 */
const startCollectionValues = ({ client, env = process.env }) => {
  if (!isEnabled(env) || !client) {
    return null;
  }
  service = createCollectionValues({ client });
  const firstTimer = setTimeout(() => service.sweep(), FIRST_SWEEP_DELAY_MS);
  const interval = setInterval(() => service.sweep(), SWEEP_EVERY_MS);
  firstTimer.unref?.();
  interval.unref?.();
  logLine({ event: 'on', sweepEveryHours: SWEEP_EVERY_MS / 3600000 });
  return service;
};

module.exports = {
  SWITCH_VAR,
  isEnabled,
  createCollectionValues,
  getCollectionValues,
  startCollectionValues,
};
