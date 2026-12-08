/**
 * CapeSwap 20 Firsts: the sell form's own steps.
 *
 * - Care (4) comes after Photos, because its "lit up" photo joins the listing photos.
 * - Box condition (1) comes after Care, because its dots point at the listing photos.
 *
 * The last step of a new listing publishes it, so with these steps on, Photos says "Next".
 * Each step shows only while its switch is on.
 */
import { CARE_KEYS, LIGHTS_TESTED, labelledImageOf } from '../../../../util/capeswapFirstsFields';

export const CARE = 'care';

/**
 * The Firsts steps that follow Photos, in order.
 *
 * @param {Object} firsts the switches, { careBadges: true, ... }
 * @returns {Array<string>}
 */
export const firstsTabsAfterPhotos = firsts => {
  const on = firsts || {};
  return [...(on.careBadges ? [CARE] : [])];
};

/**
 * Care is done once its answers were saved, with the "lit up" photo when the item has lights
 * or sound.
 *
 * @param {Object} listing
 * @returns {boolean}
 */
export const isCareDone = listing => {
  const publicData = listing?.attributes?.publicData || {};
  const answered = CARE_KEYS.every(key => typeof publicData[key] === 'boolean');
  if (!answered) {
    return false;
  }
  return publicData.lightsUp !== true || !!labelledImageOf(listing, LIGHTS_TESTED);
};
