/**
 * CapeSwap 22 features: which features are on.
 *
 * The server puts the switches here before it draws a page (server/dataLoader.js), and the
 * browser starts from the same answers. Without them (tests, the style guide) every feature
 * follows src/config/configFeatures22.js.
 */
export const SET_SWITCHES = 'app/capeswapFeatures22/SET_SWITCHES';
// Ships to my country (12): the country this visitor's orders go to, once the browser knows
export const SET_BUYER_COUNTRY = 'app/capeswapFeatures22/SET_BUYER_COUNTRY';

// Kept outside the store too: signing out empties the store, but the switches stay the same.
let lastSwitches = null;
let lastBuyerCountry = null;

const initialState = () => ({ switches: lastSwitches, buyerCountry: lastBuyerCountry });

export default function reducer(state = initialState(), action = {}) {
  const { type, payload } = action;
  switch (type) {
    case SET_SWITCHES:
      lastSwitches = payload && typeof payload === 'object' ? payload : null;
      return { ...state, switches: lastSwitches };
    case SET_BUYER_COUNTRY:
      // { country: 'CA', source: 'picked' | 'address' | 'browser' } or null (not known)
      lastBuyerCountry = payload && typeof payload.country === 'string' ? payload : null;
      return { ...state, buyerCountry: lastBuyerCountry };
    default:
      return state;
  }
}

export const setFeature22Switches = switches => ({ type: SET_SWITCHES, payload: switches });
export const setBuyerCountry = buyerCountry => ({ type: SET_BUYER_COUNTRY, payload: buyerCountry });
