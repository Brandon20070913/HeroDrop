/**
 * CapeSwap 20 Firsts: which features are on, and the visitor's Family Mode.
 *
 * The server puts the switches here before it draws a page (server/dataLoader.js), and the
 * browser starts from the same answers, so a feature that is off is never drawn at all.
 * Without them (tests, the style guide) every feature follows src/config/configFirsts.js.
 */
export const SET_SWITCHES = 'app/capeswapFirsts/SET_SWITCHES';
export const SET_FAMILY_MODE = 'app/capeswapFirsts/SET_FAMILY_MODE';

// Kept outside the store too: signing out empties the store, but the switches stay the same
let lastSwitches = null;

const initialState = () => ({
  switches: lastSwitches,
  // Family Mode (10): off until the browser has read what this visitor chose
  familyMode: false,
});

export default function reducer(state = initialState(), action = {}) {
  const { type, payload } = action;
  switch (type) {
    case SET_SWITCHES:
      lastSwitches = payload && typeof payload === 'object' ? payload : null;
      return { ...state, switches: lastSwitches };
    case SET_FAMILY_MODE:
      return { ...state, familyMode: !!payload };
    default:
      return state;
  }
}

export const setFirstsSwitches = switches => ({ type: SET_SWITCHES, payload: switches });
export const setFamilyModeState = on => ({ type: SET_FAMILY_MODE, payload: on });
