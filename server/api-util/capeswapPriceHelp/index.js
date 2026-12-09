/**
 * CapeSwap price help (fix #37): CapeSwap sales of an item, found by its item number.
 *
 * With the Integration API (the client the site already has, no new package):
 *   1. listings/query with pub_itemNumber: every listing of that item, any seller, any state
 *      but drafts (the newest MAX_LISTINGS of them),
 *   2. transactions/query with listingId for each: the completed sales and their prices.
 * Sharetribe allows about one read a second, so a first look can take some seconds. The answer
 * for an item number is kept for CACHE_HOURS and shared by every seller.
 */
const { getIntegrationClient } = require('../capeswapIntegration');
const { salePriceCentsOf, summarizeSales } = require('./core');

const MAX_LISTINGS = 10;
const CACHE_HOURS = 6;
const MAX_CACHED = 500;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

/**
 * @param {Object?} options
 * @param {Function?} options.getClient () => Integration API client or null
 * @param {Function?} options.now () => milliseconds
 */
const createPriceHelp = (options = {}) => {
  const { getClient = getIntegrationClient, now = () => Date.now() } = options;
  const saved = new Map();
  const running = new Map();

  const look = async (client, itemNumber) => {
    const listingsRes = await client.get('listings/query', {
      pub_itemNumber: itemNumber,
      perPage: 50,
    });
    const listings = (listingsRes?.data || [])
      .filter(l => l?.attributes?.state !== 'draft' && !l?.attributes?.deleted)
      .slice(0, MAX_LISTINGS);
    const prices = [];
    for (const listing of listings) {
      const txRes = await client.get('transactions/query', {
        listingId: idOf(listing.id),
        perPage: 100,
      });
      (txRes?.data || []).forEach(tx => {
        const cents = salePriceCentsOf(tx);
        if (cents) {
          prices.push(cents);
        }
      });
    }
    return summarizeSales(prices);
  };

  /**
   * CapeSwap sales of the item with this number, or null when they can't be read (no
   * Integration API keys, or Sharetribe failed).
   *
   * @param {string} itemNumber
   * @returns {Promise<{count, lowCents?, highCents?, middleCents?}|null>}
   */
  const salesFor = async itemNumber => {
    const key = `${itemNumber || ''}`.trim();
    const client = getClient();
    if (!key || !client) {
      return null;
    }
    const hit = saved.get(key);
    if (hit && now() - hit.at < CACHE_HOURS * 3600 * 1000) {
      return hit.value;
    }
    if (!running.has(key)) {
      running.set(
        key,
        look(client, key)
          .then(value => {
            if (saved.size >= MAX_CACHED) {
              saved.delete(saved.keys().next().value);
            }
            saved.set(key, { at: now(), value });
            return value;
          })
          .catch(() => null)
          .finally(() => running.delete(key))
      );
    }
    return running.get(key);
  };

  return { salesFor };
};

let shared = null;
const priceHelp = () => {
  if (!shared) {
    shared = createPriceHelp();
  }
  return shared;
};

module.exports = { createPriceHelp, priceHelp, MAX_LISTINGS, CACHE_HOURS };
