/**
 * CapeSwap Sell page: which listing tools work right now, { snap, import }.
 *
 *   snap     Snap and list (AI_SNAP_ENABLED)
 *   import   the eBay import tool (AI_IMPORT_ENABLED)
 *
 * The server puts the answers here before it draws a page (server/dataLoader.js), the same
 * answers GET /api/ai/features gives. So the public Sell page comes from the server with the
 * right tools on it: search engines read them, and nothing pops in and moves the page. Without
 * it (tests, the style guide) both count as off.
 */
export const SET = 'app/capeswapSellTools/SET';

const OFF = { snap: false, import: false };

// Kept outside the store too: signing out empties the store, but the tools stay the same.
let last = OFF;

const initialState = () => ({ tools: last });

export default function reducer(state = initialState(), action = {}) {
  const { type, payload } = action;
  switch (type) {
    case SET:
      last = { snap: payload?.snap === true, import: payload?.import === true };
      return { ...state, tools: last };
    default:
      return state;
  }
}

export const setSellTools = tools => ({ type: SET, payload: tools });

/**
 * @param {Object} state the store's state
 * @returns {{ snap: boolean, import: boolean }}
 */
export const sellToolsOf = state => state?.capeswapSellTools?.tools || OFF;
