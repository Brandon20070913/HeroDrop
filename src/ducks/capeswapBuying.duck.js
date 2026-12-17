/**
 * CapeSwap "best checkout, price check, offers, alerts": which builds are on.
 *
 * The server puts the switches here before it draws a page (server/dataLoader.js), and the
 * browser starts from the same answers, so a switched-off build is never drawn. Without them
 * (tests, the style guide) every build counts as off.
 */
export const SET_SWITCHES = 'app/capeswapBuying/SET_SWITCHES';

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

export const setBuyingSwitches = switches => ({ type: SET_SWITCHES, payload: switches });
