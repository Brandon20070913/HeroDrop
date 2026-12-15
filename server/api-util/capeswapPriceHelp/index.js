/**
 * CapeSwap price help (fix #37): CapeSwap sales of the same item.
 *
 * The same item is matched like recent sale prices (1-7): the same top category and the same
 * maker, line or series, item number and edition, from the seller's "What is this item?"
 * answers (itemKeyOf in src/util/capeswapRecentSalesCore.js). The item number alone is not
 * enough: two different items can share a number.
 *
 * With the Integration API (the client the site already has, no new package):
 *   1. listings/query with pub_itemNumber: the listings with that number, any seller, any state
 *      but drafts; of those, only the same item (the newest MAX_LISTINGS of them),
 *   2. transactions/query with listingId for each: the completed sales and their prices.
 * Sharetribe allows about one read a second, so a first look can take some seconds. The answer
 * for an item is kept for CACHE_HOURS and shared by every seller.
 *
 * Seller reliability Build 5 (its switch on): the same item is instead the same category,
 * cleaned-up title and item number (matchKeyOf in src/util/capeswapSaleRecordCore.js), read
 * from the record saved on each order when it sold, or for an older order from its listing as
 * it is now. Never the number alone either.
 */
const { getIntegrationClient } = require('../capeswapIntegration');
const { itemKeyOf } = require('../../../src/util/capeswapRecentSalesCore');
const { salePriceCentsOf, summarizeSales } = require('./core');
const { isSuccessfulSale } = require('../../../src/util/capeswapSellerStatsCore');
const {
  saleRecordIn,
  matchKeyOf,
  listingItemOf,
} = require('../../../src/util/capeswapSaleRecordCore');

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

  // Build 5: a sale counts only when its record (or, without one, its listing now) has the
  // same category, cleaned-up title and item number
  const priceIfSameItem = (tx, listing, matchKey) => {
    if (!isSuccessfulSale(tx)) {
      return null;
    }
    const record = saleRecordIn(tx?.attributes?.metadata);
    if (record) {
      return matchKeyOf(record) === matchKey ? record.priceCents : null;
    }
    return matchKeyOf(listingItemOf(listing)) === matchKey ? salePriceCentsOf(tx) : null;
  };

  const look = async (client, itemNumber, itemKey, matchKey) => {
    const listingsRes = await client.get('listings/query', {
      pub_itemNumber: itemNumber,
      perPage: 50,
    });
    const listings = (listingsRes?.data || [])
      .filter(l => l?.attributes?.state !== 'draft' && !l?.attributes?.deleted)
      // Build 5 checks each sale's own record instead (a listing renamed since still counts)
      .filter(l => !!matchKey || itemKeyOf(l) === itemKey)
      .slice(0, MAX_LISTINGS);
    const prices = [];
    for (const listing of listings) {
      const txRes = await client.get('transactions/query', {
        listingId: idOf(listing.id),
        perPage: 100,
      });
      (txRes?.data || []).forEach(tx => {
        const cents = matchKey ? priceIfSameItem(tx, listing, matchKey) : salePriceCentsOf(tx);
        if (cents) {
          prices.push(cents);
        }
      });
    }
    return summarizeSales(prices);
  };

  /**
   * CapeSwap sales of the same item, or null when there is nothing to match on (no item number,
   * or no "What is this item?" answers) or they can't be read (no Integration API keys, or
   * Sharetribe failed).
   *
   * @param {string} itemNumber the listing's item number, to narrow the search
   * @param {string?} itemKey the listing's item (itemKeyOf): only listings of the same item count
   * @param {Object?} options
   * @param {Object?} options.item Build 5: { category, title, itemNumber } of the seller's
   *   listing; sales must match all three (itemKey is not used). Null when one is missing.
   * @returns {Promise<{count, lowCents?, highCents?, middleCents?}|null>}
   */
  const salesFor = async (itemNumber, itemKey, options = {}) => {
    const number = `${itemNumber || ''}`.trim();
    const matchKey = options.item ? matchKeyOf(options.item) : null;
    const key = options.item
      ? matchKey && `build5#${matchKey}`
      : typeof itemKey === 'string'
      ? itemKey.trim()
      : '';
    const client = getClient();
    if (!number || !key || !client) {
      return null;
    }
    const hit = saved.get(key);
    if (hit && now() - hit.at < CACHE_HOURS * 3600 * 1000) {
      return hit.value;
    }
    if (!running.has(key)) {
      running.set(
        key,
        look(client, number, key, matchKey)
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
