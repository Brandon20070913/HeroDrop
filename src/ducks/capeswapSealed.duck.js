/**
 * CapeSwap sealed item protection (SEALED_PROTECTION): { on, fromVersion, alias, antiSwap }.
 *
 *   on           the new rules show and new orders start on the claims process
 *   fromVersion  the first claims process version. Orders from it on run their ship, claim and
 *                return steps through CapeSwap's server, even while the switch is off.
 *   alias        the alias a question to the seller starts an order on, while on
 *   antiSwap     anti-swap round 2 (ANTI_SWAP_PLUS) is on: the $150 rules, the /sell page and
 *                the new words. Never on while "on" is off.
 *   guaranteePromise  true while the item page leads with the promise by the Guarantee button
 *                (GUARANTEE_PROMISE_LINE). Left out while it is off.
 *   antiScam     the anti-scam layers (src/config/configAntiScam.js): { weightMatch,
 *                lockedNumbers, burnerBlock, labelReturns, buyerIdCheck, noPartialPerk,
 *                buyerIdMinCents }, each true only while its switch is on
 *
 * The server puts it here before it draws a page (server/dataLoader.js). Without it (tests, the
 * style guide) the protection counts as off.
 */
export const SET = 'app/capeswapSealed/SET';

// Kept outside the store too: signing out empties the store, but the settings stay the same.
let last = null;

const ANTI_SCAM_LAYERS = [
  'weightMatch',
  'lockedNumbers',
  'burnerBlock',
  'labelReturns',
  'buyerIdCheck',
  'noPartialPerk',
];
const ANTI_SCAM_OFF = {
  ...ANTI_SCAM_LAYERS.reduce((all, name) => ({ ...all, [name]: false }), {}),
  buyerIdMinCents: 25000,
};

const cleanAntiScam = value =>
  value && typeof value === 'object'
    ? {
        ...ANTI_SCAM_LAYERS.reduce((all, name) => ({ ...all, [name]: value[name] === true }), {}),
        buyerIdMinCents: Number.isInteger(value.buyerIdMinCents)
          ? value.buyerIdMinCents
          : ANTI_SCAM_OFF.buyerIdMinCents,
      }
    : ANTI_SCAM_OFF;

const clean = payload =>
  payload && typeof payload === 'object'
    ? {
        on: payload.on === true,
        fromVersion: Number.isInteger(payload.fromVersion) ? payload.fromVersion : null,
        alias: typeof payload.alias === 'string' ? payload.alias : null,
        antiSwap: payload.on === true && payload.antiSwap === true,
        ...(payload.on === true && payload.guaranteePromise === true
          ? { guaranteePromise: true }
          : {}),
        antiScam: cleanAntiScam(payload.antiScam),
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

const OFF = { on: false, fromVersion: null, alias: null, antiSwap: false, antiScam: ANTI_SCAM_OFF };

/**
 * @param {Object} state the store's state
 * @returns {{ on: boolean, fromVersion: number|null, alias: string|null, antiSwap: boolean, antiScam: Object }}
 */
export const sealedSettingsOf = state => state?.capeswapSealed?.sealed || OFF;

/**
 * The anti-scam layers' switches: { weightMatch, lockedNumbers, burnerBlock, labelReturns,
 * buyerIdCheck, noPartialPerk, buyerIdMinCents }.
 */
export const antiScamOf = state => sealedSettingsOf(state).antiScam || ANTI_SCAM_OFF;
