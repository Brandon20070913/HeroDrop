/**
 * CapeSwap launch switch (LAUNCH_MODE): sellers_only or open, and the day buying opens.
 *
 * The server puts both here before it draws a page (server/dataLoader.js), and the browser
 * starts from the same answer. Without it (tests, the style guide) buying counts as open; the
 * server's own refusal (server/api-util/capeswapLaunchMode.js) is what keeps money safe.
 */
export const SET = 'app/capeswapLaunchMode/SET';

// Kept outside the store too: signing out empties the store, but the mode stays the same.
let last = null;

const initialState = () => ({ launch: last });

export default function reducer(state = initialState(), action = {}) {
  const { type, payload } = action;
  switch (type) {
    case SET:
      last =
        payload && typeof payload === 'object' && typeof payload.mode === 'string'
          ? { mode: payload.mode, buyingOpens: payload.buyingOpens || null }
          : null;
      return { ...state, launch: last };
    default:
      return state;
  }
}

export const setLaunchMode = launch => ({ type: SET, payload: launch });
