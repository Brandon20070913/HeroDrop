/**
 * CapeSwap Ships to my country (22 features, 12), in the browser: which country a visitor's
 * orders go to, and which listings are hidden from them because they don't ship there.
 *
 * The country comes from, in this order:
 *  1. what the visitor picked themself ("Change country"), saved in this browser and, for a
 *     signed-in member, in their account
 *  2. the country of the address a signed-in member last shipped an order to
 *  3. a guess from the browser (its time zone, then its language)
 * Until the page runs in the browser nothing is known, and nothing is hidden: the server
 * draws every page the same for everyone.
 *
 * The rules themselves (which choice covers which country) are in capeswapShipsToCore.js.
 */
import { useSelector } from 'react-redux';

import getCountryCodes from '../translations/countryCodes';
import { setBuyerCountry } from '../ducks/capeswapFeatures22.duck';
import { useFeature22 } from './capeswapFeatures22';
import { useLaunchBasic } from './capeswapLaunchBasics';
import {
  guessCountry,
  isCountryCode,
  isInternational,
  shipsToCountry,
  shipsToOf,
} from './capeswapShipsToCore';

export const SHIP_COUNTRY_STORAGE_KEY = 'capeswap.shipCountry';
// The key in a member's private data
export const SHIP_COUNTRY_PROFILE_KEY = 'capeswapShipCountry';

const readSavedCountry = () => {
  try {
    const saved = window.localStorage.getItem(SHIP_COUNTRY_STORAGE_KEY);
    return isCountryCode(saved) ? saved : null;
  } catch (e) {
    return null;
  }
};

const storeCountry = country => {
  try {
    window.localStorage.setItem(SHIP_COUNTRY_STORAGE_KEY, country);
  } catch (e) {
    // A private window keeps nothing: the choice lasts until the page is closed
  }
};

const browserGuess = () => {
  try {
    return guessCountry({
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      languages: window.navigator.languages || [window.navigator.language],
    });
  } catch (e) {
    return null;
  }
};

/**
 * Works out the visitor's country. Browser only.
 *
 * @param {Object?} currentUser
 * @returns {{ country: string, source: 'picked'|'address'|'browser' }|null}
 */
export const detectBuyerCountry = currentUser => {
  const picked = readSavedCountry();
  if (picked) {
    return { country: picked, source: 'picked' };
  }
  const fromAccount = currentUser?.attributes?.profile?.privateData?.[SHIP_COUNTRY_PROFILE_KEY];
  if (isCountryCode(fromAccount)) {
    return { country: fromAccount, source: 'address' };
  }
  const guessed = browserGuess();
  return guessed ? { country: guessed, source: 'browser' } : null;
};

/**
 * Run once the page is in the browser, and again when someone signs in.
 */
export const loadBuyerCountry = currentUser => dispatch => {
  if (typeof window === 'undefined') {
    return;
  }
  dispatch(setBuyerCountry(detectBuyerCountry(currentUser)));
};

/**
 * The visitor picked a country, or an order was shipped to one. Saved in this browser at once,
 * and in the account of a signed-in member (a failed save there only means other devices
 * don't follow).
 *
 * @param {string} country a two-letter code
 * @param {'picked'|'address'} source
 * @returns {Promise<void>}
 */
export const chooseBuyerCountry = (country, source = 'picked') => (dispatch, getState, sdk) => {
  if (!isCountryCode(country)) {
    return Promise.resolve();
  }
  if (source === 'picked') {
    storeCountry(country);
  }
  // An address never replaces what the visitor picked themself
  const picked = source === 'address' ? readSavedCountry() : null;
  if (!picked) {
    dispatch(setBuyerCountry({ country, source }));
  }
  const signedIn = !!getState()?.user?.currentUser?.id;
  if (!signedIn || !sdk?.currentUser?.updateProfile) {
    return Promise.resolve();
  }
  return sdk.currentUser
    .updateProfile({ privateData: { [SHIP_COUNTRY_PROFILE_KEY]: country } })
    .then(() => undefined)
    .catch(() => undefined);
};

/**
 * React hook: the visitor's country, or null while it isn't known or the feature is off.
 *
 * @returns {{ country: string, source: string }|null}
 */
export const useBuyerCountry = () => {
  const isOn = useFeature22('shipsTo');
  const buyerCountry = useSelector(state => state?.capeswapFeatures22?.buyerCountry || null);
  return isOn ? buyerCountry : null;
};

/**
 * Is this listing hidden from a buyer in that country? Never a seller's own listing.
 *
 * @param {Object} listing with attributes.publicData, and its author when loaded
 * @param {string?} country
 * @param {string?} ownUserId
 * @returns {boolean}
 */
export const isHiddenForCountry = (listing, country, ownUserId) => {
  if (!isInternational(country)) {
    return false;
  }
  const authorId = listing?.author?.id?.uuid || null;
  if (ownUserId && authorId === ownUserId) {
    return false;
  }
  return !shipsToCountry(shipsToOf(listing?.attributes?.publicData), country);
};

/**
 * React hook for lists of listings: (listing) => true when it doesn't ship to this visitor.
 *
 * @returns {Function}
 */
export const useShipsToHides = () => {
  const buyerCountry = useBuyerCountry();
  const ownUserId = useSelector(state => state?.user?.currentUser?.id?.uuid || null);
  const country = buyerCountry?.country || null;
  return listing => isHiddenForCountry(listing, country, ownUserId);
};

/**
 * CapeSwap launch basics, Build 1: the words "Ships to: United States only" (or the seller's
 * choice) for a listing that offers shipping. Null for a pickup-only listing.
 *
 * @param {Object?} publicData the listing's public data
 * @param {Object} intl
 * @returns {string|null}
 */
export const shipsToLineOf = (publicData, intl) => {
  if (!publicData?.shippingEnabled) {
    return null;
  }
  const choice = intl.formatMessage({ id: `HeroDrop.shipsTo.option.${shipsToOf(publicData)}` });
  return intl.formatMessage({ id: 'HeroDrop.shipsTo.line' }, { choice });
};

/**
 * React hook: is the "Ships to: ..." line shown? Only while Build 1 (configLaunchBasics.js,
 * usOnly) and Ships to my country (configFeatures22.js, shipsTo) are both on: without the
 * second, sellers have no choice to show.
 *
 * @returns {boolean}
 */
export const useShipsToLineOn = () => {
  const launchOn = useLaunchBasic('usOnly');
  const shipsToOn = useFeature22('shipsTo');
  return launchOn && shipsToOn;
};

/**
 * The name of a country in the site's language ("Canada"), or the code when it isn't listed.
 */
export const countryName = (code, locale) =>
  getCountryCodes(locale).find(c => c.code === code)?.name || code || '';
