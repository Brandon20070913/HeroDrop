/**
 * CapeSwap launch basics, Build 1: set every existing listing to "Ships to: United States
 * only". Used once, by server/scripts/capeswapShipsToUsOnly.js.
 *
 * A listing needs a change when it ships anywhere outside the United States today:
 * - its seller picked "United States and Canada" or "Worldwide", or
 * - it has no choice yet, but its older Console answer "Ships internationally" is yes (that
 *   counts as Worldwide, see src/util/capeswapShipsToCore.js).
 * The change writes the same two keys the sell form writes for "United States only"
 * (src/components/CapeSwapShipsTo/ShipsToField.js, shipsToUpdate). Nothing else on the
 * listing changes. Sellers can open a listing up again on its Delivery step.
 *
 * Collection items (never for sale) are left alone.
 */
const {
  SHIPS_TO_US_ONLY,
  SHIPS_TO_US_CANADA,
  SHIPS_TO_WORLDWIDE,
  storedShipsToOf,
} = require('../../../src/util/capeswapShipsToCore');

const COLLECTION_LISTING_TYPE = 'capeswap-collection';
const STATES = 'draft,pendingApproval,published,closed';
const US_ONLY_UPDATE = { shipsTo: SHIPS_TO_US_ONLY, shipsInternationally: 'no' };

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const isOlderYes = value => value === true || value === 'yes' || value === 'true';

/**
 * Which listings change, and the counts to show before anything is written.
 *
 * @param {Array<Object>} listings as listings/query returns them (data)
 * @returns {{ ids: Array<string>, counts: Object }}
 */
const planUsOnly = listings => {
  const counts = {
    read: 0,
    collectionItems: 0,
    alreadyUsOnly: 0,
    usCanada: 0,
    worldwide: 0,
    olderYes: 0,
  };
  const ids = [];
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
    const current = storedShipsToOf(publicData);
    const hasChoice = typeof publicData.shipsTo === 'string' && publicData.shipsTo !== '';
    if (current === SHIPS_TO_US_CANADA) {
      counts.usCanada += 1;
    } else if (current === SHIPS_TO_WORLDWIDE && hasChoice) {
      counts.worldwide += 1;
    } else if (current === SHIPS_TO_WORLDWIDE || isOlderYes(publicData.shipsInternationally)) {
      // No choice yet and an older "yes", or "United States only" with an older "yes" left
      // over: the older answer is set to "no" too, so nothing reads it as international
      counts.olderYes += 1;
    } else {
      counts.alreadyUsOnly += 1;
      return;
    }
    ids.push(id);
  });
  return { ids, counts };
};

/**
 * Writes "United States only" on each listing. The client keeps Sharetribe's pace itself.
 *
 * @param {Object} client from createIntegrationClient
 * @param {Array<string>} ids
 * @returns {Promise<{ updated: number, failed: number }>}
 */
const applyUsOnly = async (client, ids) => {
  let updated = 0;
  let failed = 0;
  for (const id of ids) {
    try {
      await client.post('listings/update', { id, publicData: US_ONLY_UPDATE });
      updated += 1;
    } catch (e) {
      failed += 1;
    }
  }
  return { updated, failed };
};

module.exports = { STATES, US_ONLY_UPDATE, planUsOnly, applyUsOnly };
