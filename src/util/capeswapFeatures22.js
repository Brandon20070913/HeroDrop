/**
 * CapeSwap 22 features: what the browser needs to know about the switches.
 *
 * useFeature22('dealBlocker') is true while the off-site deal blocker is on. The server works
 * the answers out (src/config/configFeatures22.js and the FEATURE_<ID>_ENABLED settings) and
 * sends them with the first page, so a feature that is off is never drawn at all.
 */
import { useSelector } from 'react-redux';
import configFeatures22 from '../config/configFeatures22';
import { firstsFetch } from './capeswapFirsts';

export const FEATURE22_IDS = configFeatures22.features.map(f => f.id);

const configDefault = id => {
  const feature = configFeatures22.features.find(f => f.id === id);
  return !!feature && feature.enabled === true;
};

/**
 * @param {Object?} switches the server's answers, or null
 * @param {string} id
 * @returns {boolean}
 */
export const isFeature22OnIn = (switches, id) =>
  switches && typeof switches === 'object' && id in switches
    ? switches[id] === true
    : configDefault(id);

/**
 * Reads a switch from the store's state (for thunks and plain functions).
 */
export const isFeature22OnInState = (state, id) =>
  isFeature22OnIn(state?.capeswapFeatures22?.switches, id);

/**
 * React hook: is this feature on?
 *
 * @param {string} id a feature id from configFeatures22.js
 * @returns {boolean}
 */
export const useFeature22 = id => {
  const switches = useSelector(state => state?.capeswapFeatures22?.switches);
  return isFeature22OnIn(switches, id);
};

/**
 * Calls this site's own server. Answers { ok: false, error } when it can't be reached.
 *
 * @param {string} path e.g. '/api/capeswap/safety/links'
 * @param {Object?} body JSON to send; without it the call is a GET
 * @returns {Promise<Object>}
 */
export const safetyFetch = (path, body) => firstsFetch(path, body);
