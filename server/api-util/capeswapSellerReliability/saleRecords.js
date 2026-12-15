/**
 * CapeSwap seller reliability, Build 5: save a record of what sold on each order that completes.
 *
 * Called from the seller recount (recountSeller.js), which runs minutes after an order completes
 * (the event poller) and once a day. Only orders that completed within the seller numbers job's
 * own look-back (CAPESWAP_SELLER_STATS_LOOKBACK_HOURS, a week by default) get a record, so the
 * record shows the listing as it was when it sold. An order with a record is never written again.
 *
 * It only writes the order's metadata (capeswapSale). Nothing about the order, payouts or money
 * changes, and nothing is shown to buyers.
 */
const { isReliabilityOn } = require('./switches');
const { lookbackMs } = require('../capeswapSellerStats/settings');
const { completedAtOf } = require('../../../src/util/capeswapValueCore');
const {
  SALE_RECORD_KEY,
  saleRecordOf,
  saleRecordIn,
} = require('../../../src/util/capeswapSaleRecordCore');

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const log = entry => {
  console.log(`[capeswap-sale-records] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * @param {Object} params
 * @param {Object} params.client Integration API client
 * @param {Array<Object>} params.txs the seller's orders (transactions/query)
 * @param {number} params.now milliseconds
 * @returns {Promise<{ saved: number }|null>} null while Build 5 is off
 */
const applySaleRecords = async ({ client, txs, now, env = process.env }) => {
  if (!isReliabilityOn('saleRecords', env)) {
    return null;
  }
  const since = now - lookbackMs(env);
  const waiting = (txs || []).filter(tx => {
    const completedAt = Date.parse(completedAtOf(tx) || '');
    return (
      idOf(tx?.id) &&
      !saleRecordIn(tx?.attributes?.metadata) &&
      Number.isFinite(completedAt) &&
      completedAt >= since
    );
  });
  let saved = 0;
  for (const tx of waiting) {
    // The order with its listing, as the listing is now
    const res = await client.get('transactions/show', { id: idOf(tx.id), include: 'listing' });
    const listingId = idOf(res?.data?.relationships?.listing?.data?.id);
    const listing = (res?.included || []).find(
      r => r?.type === 'listing' && idOf(r.id) === listingId
    );
    const record = listing ? saleRecordOf(res.data, listing, now) : null;
    if (record) {
      await client.post('transactions/update_metadata', {
        id: idOf(tx.id),
        metadata: { [SALE_RECORD_KEY]: record },
      });
      saved += 1;
    }
  }
  if (saved > 0) {
    log({ event: 'saved', count: saved });
  }
  return { saved };
};

module.exports = { applySaleRecords };
