/**
 * CapeSwap protection suite: { on, numbers }.
 *
 *   on       { proofCode: true, ... } which parts run (src/config/configProtectionSuite.js)
 *   numbers  { proofCodeMinCents: 15000, ... } the amounts and limits in use
 *
 * The server puts it here before it draws a page (server/dataLoader.js). Without it (tests, the
 * style guide) every part counts as off and the numbers are the settings file's own.
 */
import config from '../config/configProtectionSuite';

export const SET = 'app/capeswapProtection/SET';

const PARTS = Object.keys(config.switches);
const NUMBERS = Object.keys(config.numbers);

const clean = payload => ({
  on: PARTS.reduce((all, name) => ({ ...all, [name]: payload?.on?.[name] === true }), {}),
  numbers: NUMBERS.reduce((all, name) => {
    const n = payload?.numbers?.[name];
    return { ...all, [name]: Number.isFinite(n) ? n : config.numbers[name].value };
  }, {}),
});

const OFF = clean(null);

// Kept outside the store too: signing out empties the store, but the settings stay the same.
let last = OFF;

const initialState = () => ({ protection: last });

export default function reducer(state = initialState(), action = {}) {
  const { type, payload } = action;
  switch (type) {
    case SET:
      last = clean(payload);
      return { ...state, protection: last };
    default:
      return state;
  }
}

export const setProtection = payload => ({ type: SET, payload });

/**
 * @param {Object} state the store's state
 * @returns {{ on: Object, numbers: Object }}
 */
export const protectionOf = state => state?.capeswapProtection?.protection || OFF;
