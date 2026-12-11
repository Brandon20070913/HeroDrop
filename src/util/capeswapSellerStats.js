/**
 * CapeSwap: the seller numbers as the website shows them (stats line on the profile, the seller
 * box on the item page). The numbers are counted on the server and saved in the user's metadata
 * (server/api-util/capeswapSellerStats). A user can read their metadata but never change it.
 *
 * The rules themselves are in capeswapSellerStatsCore.js, shared with the server.
 */
import * as core from './capeswapSellerStatsCore';
import { isTrustedSeller } from './heroDropBadges';
import { areStarsRetired, savedSellerTrustOf } from './capeswapSellerTrust';
import { REVIEW_TYPE_OF_PROVIDER } from './types';

export const {
  SALES_FOR_TRUSTED_BADGE,
  QUALIFYING_SALE_MIN_CENTS,
  SHIP_TIME_MIN_ORDERS,
  METADATA_KEYS,
  averageRating,
  sellerRatingFromReviews,
  shipDaysToShow,
} = core;

const metadataOf = user => user?.attributes?.profile?.metadata || {};

const isRating = r =>
  Number.isFinite(r?.average) &&
  r.average >= 1 &&
  r.average <= 5 &&
  Number.isInteger(r?.count) &&
  r.count > 0;

/**
 * The seller's successful sales as counted by the server, or null when the server has not
 * counted them yet.
 *
 * @param {Object?} user
 * @returns {number|null}
 */
export const successfulSalesOf = user => {
  const n = metadataOf(user)[METADATA_KEYS.successfulSales];
  return Number.isInteger(n) && n >= 0 ? n : null;
};

/**
 * The seller's qualifying sales (fix #36: completed, $20 or more, each buyer once, not sent to
 * the seller's own address) as counted by the server, or null when not counted yet.
 *
 * @param {Object?} user
 * @returns {number|null}
 */
export const qualifyingSalesOf = user => {
  const n = metadataOf(user)[METADATA_KEYS.qualifyingSales];
  return Number.isInteger(n) && n >= 0 ? n : null;
};

/**
 * The seller's rating. The server's count wins. Without it (the job is not set up yet), the
 * rating is worked out from the reviews the page already loaded.
 *
 * @param {Object?} user
 * @param {Array<Object>?} reviews the user's public reviews, when the page has them
 * @returns {{average: number, count: number}|null} null: "No ratings yet"
 */
export const sellerRatingOf = (user, reviews) => {
  const saved = metadataOf(user)[METADATA_KEYS.sellerRating];
  if (isRating(saved)) {
    return { average: Math.round(saved.average * 10) / 10, count: saved.count };
  }
  if (Array.isArray(reviews)) {
    return sellerRatingFromReviews(
      reviews.filter(r => r?.attributes?.type === REVIEW_TYPE_OF_PROVIDER)
    );
  }
  return null;
};

/**
 * Does the page still need to load the seller's reviews to know the rating?
 */
export const needsReviewsForRating = user =>
  !isRating(metadataOf(user)[METADATA_KEYS.sellerRating]);

/**
 * "N" in "Ships in about N days", or null (fewer than 3 shipped orders, or not counted yet).
 */
export const shipDaysOf = user => shipDaysToShow(metadataOf(user)[METADATA_KEYS.shipDays]);

/**
 * Where the seller stands with the Trusted Seller badge.
 *
 * @param {Object?} user
 * @returns {{earned: boolean, sales: number|null, needed: number}} sales: qualifying sales
 */
export const badgeProgressOf = user => ({
  earned: isTrustedSeller(user),
  sales: qualifyingSalesOf(user),
  needed: SALES_FOR_TRUSTED_BADGE,
});

/**
 * The parts of the stats line under the bio, in order. A part that does not apply is left out:
 * no badge, no ratings yet, nothing for sale, an empty collection, no sales, or fewer than 3
 * shipped orders.
 *
 * @param {Object} params
 * @param {Object} params.user
 * @param {Array<Object>?} params.reviews
 * @param {number?} params.forSaleCount
 * @param {number?} params.collectionCount
 * @returns {Array<{id: string, values: Object}>} a text key and its values for each part
 */
export const statsLineParts = ({ user, reviews, forSaleCount, collectionCount }) => {
  const parts = [];
  if (isTrustedSeller(user)) {
    parts.push({ id: 'HeroDrop.profile.stats.trusted', values: {} });
  }
  const rating = areStarsRetired() ? null : sellerRatingOf(user, reviews);
  const positive = areStarsRetired() ? savedSellerTrustOf(user)?.positivePercent : null;
  if (areStarsRetired()) {
    // Trust rebuild 3-1: "96% positive" from the server job, in place of stars
    if (positive != null) {
      parts.push({ id: 'HeroDrop.profile.stats.positive', values: { percent: positive } });
    }
  } else if (rating) {
    parts.push({
      id: 'HeroDrop.profile.stats.rating',
      values: { average: rating.average.toFixed(1), count: rating.count },
    });
  } else {
    parts.push({ id: 'HeroDrop.profile.stats.noRatings', values: {} });
  }
  if (forSaleCount > 0) {
    parts.push({ id: 'HeroDrop.profile.stats.forSale', values: { count: forSaleCount } });
  }
  if (collectionCount > 0) {
    parts.push({ id: 'HeroDrop.profile.stats.collection', values: { count: collectionCount } });
  }
  const sales = successfulSalesOf(user);
  if (sales > 0) {
    parts.push({ id: 'HeroDrop.profile.stats.sales', values: { count: sales } });
  }
  const shipDays = shipDaysOf(user);
  if (shipDays) {
    parts.push({ id: 'HeroDrop.profile.stats.ships', values: { days: shipDays } });
  }
  return parts;
};
