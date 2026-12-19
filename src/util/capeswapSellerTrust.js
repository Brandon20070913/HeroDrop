/**
 * CapeSwap trust rebuild (3-1, 3-2, 3-4, 1-5): read a seller's saved numbers and badges.
 *
 * The server job (server/api-util/capeswapSellerStats) works them out and saves them in the
 * seller's metadata as "sellerTrust". Sellers can't write metadata, so pages only ever read
 * what the server saved here. Nothing is worked out in the browser.
 */
import configCapeSwapTrust from '../config/configCapeSwapTrust';

const SELLER_TRUST_KEY = 'sellerTrust';

export const isSellerBadgesOn = () => configCapeSwapTrust.switches?.sellerBadges === true;

// Trust rebuild 3-1 (owner's decision 8): star ratings are no longer shown for sellers
export const areStarsRetired = () => configCapeSwapTrust.switches?.retireStars === true;

// 6-1 The badge guide page at /badges
export const isBadgeGuideOn = () => configCapeSwapTrust.switches?.badgeGuide === true;

// 1-5 The seller card on the listing page
export const isSellerCardOn = () => configCapeSwapTrust.switches?.sellerCard === true;

// 3-1 The seller profile in the mockup's order
export const isSellerProfileLayoutOn = () =>
  configCapeSwapTrust.switches?.sellerProfileLayout === true;

const numberOrNull = value => (Number.isFinite(value) ? value : null);
const countOf = value => (Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0);

const badgeOf = saved => ({
  earned: saved?.earned === true,
  have: numberOrNull(saved?.have),
  need: numberOrNull(saved?.need),
  note: typeof saved?.note === 'string' ? saved.note : null,
});

/**
 * The seller's saved numbers and badges, in the config's badge order.
 *
 * @param {Object?} user a user (or current user) with attributes.profile.metadata
 * @returns {Object|null} { sales, positivePercent, positiveOf, reviewCount, shipDays, shipOrders, claims90,
 *   late90, newSeller, badges: [{ id, earned, have, need, note }], earnedCount } or null when nothing is
 *   saved yet (or the switch is off)
 */
export const savedSellerTrustOf = user => {
  const saved = user?.attributes?.profile?.metadata?.[SELLER_TRUST_KEY];
  if (!isSellerBadgesOn() || !saved || typeof saved !== 'object') {
    return null;
  }
  const order = configCapeSwapTrust.sellerBadges?.order || [];
  const badges = order.map(id => ({ id, ...badgeOf(saved.badges?.[id]) }));
  const sales = countOf(saved.sales);
  return {
    sales,
    positivePercent: numberOrNull(saved.positivePercent),
    positiveOf: countOf(saved.positiveOf),
    reviewCount: countOf(saved.reviewCount),
    shipDays: numberOrNull(saved.shipDays),
    // How many shipped orders the days to ship come from (null in data saved before it existed)
    shipOrders: Number.isFinite(saved.shipOrders)
      ? Math.max(0, Math.floor(saved.shipOrders))
      : null,
    claims90: countOf(saved.claims90),
    // Seller reliability, Build 1: late orders in the last 90 days (null until counted)
    late90: Number.isFinite(saved.late90) && saved.late90 >= 0 ? Math.floor(saved.late90) : null,
    newSeller:
      typeof saved.newSeller === 'boolean'
        ? saved.newSeller
        : sales < (configCapeSwapTrust.sellerBadges?.newSellerUntilSales || 5),
    badges,
    earnedCount: badges.filter(b => b.earned).length,
  };
};
