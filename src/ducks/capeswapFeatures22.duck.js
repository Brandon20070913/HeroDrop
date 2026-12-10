/**
 * CapeSwap 22 features: which features are on.
 *
 * The server puts the switches here before it draws a page (server/dataLoader.js), and the
 * browser starts from the same answers. Without them (tests, the style guide) every feature
 * follows src/config/configFeatures22.js.
 */
export const SET_SWITCHES = 'app/capeswapFeatures22/SET_SWITCHES';

// Kept outside the store too: signing out empties the store, but the switches stay the same.
let lastSwitches = null;

const initialState = () => ({ switches: lastSwitches });

export default function reducer(state = initialState(), action = {}) {
  const { type, payload } = action;
  switch (type) {
    case SET_SWITCHES:
      lastSwitches = payload && typeof payload === 'object' ? payload : null;
      return { ...state, switches: lastSwitches };
    default:
      return state;
  }
}

export const setFeature22Switches = switches => ({ type: SET_SWITCHES, payload: switches });
