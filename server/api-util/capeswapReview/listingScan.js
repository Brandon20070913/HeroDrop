/**
 * CapeSwap: read many listings with the Integration API, page by page.
 *
 * At launch the whole marketplace is a few hundred listings, so reading them all is quick.
 * Once there are thousands, the jobs that read everything (the review list, the reused photo
 * catcher, the shared "what's in the box" lists) should move to a small database instead.
 */
const PER_PAGE = 100;
const MAX_PAGES = 50;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

/**
 * @param {Object} client from createIntegrationClient
 * @param {Object} query e.g. { states: 'published,closed', include: 'images,author' }
 * @param {Object?} options { maxPages }
 * @returns {Promise<{ data: Array, included: Array }>}
 */
const scanListings = async (client, query = {}, { maxPages = MAX_PAGES } = {}) => {
  const data = [];
  const included = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const res = await client.get('listings/query', { ...query, perPage: PER_PAGE, page });
    (res?.data || []).forEach(l => data.push(l));
    (res?.included || []).forEach(r => included.push(r));
    const totalPages = res?.meta?.totalPages || 1;
    if (page >= Math.min(totalPages, res?.meta?.paginationLimit || totalPages)) {
      break;
    }
  }
  return { data, included };
};

/**
 * A lookup of included resources: type/id => resource
 */
const includedLookup = included => {
  const map = new Map();
  (included || []).forEach(r => map.set(`${r.type}/${idOf(r.id)}`, r));
  return map;
};

const imagesOf = (listing, lookup, variant) =>
  (listing?.relationships?.images?.data || [])
    .map(ref => lookup.get(`image/${idOf(ref.id)}`))
    .filter(Boolean)
    .map(img => ({
      id: idOf(img.id),
      url:
        img.attributes?.variants?.[variant]?.url ||
        Object.values(img.attributes?.variants || {})[0]?.url ||
        null,
    }));

module.exports = { scanListings, includedLookup, imagesOf, idOf, PER_PAGE };
