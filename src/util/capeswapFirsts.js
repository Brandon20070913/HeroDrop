/**
 * CapeSwap 20 Firsts: what the browser needs to know about the switches.
 *
 * useFirst('retailCheck') is true while Retail Check is on. The server works the answers out
 * (configFirsts.js and the FIRSTS_<ID>_ENABLED settings) and sends them with the first page.
 */
import { useSelector } from 'react-redux';
import configFirsts from '../config/configFirsts';
import { apiBaseUrl } from './api';

export const FIRSTS_FEATURE_IDS = configFirsts.features.map(f => f.id);

const configDefault = id => {
  const feature = configFirsts.features.find(f => f.id === id);
  // Features that need private storage stay off until the server says it is set up
  const needsSetup = (configFirsts.needsPrivateStorage || []).includes(id);
  return !!feature && feature.enabled === true && !needsSetup;
};

/**
 * @param {Object?} switches the server's answers, or null
 * @param {string} id
 * @returns {boolean}
 */
export const isFirstOnIn = (switches, id) =>
  switches && typeof switches === 'object' && id in switches
    ? switches[id] === true
    : configDefault(id);

/**
 * Reads a switch from the store's state (for thunks and plain functions).
 */
export const isFirstOnInState = (state, id) => isFirstOnIn(state?.capeswapFirsts?.switches, id);

/**
 * React hook: is this feature on?
 *
 * @param {string} id a feature id from configFirsts.js
 * @returns {boolean}
 */
export const useFirst = id => {
  const switches = useSelector(state => state?.capeswapFirsts?.switches);
  return isFirstOnIn(switches, id);
};

/**
 * React hook: every switch at once, { retailCheck: true, ... }
 */
export const useFirsts = () => {
  const switches = useSelector(state => state?.capeswapFirsts?.switches);
  return FIRSTS_FEATURE_IDS.reduce((all, id) => ({ ...all, [id]: isFirstOnIn(switches, id) }), {});
};

/**
 * Calls this site's own server. Answers { ok: false, error } when it can't be reached.
 *
 * @param {string} path e.g. '/api/firsts/mature-check'
 * @param {Object?} body JSON to send; without it the call is a GET
 * @returns {Promise<Object>}
 */
export const firstsFetch = (path, body) => {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return Promise.resolve({ ok: false, error: 'failed' });
  }
  const options = body
    ? {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      }
    : { credentials: 'include', headers: { Accept: 'application/json' } };
  return window
    .fetch(`${apiBaseUrl()}${path}`, options)
    .then(res =>
      res
        .json()
        .catch(() => ({}))
        .then(json => ({ status: res.status, ...json, ok: res.ok && json?.ok !== false }))
    )
    .catch(() => ({ ok: false, error: 'failed' }));
};

/**
 * Sends a private photo (a receipt, a return fingerprint close-up) to this site's server, which
 * keeps it out of sight (0.4). The file should already be cleaned (cleanPhotoForUpload).
 *
 * @param {File} file a JPEG or PNG
 * @param {'receipt'|'fingerprint'|'return-photo'} purpose
 * @returns {Promise<Object>} { ok, key } or { ok: false, error }
 */
export const firstsUploadPrivatePhoto = (file, purpose) => {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function' || !file) {
    return Promise.resolve({ ok: false, error: 'failed' });
  }
  return window
    .fetch(`${apiBaseUrl()}/api/firsts/private-photo?purpose=${encodeURIComponent(purpose)}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': file.type || 'image/jpeg', Accept: 'application/json' },
      body: file,
    })
    .then(res =>
      res
        .json()
        .catch(() => ({}))
        .then(json => ({ status: res.status, ...json, ok: res.ok && json?.ok !== false }))
    )
    .catch(() => ({ ok: false, error: 'failed' }));
};
