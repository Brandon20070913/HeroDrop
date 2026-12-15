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

const hasOwn = (table, key) =>
  typeof key === 'string' && !!table && Object.prototype.hasOwnProperty.call(table, key);

/**
 * The badge styles a member can pick, in order (the Console options' IDs, from the table in
 * configHeroDrop.js). The first is the default.
 *
 * @param {Object?} table badge style => drawing
 * @returns {Array<string>}
 */
export const badgeStylesOf = (table = configHeroDrop.badgeDrawings) =>
  table ? Object.keys(table).filter(style => BADGE_DRAWINGS.includes(table[style])) : [];

/**
 * Which drawing a badge style shows. The default drawing for a style that is not in the table.
 *
 * @param {string?} style a badge style ID
 * @param {Object?} table badge style => drawing
 * @returns {string} one of BADGE_DRAWINGS
 */
export const badgeDrawingOfStyle = (style, table = configHeroDrop.badgeDrawings) => {
  const drawing = hasOwn(table, style) ? table[style] : null;
  return BADGE_DRAWINGS.includes(drawing) ? drawing : DEFAULT_BADGE_DRAWING;
};

/**
 * This user's badge style: the one they saved when it is one of today's styles, otherwise the
 * first style (an old option, or none yet). What they saved is never changed here.
 *
 * @param {Object?} user a user, as Sharetribe sends it
 * @param {Object?} table badge style => drawing
 * @returns {string|null} a badge style ID, or null when there are no styles
 */
export const getBadgeStyle = (user, table = configHeroDrop.badgeDrawings) => {
  const styles = badgeStylesOf(table);
  const saved = user?.attributes?.profile?.publicData?.[BADGE_STYLE_KEY];
  return styles.includes(saved) ? saved : styles[0] || null;
};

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
 * @returns {string} one of BADGE_DRAWINGS: the drawing of getBadgeStyle (the first style's for an
 *   unknown or empty badge style)
 */
export const getBadgeDrawing = (user, table = configHeroDrop.badgeDrawings) =>
  badgeDrawingOfStyle(getBadgeStyle(user, table), table);
