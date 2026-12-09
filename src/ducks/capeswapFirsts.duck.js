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
  readStoredFamilyMode,
  storeFamilyMode,
} from '../util/capeswapFamilyMode';
import { isFirstOnInState } from '../util/capeswapFirsts';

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

/**
 * Family Mode (10): read this visitor's choice once the page runs in the browser. A signed-in
 * member's account wins over this browser, so the choice follows them between devices.
 *
 * @param {Object?} currentUser the signed-in member, or null
 */
export const loadFamilyMode = currentUser => (dispatch, getState) => {
  if (!isFirstOnInState(getState(), 'familyMode')) {
    applyFamilyModeClass(false);
    return;
  }
  const fromAccount = accountFamilyMode(currentUser);
  const on = fromAccount !== null ? fromAccount : readStoredFamilyMode();
  storeFamilyMode(on);
  applyFamilyModeClass(on);
  dispatch(setFamilyModeState(on));
};

/**
 * Family Mode (10): the visitor turned it on or off. Saved in this browser at once, and in the
 * account of a signed-in member (a failed save there only means other devices don't follow).
 *
 * @param {boolean} on
 * @returns {Promise<void>}
 */
export const changeFamilyMode = on => (dispatch, getState, sdk) => {
  const value = !!on;
  storeFamilyMode(value);
  applyFamilyModeClass(value);
  dispatch(setFamilyModeState(value));
  const signedIn = !!getState()?.user?.currentUser?.id;
  if (!signedIn || !sdk?.currentUser?.updateProfile) {
    return Promise.resolve();
  }
  return sdk.currentUser
    .updateProfile({ privateData: { familyMode: value } })
    .then(() => undefined)
    .catch(() => undefined);
};
