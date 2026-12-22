/**
 * CapeSwap search filters (RR-12): POST /api/capeswap/filter-counts
 * Body: { groups: [{ key: 'universe', options: ['marvel', ...], query: {...} }] }, where query is
 * the search without that filter.
 * Answer: { ok: true, counts: [{ marvel: 3, ... }] }, in the order of the groups. null for a
 * count that isn't known now.
 * Anyone may ask: it only counts public listings, and it keeps the answers for 5 minutes
 * (api-util/capeswapFilterCounts).
 */
const { cleanGroups, filterCounts } = require('../api-util/capeswapFilterCounts');

const counts = async (req, res) => {
  const groups = cleanGroups(req.body?.groups);
  if (!groups) {
    return res.status(400).json({ ok: false, error: 'bad-request' });
  }
  const found = await filterCounts().countsFor(groups);
  return res
    .status(200)
    .set('Cache-Control', 'no-store')
    .json({ ok: true, counts: found });
};

module.exports = { counts };
