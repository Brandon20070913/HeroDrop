/**
 * CapeSwap search counts (fix #3): POST /api/capeswap/search-counts
 * Body: { items: [{ id, query }] }, at most 300 searches.
 * Answer: { ok: true, counts: { [id]: number | null } }. null: not counted yet (it will be soon).
 * Anyone may ask (the menus show to visitors); it only counts public listings, and each search
 * is asked of Sharetribe at most once an hour (api-util/capeswapSearchCounts).
 */
const { searchCounts, MAX_ITEMS } = require('../api-util/capeswapSearchCounts');

const MAX_ID_LENGTH = 500;

const counts = (req, res) => {
  const items = req.body?.items;
  if (
    !Array.isArray(items) ||
    items.length === 0 ||
    items.length > MAX_ITEMS ||
    items.some(item => typeof item?.id !== 'string' || item.id.length > MAX_ID_LENGTH)
  ) {
    return res.status(400).json({ ok: false, error: 'bad-request' });
  }
  return res
    .status(200)
    .set('Cache-Control', 'no-store')
    .json({ ok: true, counts: searchCounts().countsFor(items) });
};

module.exports = { counts };
