/**
 * CapeSwap Local pickup with a handoff code (22 features, 9), in the browser.
 *
 * The rules live on the server (server/api-util/capeswapPickup/pickup.js). This file holds
 * what the pages need: reading a listing's pickup area, the seller's two fields, and the calls
 * to this site's own server for the order page.
 */
import configFeatures22 from '../config/configFeatures22';
import { safetyFetch } from './capeswapFeatures22';
import * as core from './capeswapPickupCore';

export const { AREA_KEY, ADDRESS_KEY, withLocalPickup } = core;

/**
 * A listing's pickup area ("Austin, TX"), or ''.
 */
export const pickupAreaOf = listing =>
  core.cleanPickupText(listing?.attributes?.publicData?.[AREA_KEY], configFeatures22.pickupAreaMax);

/**
 * Does this listing offer local pickup?
 */
export const offersPickup = listing => listing?.attributes?.publicData?.pickupEnabled === true;

/**
 * What the delivery step of the listing form starts with.
 *
 * @param {Object} listing the seller's own listing
 * @returns {{ pickupArea: string, pickupAddress: string }}
 */
export const pickupInitialValues = listing => ({
  pickupArea: pickupAreaOf(listing),
  pickupAddress: core.cleanPickupText(
    listing?.attributes?.privateData?.[ADDRESS_KEY],
    configFeatures22.pickupAddressMax
  ),
});

/**
 * What is wrong with what the seller typed: 'area', 'address' or null.
 */
export const pickupProblem = values => {
  const area = core.cleanPickupText(values?.pickupArea, configFeatures22.pickupAreaMax);
  const address = core.cleanPickupText(values?.pickupAddress, configFeatures22.pickupAddressMax);
  return area.length < core.AREA_MIN
    ? 'area'
    : address.length < core.ADDRESS_MIN
    ? 'address'
    : null;
};

/**
 * What to save on the listing. The area is public; the address is private. A listing without
 * pickup keeps neither. The template's own public address is always cleared.
 *
 * @param {Object} values the form's values
 * @param {boolean} pickupEnabled
 * @returns {{ publicData: Object, privateData: Object }}
 */
export const pickupUpdate = (values, pickupEnabled) => ({
  publicData: {
    location: null,
    [AREA_KEY]: pickupEnabled
      ? core.cleanPickupText(values?.pickupArea, configFeatures22.pickupAreaMax)
      : null,
  },
  privateData: {
    [ADDRESS_KEY]: pickupEnabled
      ? core.cleanPickupText(values?.pickupAddress, configFeatures22.pickupAddressMax)
      : null,
  },
});

/**
 * A handoff code as it is read out: "042 917".
 */
export const spacedCode = code =>
  typeof code === 'string' && code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : '';

/**
 * Where a pickup order stands, from this site's server.
 *
 * @param {string} transactionId
 * @returns {Promise<Object>} { ok, role, state, address?, area?, code?, locked, minutesLeft }
 */
export const fetchPickup = transactionId => safetyFetch(`/api/capeswap/pickup/${transactionId}`);

/**
 * The seller types the buyer's code.
 *
 * @returns {Promise<Object>} { ok } or { ok: false, error, reason, triesLeft, minutesLeft }
 */
export const confirmPickup = (transactionId, code) =>
  safetyFetch(`/api/capeswap/pickup/${transactionId}/confirm`, { code });
