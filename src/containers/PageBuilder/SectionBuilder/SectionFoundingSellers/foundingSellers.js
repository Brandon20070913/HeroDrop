import { denormalisedResponseEntities } from '../../../../util/data';
import { isCollectionItem, validListingTypeParams } from '../../../../util/capeswapCollection';
import * as log from '../../../../util/log';

// How many of the newest live listings are looked at to find the sellers
const SAMPLE_SIZE = 100;
// With more live listings than that, this many sellers (the most active in the sample) get
// their live listings counted one by one, so every number shown is exact
const EXACT_COUNTS_FOR = 16;

// Live: published (the search only finds published listings) and not sold out
const LIVE = { minStock: 1, stockMode: 'match-undefined' };

const isActiveUser = user => {
  const { banned, deleted } = user?.attributes || {};
  return !!user?.id?.uuid && !banned && !deleted;
};

const nameOf = seller => seller?.user?.attributes?.profile?.displayName || '';

/**
 * The sellers of the given listings, each with how many of those listings are theirs.
 * Collection items (never for sale) and banned or deleted accounts are left out.
 *
 * @param {Array<Object>} listings live listings with their author joined
 * @returns {Array<{ user: Object, count: number }>} one entry for each seller
 */
export const countLiveListingsBySeller = listings => {
  const bySeller = new Map();
  (listings || []).forEach(listing => {
    const author = listing?.author;
    if (isCollectionItem(listing) || !isActiveUser(author)) {
      return;
    }
    const id = author.id.uuid;
    const entry = bySeller.get(id) || { user: author, count: 0 };
    entry.count += 1;
    bySeller.set(id, entry);
  });
  return [...bySeller.values()];
};

/**
 * The founding sellers to show: the sellers with at least `minListings` live listings, the most
 * listings first. Nobody is shown until at least `minSellers` sellers qualify.
 *
 * @param {Array<{ user: Object, count: number }>} sellers sellers with their live listing counts
 * @param {Object?} settings
 * @param {number?} settings.minListings live listings a seller needs (3)
 * @param {number?} settings.minSellers sellers needed before the strip shows (4)
 * @param {number?} settings.max the most sellers shown (8)
 * @returns {Array<{ user: Object, count: number }>} empty while too few sellers qualify
 */
export const pickFoundingSellers = (sellers, settings = {}) => {
  const { minListings = 3, minSellers = 4, max = 8 } = settings;
  const qualified = (sellers || [])
    .filter(s => s.count >= minListings)
    .sort((a, b) => b.count - a.count || nameOf(a).localeCompare(nameOf(b)));
  return qualified.length >= minSellers ? qualified.slice(0, max) : [];
};

/**
 * Finds the founding sellers, with the exact number of live listings of each. Runs in the
 * browser only (SectionFoundingSellers calls it after the page appears).
 *
 * It looks at the newest live listings (up to 100). When there are more than that, the most
 * active sellers there get their own live listings counted exactly.
 *
 * @param {Object} config the app configuration
 * @param {Object?} settings configHomeSections.foundingSellers
 * @returns {Promise<Array<{ user: Object, count: number }>>} never rejects: [] on any problem
 */
export const loadFoundingSellers = (config, settings) => (dispatch, getState, sdk) => {
  const typeParams = validListingTypeParams(config?.listing?.listingTypes);
  return Promise.resolve()
    .then(() =>
      sdk.listings.query({
        ...typeParams,
        ...LIVE,
        sort: 'createdAt',
        perPage: SAMPLE_SIZE,
        page: 1,
        include: ['author', 'author.profileImage'],
        'fields.listing': ['publicData.listingType'],
      })
    )
    .then(response => {
      const sampled = countLiveListingsBySeller(denormalisedResponseEntities(response));
      const totalPages = response?.data?.meta?.totalPages || 1;
      if (totalPages <= 1) {
        // Every live listing was in the sample: the counts are exact
        return pickFoundingSellers(sampled, settings);
      }
      const candidates = [...sampled].sort((a, b) => b.count - a.count).slice(0, EXACT_COUNTS_FOR);
      return Promise.all(
        candidates.map(seller =>
          sdk.listings
            .query({
              ...typeParams,
              ...LIVE,
              author_id: seller.user.id,
              perPage: 1,
              'fields.listing': ['publicData.listingType'],
            })
            .then(r => ({ ...seller, count: r?.data?.meta?.totalItems ?? seller.count }))
        )
      ).then(counted => pickFoundingSellers(counted, settings));
    })
    .catch(e => {
      log.error(e, 'capeswap-founding-sellers-failed', {}, { skipSentry: true });
      return [];
    });
};
