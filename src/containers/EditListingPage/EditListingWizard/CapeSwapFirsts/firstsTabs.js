/**
 * CapeSwap 20 Firsts: the sell form's own steps.
 *
 * - Care (4) comes after Photos, because its "lit up" photo joins the listing photos.
 * - Box condition (1) comes after Care, because its dots point at the listing photos. It is
 *   there only for an item with a box (not loose, not a graded slab).
 *
 * The last step of a new listing publishes it, so with these steps on, Photos says "Next".
 * Each step shows only while its switch is on.
 */
import configFirsts from '../../../../config/configFirsts';
import {
  CARE_KEYS,
  LIGHTS_TESTED,
  hasBoxToMap,
  labelledImageOf,
} from '../../../../util/capeswapFirstsFields';
import { BOX_FACES, BOX_FLAW_TYPES } from '../../../../util/capeswapFirstsCore';

export const CARE = 'care';
export const BOX_CONDITION = 'box-condition';

// The Console answers that mean there is no box to map (a loose item, a graded slab)
export const BOX_MAP_RULES = {
  skipBox: configFirsts.boxMapSkipBoxOptions,
  skipCondition: configFirsts.boxMapSkipConditionOptions,
};

/**
 * The Firsts steps that follow Photos, in order.
 *
 * @param {Object} firsts the switches, { careBadges: true, ... }
 * @returns {Array<string>}
 */
export const firstsTabsAfterPhotos = (firsts, listing) => {
  const on = firsts || {};
  const publicData = listing?.attributes?.publicData;
  return [
    ...(on.careBadges ? [CARE] : []),
    ...(on.boxMap && hasBoxToMap(publicData, BOX_MAP_RULES) ? [BOX_CONDITION] : []),
  ];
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

/**
 * Box condition is done with "No box flaws", or with at least one dot, each with a flaw type.
 *
 * @param {Object} listing
 * @returns {boolean}
 */
export const isBoxMapDone = listing => {
  const publicData = listing?.attributes?.publicData || {};
  if (publicData.boxNoFlaws === true) {
    return true;
  }
  const flaws = publicData.boxFlaws;
  return (
    Array.isArray(flaws) &&
    flaws.length > 0 &&
    flaws.every(f => BOX_FACES.includes(f?.face) && BOX_FLAW_TYPES.includes(f?.type))
  );
};
