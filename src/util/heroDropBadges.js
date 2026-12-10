import configHeroDrop from '../config/configHeroDrop';
import configCapeSwapTrust from '../config/configCapeSwapTrust';

/**
 * HeroDrop: the Trusted Seller badge.
 *
 * Who is a trusted seller is read from one place only: the user's "metadata", which the
 * marketplace owner sets in Sharetribe Console. A user cannot write their own metadata, so
 * nobody can give themselves the badge from the browser.
 *
 * Which drawing the badge shows is the seller's own choice ("Badge style" on their profile).
 */

// The user field the owner sets in Console (Build > Users > User fields), and its value
export const SELLER_STATUS_KEY = 'sellerStatus';
export const SELLER_STATUS_TRUSTED = 'trusted-seller';

// The user field the seller fills in themselves
export const BADGE_STYLE_KEY = 'badgeStyle';

// The six drawings in src/assets/badges/
export const BADGE_DRAWINGS = ['cape', 'jet', 'ace', 'bot', 'spark', 'ninja'];
export const DEFAULT_BADGE_DRAWING = 'cape';

/**
 * Did the owner mark this user as a trusted seller?
 *
 * @param {Object?} user a user, as Sharetribe sends it
 * @returns {boolean} true for a trusted seller. Never for a banned or deleted user.
 */
export const isTrustedSeller = user => {
  // Trust rebuild 3-1 (owner's decision 8, approved 2026-12-10): the "Trusted Seller after 10
  // sales" badge is replaced by the seller badges. With the switch on, nobody shows it.
  if (configCapeSwapTrust.switches?.retireTrustedSeller === true) {
    return false;
  }
  const { banned, deleted, profile } = user?.attributes || {};
  return !banned && !deleted && profile?.metadata?.[SELLER_STATUS_KEY] === SELLER_STATUS_TRUSTED;
};

/**
 * Which of the six drawings this user's badge shows.
 *
 * @param {Object?} user a user, as Sharetribe sends it
 * @param {Object?} table badge style => drawing. Defaults to the table in configHeroDrop.js
 * @returns {string} one of BADGE_DRAWINGS. The cape for an unknown or empty badge style.
 */
export const getBadgeDrawing = (user, table = configHeroDrop.badgeDrawings) => {
  const style = user?.attributes?.profile?.publicData?.[BADGE_STYLE_KEY];
  const isKnownStyle =
    typeof style === 'string' && !!table && Object.prototype.hasOwnProperty.call(table, style);
  const drawing = isKnownStyle ? table[style] : null;
  return BADGE_DRAWINGS.includes(drawing) ? drawing : DEFAULT_BADGE_DRAWING;
};
