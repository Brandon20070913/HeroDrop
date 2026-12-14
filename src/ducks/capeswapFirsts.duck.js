/**
 * CapeSwap 20 Firsts: which features are on, and the visitor's Family Mode.
 *
 * The server puts the switches here before it draws a page (server/dataLoader.js), and the
 * browser starts from the same answers, so a feature that is off is never drawn at all.
 * Without them (tests, the style guide) every feature follows src/config/configFirsts.js.
 */
import {
  accountFamilyMode,
  applyFamilyModeClass,
  isFamilyModeUnsaved,
  markFamilyModeUnsaved,
  readStoredFamilyMode,
  storeFamilyMode,
} from '../util/capeswapFamilyMode';
import { isFirstOnInState } from '../util/capeswapFirsts';
import { setCurrentUser } from './user.duck';

export const SET_SWITCHES = 'app/capeswapFirsts/SET_SWITCHES';
export const SET_FAMILY_MODE = 'app/capeswapFirsts/SET_FAMILY_MODE';

// Kept outside the store too: signing out empties the store, but the switches stay the same,
// and so does this browser's Family Mode choice. (The server never sets Family Mode.)
let lastSwitches = null;
let lastFamilyMode = false;

const initialState = () => ({
  switches: lastSwitches,
  // Family Mode (10): off until the browser has read what this visitor chose
  familyMode: lastFamilyMode,
});

export default function reducer(state = initialState(), action = {}) {
  const { type, payload } = action;
  switch (type) {
    case SET_SWITCHES:
      lastSwitches = payload && typeof payload === 'object' ? payload : null;
      return { ...state, switches: lastSwitches };
    case SET_FAMILY_MODE:
      lastFamilyMode = !!payload;
      return { ...state, familyMode: lastFamilyMode };
    default:
      return state;
  }
}

export const setFirstsSwitches = switches => ({ type: SET_SWITCHES, payload: switches });
export const setFamilyModeState = on => ({ type: SET_FAMILY_MODE, payload: on });

// User friction #15: put the choice in the account, and in the signed-in member the store
// holds, so the next page doesn't read the old choice. The browser's note that the account
// doesn't have it yet goes once the account has it.
const saveToAccount = value => (dispatch, getState, sdk) => {
  const storeUser = getState()?.user?.currentUser;
  if (!storeUser?.id || !sdk?.currentUser?.updateProfile) {
    return Promise.resolve();
  }
  dispatch(
    setCurrentUser({
      ...storeUser,
      attributes: {
        ...storeUser.attributes,
        profile: {
          ...storeUser.attributes?.profile,
          privateData: { ...storeUser.attributes?.profile?.privateData, familyMode: value },
        },
      },
    })
  );
  return sdk.currentUser
    .updateProfile({ privateData: { familyMode: value } })
    .then(() => {
      // Only if nothing newer was chosen while it was saving
      if (readStoredFamilyMode() === value) {
        markFamilyModeUnsaved(false);
      }
    })
    .catch(() => undefined);
};

/**
 * Family Mode (10): read this visitor's choice once the page runs in the browser. A signed-in
 * member's account wins over this browser, so the choice follows them between devices.
 * A choice made in this browser that the account doesn't have yet (made while signed out, or
 * not saved) wins instead, and is put in the account (user friction #15).
 *
 * @param {Object?} currentUser the signed-in member, or null
 */
export const loadFamilyMode = currentUser => (dispatch, getState) => {
  if (!isFirstOnInState(getState(), 'familyMode')) {
    applyFamilyModeClass(false);
    return;
  }
  const fromAccount = accountFamilyMode(currentUser);
  const unsaved = isFamilyModeUnsaved();
  const on = fromAccount !== null && !unsaved ? fromAccount : readStoredFamilyMode();
  storeFamilyMode(on);
  applyFamilyModeClass(on);
  dispatch(setFamilyModeState(on));
  if (unsaved && currentUser?.id && fromAccount !== on) {
    dispatch(saveToAccount(on));
  } else if (unsaved && currentUser?.id) {
    markFamilyModeUnsaved(false);
  }
};

/**
 * Family Mode (10): the visitor turned it on or off. Saved in this browser at once, and in the
 * account of a signed-in member (a failed save there only means other devices don't follow).
 *
 * @param {boolean} on
 * @returns {Promise<void>}
 */
export const changeFamilyMode = on => dispatch => {
  const value = !!on;
  storeFamilyMode(value);
  applyFamilyModeClass(value);
  dispatch(setFamilyModeState(value));
  // Until the account has it, this browser's choice wins (user friction #15)
  markFamilyModeUnsaved(true);
  return dispatch(saveToAccount(value));
};
