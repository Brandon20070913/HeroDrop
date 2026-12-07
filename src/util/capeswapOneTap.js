/**
 * CapeSwap AI one-tap features: small browser helpers shared by the features.
 * The browser never talks to Claude; it calls this site's own server.
 */
import { apiBaseUrl } from './api';
import { postAi } from './capeswapAi';

/**
 * GET JSON from this site's server. Never throws: a failure is { ok: false, error }.
 *
 * @param {string} path e.g. '/api/capeswap/review'
 * @param {Object?} query
 * @returns {Promise<Object>}
 */
export const getJson = (path, query = {}) => {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return Promise.resolve({ ok: false, error: 'failed' });
  }
  const qs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return window
    .fetch(`${apiBaseUrl()}${path}${qs ? `?${qs}` : ''}`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
    .then(res =>
      res
        .json()
        .catch(() => null)
        .then(data =>
          data && typeof data === 'object'
            ? { status: res.status, ...data }
            : { ok: false, status: res.status, error: 'failed' }
        )
    )
    .catch(() => ({ ok: false, error: 'failed' }));
};

export { postAi as postJson };

/**
 * The text key for a server error code, shared by the one-tap features.
 *
 * @param {string} error e.g. 'limit-day'
 * @returns {string}
 */
export const oneTapErrorId = error => {
  switch (error) {
    case 'limit-day':
      return 'HeroDrop.oneTap.error.limitDay';
    case 'limit-minute':
      return 'HeroDrop.oneTap.error.limitMinute';
    case 'login':
      return 'HeroDrop.oneTap.error.login';
    case 'off':
    case 'busy':
      return 'HeroDrop.oneTap.error.resting';
    case 'timeout':
      return 'HeroDrop.oneTap.error.timeout';
    default:
      return 'HeroDrop.oneTap.error.failed';
  }
};
