/**
 * CapeSwap Family Mode (10): a visitor's choice to hide mature listings.
 *
 * A listing counts as mature when its seller said so (publicData.mature) or when the CapeSwap
 * team is looking at it or agreed it is (metadata.matureFlag 'pending' or 'confirmed', set by
 * the server's check and /admin/review).
 *
 * The choice is kept in this browser (localStorage) and, for a signed-in member, in their
 * account (privateData.familyMode), so it follows them to other devices. It is off by default.
 *
 * While it is on, <html> carries the class "capeswapFamilyMode". A tiny script in
 * server/renderer.js puts it there before the page is drawn, so a mature listing never shows
 * for a moment: listing cards and pages mark mature listings with data-capeswap-mature, and
 * src/styles/capeswapFamilyMode.css hides them under that class. Once the page runs, the lists
 * also leave them out.
 */
import { useSelector } from 'react-redux';
import { useFirst } from './capeswapFirsts';

// The names must stay the same as in server/renderer.js (capeswapFamilyModeScript)
export const FAMILY_MODE_STORAGE_KEY = 'capeswapFamilyMode';
export const FAMILY_MODE_CLASS = 'capeswapFamilyMode';
export const MATURE_ATTRIBUTE = 'data-capeswap-mature';

// The review states that hide a listing: waiting for the team, or the team agreed
const HIDDEN_FLAGS = ['pending', 'confirmed'];

/**
 * Is this listing hidden while Family Mode is on?
 *
 * @param {Object} listing a listing with its attributes
 * @returns {boolean}
 */
export const isHiddenByFamilyMode = listing => {
  const attributes = listing?.attributes || {};
  return (
    attributes.publicData?.mature === true || HIDDEN_FLAGS.includes(attributes.metadata?.matureFlag)
  );
};

/**
 * The choice saved in this browser. Off when the browser keeps nothing (private windows).
 *
 * @returns {boolean}
 */
export const readStoredFamilyMode = () => {
  try {
    return window.localStorage.getItem(FAMILY_MODE_STORAGE_KEY) === 'on';
  } catch (e) {
    return false;
  }
};

/**
 * Save the choice in this browser.
 *
 * @param {boolean} on
 */
export const storeFamilyMode = on => {
  try {
    if (on) {
      window.localStorage.setItem(FAMILY_MODE_STORAGE_KEY, 'on');
    } else {
      window.localStorage.removeItem(FAMILY_MODE_STORAGE_KEY);
    }
  } catch (e) {
    // A browser that keeps nothing: the choice lasts until the page is closed
  }
};

// User friction #15: a choice made in this browser that the account does not have yet (made
// while signed out, or its save failed). It wins over the account until it is saved there.
const UNSAVED_KEY = 'capeswapFamilyMode.unsaved';

/**
 * Was the choice in this browser made after the account last heard of it?
 *
 * @returns {boolean}
 */
export const isFamilyModeUnsaved = () => {
  try {
    return window.localStorage.getItem(UNSAVED_KEY) === '1';
  } catch (e) {
    return false;
  }
};

/**
 * Note that the account doesn't have this browser's choice yet, or that it has it now.
 *
 * @param {boolean} unsaved
 */
export const markFamilyModeUnsaved = unsaved => {
  try {
    if (unsaved) {
      window.localStorage.setItem(UNSAVED_KEY, '1');
    } else {
      window.localStorage.removeItem(UNSAVED_KEY);
    }
  } catch (e) {
    // ignore
  }
};

/**
 * Put the class on <html>, or take it off.
 *
 * @param {boolean} on
 */
export const applyFamilyModeClass = on => {
  if (typeof document === 'undefined' || !document.documentElement) {
    return;
  }
  document.documentElement.classList.toggle(FAMILY_MODE_CLASS, !!on);
};

/**
 * The choice saved in a member's account: true, false, or null when they never chose.
 *
 * @param {Object} currentUser
 * @returns {boolean|null}
 */
export const accountFamilyMode = currentUser => {
  const value = currentUser?.attributes?.profile?.privateData?.familyMode;
  return typeof value === 'boolean' ? value : null;
};

/**
 * React hook: is Family Mode on for this visitor right now? (The feature's switch is on and the
 * visitor turned it on.)
 *
 * @returns {boolean}
 */
export const useFamilyMode = () => {
  const featureOn = useFirst('familyMode');
  const chosen = useSelector(state => !!state?.capeswapFirsts?.familyMode);
  return featureOn && chosen;
};

/**
 * The listings without the ones Family Mode hides. The same array while it is off.
 *
 * @param {Array<Object>} listings
 * @param {boolean} familyMode
 * @returns {Array<Object>}
 */
export const withoutFamilyHidden = (listings, familyMode) =>
  familyMode && Array.isArray(listings) ? listings.filter(l => !isHiddenByFamilyMode(l)) : listings;

/**
 * The attribute that lets the style file hide a mature listing before the page runs.
 *
 * @param {Object} listing
 * @param {boolean} featureOn the Family Mode switch (useFirst('familyMode'))
 * @returns {Object} { 'data-capeswap-mature': 'true' } or {}
 */
export const familyModeAttributes = (listing, featureOn) =>
  featureOn && isHiddenByFamilyMode(listing) ? { [MATURE_ATTRIBUTE]: 'true' } : {};

/**
 * React hook: the attribute for a listing card. A seller's own listings are never marked, so
 * they always see them.
 *
 * @param {Object} listing with its author, when loaded
 * @returns {Object} { 'data-capeswap-mature': 'true' } or {}
 */
export const useFamilyModeMark = listing => {
  const featureOn = useFirst('familyMode');
  const ownId = useSelector(state => state?.user?.currentUser?.id?.uuid || null);
  const authorId = listing?.author?.id?.uuid || null;
  const isOwn = !!ownId && ownId === authorId;
  return familyModeAttributes(listing, featureOn && !isOwn);
};
