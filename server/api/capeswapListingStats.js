/**
 * CapeSwap listing stats (fix #33):
 *
 *   POST /api/capeswap/listing-view  { listingId }   one view of an item page
 *        Adds 1 to that listing's views for today. Nothing about the visitor is kept. Always
 *        answers 204, so the page never waits on it.
 *   GET  /api/capeswap/listing-stats?ids=a,b,c       the hearts on the seller's own listings
 *        Answers { ok, counting, hearts: { id: n } | null, heartsAsOf }. Only listings of the
 *        signed-in seller are answered.
 *
 * Views and AI questions are saved on each listing (metadata.capeswapStats), so the seller's
 * page reads them from the listing itself. See server/api-util/capeswapListingStats.
 */
const { getSdk, handleError } = require('../api-util/sdk');
const { listingStats, isOn } = require('../api-util/capeswapListingStats');
const { UUID_PATTERN } = require('../api-util/capeswapListingStats/core');

const MAX_IDS = 100;
const OWN_PER_PAGE = 100;
const OWN_MAX_PAGES = 10;

const view = (req, res) => {
  const { listingId } = req.body || {};
  listingStats().recordView(listingId);
  res.status(204).end();
};

const ownListingIds = async sdk => {
  const ids = new Set();
  for (let page = 1; page <= OWN_MAX_PAGES; page += 1) {
    const response = await sdk.ownListings.query({
      page,
      perPage: OWN_PER_PAGE,
      'fields.listing': ['state'],
    });
    (response?.data?.data || []).forEach(l => ids.add(l.id.uuid));
    const totalPages = response?.data?.meta?.totalPages || 1;
    if (page >= totalPages) {
      break;
    }
  }
  return ids;
};

const stats = async (req, res) => {
  const asked = `${req.query?.ids || ''}`
    .split(',')
    .map(id => id.trim().toLowerCase())
    .filter(id => UUID_PATTERN.test(id))
    .slice(0, MAX_IDS);
  if (!isOn()) {
    return res.status(200).json({ ok: true, counting: false, hearts: null, heartsAsOf: null });
  }
  try {
    const sdk = getSdk(req, res);
    const own = await ownListingIds(sdk);
    const ids = asked.filter(id => own.has(id));
    const counter = listingStats();
    return res.status(200).json({
      ok: true,
      counting: true,
      hearts: counter.heartsFor(ids),
      heartsAsOf: counter.heartsAsOf(),
    });
  } catch (e) {
    if (e && (e.status === 401 || e.status === 403)) {
      return res.status(401).json({ ok: false, error: 'signed-out' });
    }
    return handleError(res, e);
  }
};

module.exports = { view, stats };
