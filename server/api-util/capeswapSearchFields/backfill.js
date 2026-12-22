/**
 * CapeSwap search filters (RR-12): give the listings made before the filters their "maker" and
 * "gradeTimes10". Used by server/scripts/capeswapSearchFields.js.
 *
 * Both are read from what the seller already saved: the maker from "What is this item?"
 * (itemIdentity.brand), the grade from the grading company and grade. Nothing is guessed from a
 * title or a photo. LEGO sets are LEGO without an answer, as in the sell form. Offers need no
 * change: a listing without an answer accepts them, and the search reads it that way.
 *
 * Collection items (never for sale) are left alone.
 */
const trust = require('../../../src/config/configCapeSwapTrust');
const { gradedFactsOf, scoreNumberOf } = require('../../../src/util/capeswapGradesCore');
const {
  MAKER_KEY,
  GRADE_KEY,
  gradeTimes10Of,
  makerOf,
} = require('../../../src/util/capeswapSearchFieldsCore');

const COLLECTION_LISTING_TYPE = 'capeswap-collection';
const STATES = 'draft,pendingApproval,published,closed';

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

/**
 * The two values a listing should have.
 */
const searchFieldsOf = publicData => {
  const category = publicData?.categoryLevel1;
  const fixedBrand = trust.recentSales?.itemDetails?.[category]?.brand;
  return {
    [MAKER_KEY]: makerOf(publicData?.itemIdentity?.brand || fixedBrand, category),
    [GRADE_KEY]: gradeTimes10Of(scoreNumberOf(gradedFactsOf(publicData)?.score)),
  };
};

/**
 * Which listings change and to what, with the counts to show before anything is written.
 *
 * @param {Array<Object>} listings as listings/query returns them (data)
 * @returns {{ changes: Array<{ id: string, publicData: Object }>, counts: Object }}
 */
const planSearchFields = listings => {
  const counts = {
    read: 0,
    collectionItems: 0,
    alreadyRight: 0,
    makers: {},
    grades: 0,
    emptied: 0,
  };
  const changes = [];
  (listings || []).forEach(listing => {
    const id = idOf(listing?.id);
    if (!id) {
      return;
    }
    counts.read += 1;
    const publicData = listing?.attributes?.publicData || {};
    if (publicData.listingType === COLLECTION_LISTING_TYPE) {
      counts.collectionItems += 1;
      return;
    }
    const changed = Object.entries(searchFieldsOf(publicData)).filter(
      ([key, value]) => (publicData[key] ?? null) !== value
    );
    if (!changed.length) {
      counts.alreadyRight += 1;
      return;
    }
    changed.forEach(([key, value]) => {
      if (value === null) {
        counts.emptied += 1;
      } else if (key === MAKER_KEY) {
        counts.makers[value] = (counts.makers[value] || 0) + 1;
      } else {
        counts.grades += 1;
      }
    });
    changes.push({ id, publicData: Object.fromEntries(changed) });
  });
  return { changes, counts };
};

/**
 * Writes the changes. The client keeps Sharetribe's pace itself.
 *
 * @param {Object} client from createIntegrationClient
 * @param {Array<Object>} changes from planSearchFields
 * @returns {Promise<{ updated: number, failed: number }>}
 */
const applySearchFields = async (client, changes) => {
  let updated = 0;
  let failed = 0;
  for (const change of changes) {
    try {
      await client.post('listings/update', change);
      updated += 1;
    } catch (e) {
      failed += 1;
    }
  }
  return { updated, failed };
};

module.exports = { STATES, searchFieldsOf, planSearchFields, applySearchFields };
