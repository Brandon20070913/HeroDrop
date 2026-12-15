/**
 * CapeSwap new 12 (3): the picked currency follows a signed-in member to their other devices
 * (user friction 15). Switch: NEW12_CURRENCY_EVERY_DEVICE_ENABLED.
 *
 * The choice is kept in this browser (as before) and in the member's account
 * (privateData.displayCurrency, which only they can read). A choice made in this browser that
 * the account doesn't have yet (picked while signed out, or its save failed) wins over the
 * account until it is saved there, the same way Family Mode works.
 *
 * Only what prices are SHOWN in changes. Prices, orders and payments stay in US dollars.
 */
import settings from '../config/configDisplayCurrency';
import { findCurrency } from './displayCurrency';
import { setCurrentUser } from '../ducks/user.duck';

export const ACCOUNT_CURRENCY_KEY = 'displayCurrency';
const unsavedKey = () => `${settings.storageKey}.unsaved`;

/**
 * The currency kept in the member's account, or null when there is none (or not a usable one).
 *
 * @param {Object?} currentUser
 * @returns {string|null}
 */
export const accountCurrency = currentUser => {
  const code = currentUser?.attributes?.profile?.privateData?.[ACCOUNT_CURRENCY_KEY];
  return typeof code === 'string' && findCurrency(code) ? code : null;
};

/**
 * Was the choice in this browser made after the account last heard of it?
 *
 * @returns {boolean}
 */
export const isCurrencyUnsaved = () => {
  try {
    return window.localStorage.getItem(unsavedKey()) === 'yes';
  } catch (e) {
    return false;
  }
};

/**
 * @param {boolean} unsaved
 */
export const markCurrencyUnsaved = unsaved => {
  try {
    if (unsaved) {
      window.localStorage.setItem(unsavedKey(), 'yes');
    } else {
      window.localStorage.removeItem(unsavedKey());
    }
  } catch (e) {
    // A browser that keeps nothing: the account simply wins next time
  }
};

/**
 * Put the choice in the account, and in the signed-in member the store holds. A failed save
 * only means the member's other devices don't follow; this browser keeps the choice.
 *
 * @param {string} code e.g. 'CAD'
 * @param {Function} readBrowserChoice gives this browser's current choice
 */
export const saveCurrencyToAccount = (code, readBrowserChoice) => (dispatch, getState, sdk) => {
  const storeUser = getState()?.user?.currentUser;
  if (!storeUser?.id || !findCurrency(code) || !sdk?.currentUser?.updateProfile) {
    return Promise.resolve();
  }
  dispatch(
    setCurrentUser({
      ...storeUser,
      attributes: {
        ...storeUser.attributes,
        profile: {
          ...storeUser.attributes?.profile,
          privateData: {
            ...storeUser.attributes?.profile?.privateData,
            [ACCOUNT_CURRENCY_KEY]: code,
          },
        },
      },
    })
  );
  return sdk.currentUser
    .updateProfile({ privateData: { [ACCOUNT_CURRENCY_KEY]: code } })
    .then(() => {
      // Only if nothing newer was picked while it was saving
      if (!readBrowserChoice || readBrowserChoice() === code) {
        markCurrencyUnsaved(false);
      }
    })
    .catch(() => undefined);
};
