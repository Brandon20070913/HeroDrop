/**
 * CapeSwap sealed item protection (SEALED_PROTECTION): { on, fromVersion, alias, antiSwap }.
 *
 *   on           the new rules show and new orders start on the claims process
 *   fromVersion  the first claims process version. Orders from it on run their ship, claim and
 *                return steps through CapeSwap's server, even while the switch is off.
 *   alias        the alias a question to the seller starts an order on, while on
 *   antiSwap     anti-swap round 2 (ANTI_SWAP_PLUS) is on: the $150 rules, the /sell page and
 *                the new words. Never on while "on" is off.
 *
 * The server puts it here before it draws a page (server/dataLoader.js). Without it (tests, the
 * style guide) the protection counts as off.
 */
export const SET = 'app/capeswapSealed/SET';

// Kept outside the store too: signing out empties the store, but the settings stay the same.
let last = null;

const clean = payload =>
  payload && typeof payload === 'object'
    ? {
        on: payload.on === true,
        fromVersion: Number.isInteger(payload.fromVersion) ? payload.fromVersion : null,
        alias: typeof payload.alias === 'string' ? payload.alias : null,
        antiSwap: payload.on === true && payload.antiSwap === true,
      }
    : null;

const initialState = () => ({ sealed: last });

export default function reducer(state = initialState(), action = {}) {
  const { type, payload } = action;
  switch (type) {
    case SET:
      last = clean(payload);
      return { ...state, sealed: last };
    default:
      return state;
  }
}

export const setSealedSettings = settings => ({ type: SET, payload: settings });

// ================ Selectors ================ //

const OFF = { on: false, fromVersion: null, alias: null, antiSwap: false };

/**
 * @param {Object} state the store's state
 * @returns {{ on: boolean, fromVersion: number|null, alias: string|null, antiSwap: boolean }}
 */
export const sealedSettingsOf = state => state?.capeswapSealed?.sealed || OFF;
