/**
 * CapeSwap launch basics: which builds are on.
 *
 * The server puts the switches here before it draws a page (server/dataLoader.js), and the
 * browser starts from the same answers. Without them (tests, the style guide) every build
 * follows src/config/configLaunchBasics.js.
 */
export const SET_SWITCHES = 'app/capeswapLaunchBasics/SET_SWITCHES';
// The settings a build needs besides its switch (Build 5: { payoutFromVersion })
export const SET_SETTINGS = 'app/capeswapLaunchBasics/SET_SETTINGS';

// Kept outside the store too: signing out empties the store, but the switches stay the same.
let lastSwitches = null;
let lastSettings = null;

const initialState = () => ({ switches: lastSwitches, settings: lastSettings });

export default function reducer(state = initialState(), action = {}) {
  const { type, payload } = action;
  switch (type) {
    case SET_SWITCHES:
      lastSwitches = payload && typeof payload === 'object' ? payload : null;
      return { ...state, switches: lastSwitches };
    case SET_SETTINGS:
      lastSettings = payload && typeof payload === 'object' ? payload : null;
      return { ...state, settings: lastSettings };
    default:
      return state;
  }
}

export const setLaunchBasicSwitches = switches => ({ type: SET_SWITCHES, payload: switches });
export const setLaunchBasicSettings = settings => ({ type: SET_SETTINGS, payload: settings });
