/**
 * CapeSwap New seller limits (22 features, 3): until a seller has 3 completed sales they can
 * have at most 10 open listings, and none priced over $500. A "founding seller" (a flag the
 * owner sets on /admin) has no limits.
 *
 * The numbers are in src/config/configFeatures22.js. The sales count is the one the seller
 * numbers job keeps in the seller's user metadata (successfulSales), so that job has to be on
 * (CAPESWAP_SELLER_STATS_ENABLED=true): without it nobody's count ever goes up.
 *
 * limitsFor() answers what the listing form shows. The rule itself is enforced in
 * listingRules.js, on every listing that is published or edited.
 */
const configFeatures22 = require('../../../src/config/configFeatures22');
const core = require('../../../src/util/capeswapSafetyCore');

const COLLECTION_LISTING_TYPE = 'capeswap-collection';
const OPEN_STATES = 'published,pendingApproval';
const PER_PAGE = 100;
const MAX_PAGES = 3;

/**
 * How many listings a seller has open for sale right now. Items in their collection (not for
 * sale) don't count.
 *
 * @param {Object} client the Integration API client
 * @param {string} sellerId
 * @returns {Promise<number>}
 */
const countOpenListings = async (client, sellerId) => {
  let count = 0;
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('listings/query', {
      authorId: sellerId,
      states: OPEN_STATES,
      perPage: PER_PAGE,
      page,
      'fields.listing': 'state,publicData',
    });
    (res?.data || []).forEach(listing => {
      if (listing.attributes?.publicData?.listingType !== COLLECTION_LISTING_TYPE) {
        count += 1;
      }
    });
    if (page >= (res?.meta?.totalPages || 1)) {
      break;
    }
  }
  return count;
};

/**
 * What the listing form tells a seller about their limits.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {string} params.userId
 * @param {Object} params.metadata the seller's user metadata
 * @returns {Promise<Object>} { limited, founding, sales, salesNeeded, openListings, maxListings, maxPriceCents }
 */
const limitsFor = async ({ client, userId, metadata }) => {
  const limited = core.isNewSeller(metadata, configFeatures22);
  const base = {
    limited,
    founding: core.isFoundingSeller(metadata),
    sales: core.salesOf(metadata),
    salesNeeded: configFeatures22.newSellerSales,
    maxListings: configFeatures22.newSellerMaxListings,
    maxPriceCents: configFeatures22.newSellerMaxPriceCents,
    warnWithin: configFeatures22.newSellerWarnWithin,
  };
  if (!limited) {
    return base;
  }
  return { ...base, openListings: await countOpenListings(client, userId) };
};

/**
 * The owner makes someone a founding seller (no limits), or takes that away.
 */
const setFoundingSeller = async ({ client, userId, on }) => {
  let user = null;
  try {
    user = (await client.get('users/show', { id: userId }))?.data || null;
  } catch (e) {
    if (e?.status !== 404) {
      throw e;
    }
  }
  if (!user || user.attributes?.deleted) {
    return { ok: false, error: 'not-found' };
  }
  await client.post('users/update_profile', {
    id: userId,
    metadata: { [core.FOUNDING_SELLER_KEY]: on ? true : null },
  });
  return { ok: true, name: user.attributes?.profile?.displayName || '' };
};

module.exports = { countOpenListings, limitsFor, setFoundingSeller, COLLECTION_LISTING_TYPE };
