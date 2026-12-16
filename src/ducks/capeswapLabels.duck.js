/**
 * CapeSwap labels: is the feature on?
 *
 * The server puts the answer here before it draws a page (server/dataLoader.js), and the
 * browser starts from the same answer, so a switched-off feature is never drawn. Without it
 * (tests, the style guide) labels count as off.
 */
export const SET_ON = 'app/capeswapLabels/SET_ON';

// Kept outside the store too: signing out empties the store, but the switch stays the same.
let lastOn = false;

const initialState = () => ({ on: lastOn });

export default function reducer(state = initialState(), action = {}) {
  const { type, payload } = action;
  switch (type) {
    case SET_ON:
      lastOn = payload === true;
      return { ...state, on: lastOn };
    default:
      return state;
  }
}

export const setCapeSwapLabelsOn = on => ({ type: SET_ON, payload: on });
