/**
 * CapeSwap: a small client for Sharetribe's Integration API, over plain HTTPS with Node's own
 * fetch, so the site needs no new package.
 *
 * Server only. The client ID and secret come from the environment (see settings.js). The secret
 * is only ever put in the body of the token request to Sharetribe. It is never logged and never
 * sent to a browser.
 *
 * Sharetribe allows about 1 read a second and 1 write every 2 seconds in Dev and Test, so the
 * client waits between calls, and tries again a few times when Sharetribe says "too many".
 *
 * Private notes on a listing (reports, the team's notes) are sealed here before they are sent, and
 * opened when they are read (capeswapPrivate/listingNotes.js): everyone can read a listing's
 * metadata. getAsSaved reads what Sharetribe has, without opening anything.
 */
const { openAnswer, sealListingUpdate } = require('../capeswapPrivate/listingNotes');

const AUTH_URL = 'https://flex-api.sharetribe.com/v1/auth/token';
const API_URL = 'https://flex-integ-api.sharetribe.com/v1/integration_api/';

const MIN_GAP_MS = { GET: 1100, POST: 2100 };
const RETRYABLE_STATUSES = [429, 500, 502, 503, 504];
const MAX_TRIES = 4;

class IntegrationApiError extends Error {
  constructor(message, status, codes = []) {
    super(message);
    this.name = 'IntegrationApiError';
    this.status = status;
    // Sharetribe's own names for what went wrong ("transaction-payment-failed"). Names only:
    // never the answer's text.
    this.codes = codes;
  }
}

const codesOf = async res => {
  try {
    const json = await res.json();
    return (Array.isArray(json?.errors) ? json.errors : [])
      .map(e => e?.code)
      .filter(code => typeof code === 'string');
  } catch (e) {
    return [];
  }
};

const defaultTransport = (url, options) => fetch(url, options);
const defaultWait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Query values: lists become "a,b", times become ISO text
const toQueryString = query =>
  Object.entries(query || {})
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => {
      const value = Array.isArray(v)
        ? v.join(',')
        : v instanceof Date
        ? v.toISOString()
        : String(v);
      return `${encodeURIComponent(k)}=${encodeURIComponent(value)}`;
    })
    .join('&');

/**
 * @param {Object} options
 * @param {string} options.clientId the Integration API application's client ID
 * @param {string} options.clientSecret its client secret
 * @param {Function?} options.transport tests only: (url, options) => Promise<Response>
 * @param {Function?} options.wait tests only: (ms) => Promise
 * @param {Function?} options.now tests only: () => milliseconds
 * @returns {{ get: Function, post: Function, getAsSaved: Function }}
 */
const createIntegrationClient = options => {
  const {
    clientId,
    clientSecret,
    transport = defaultTransport,
    wait = defaultWait,
    now = Date.now,
  } = options || {};

  if (!clientId || !clientSecret) {
    throw new IntegrationApiError('The Integration API keys are not set.', 0);
  }

  const env = { SHARETRIBE_INTEGRATION_CLIENT_SECRET: clientSecret };
  let token = null; // { accessToken, expiresAt }
  const lastCall = { GET: 0, POST: 0 };

  const fetchToken = async () => {
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'integ',
    }).toString();
    const res = await transport(AUTH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body,
    });
    if (!res.ok) {
      // The answer is not logged: it could repeat what was sent
      throw new IntegrationApiError(
        'Sharetribe did not accept the Integration API keys.',
        res.status
      );
    }
    const json = await res.json();
    const lifetimeMs = (Number(json.expires_in) || 3600) * 1000;
    token = { accessToken: json.access_token, expiresAt: now() + lifetimeMs - 60 * 1000 };
    return token.accessToken;
  };

  const accessToken = async () =>
    token && token.expiresAt > now() ? token.accessToken : fetchToken();

  const keepPace = async method => {
    const gap = MIN_GAP_MS[method] - (now() - lastCall[method]);
    if (gap > 0) {
      await wait(gap);
    }
    lastCall[method] = now();
  };

  // once: a write that must not be sent a second time after an unclear answer (a payment
  // step). "Too many requests" is still tried again: Sharetribe did nothing with that call.
  const call = async (method, path, { query, body, once = false } = {}) => {
    for (let attempt = 1; attempt <= MAX_TRIES; attempt += 1) {
      await keepPace(method);
      const bearer = await accessToken();
      const qs = toQueryString(query);
      const url = `${API_URL}${path}${qs ? `?${qs}` : ''}`;
      const res = await transport(url, {
        method,
        headers: {
          Authorization: `Bearer ${bearer}`,
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });

      if (res.status === 401 && attempt < MAX_TRIES) {
        // The token ran out early: get a new one and try again
        token = null;
        continue;
      }
      const mayRetry = RETRYABLE_STATUSES.includes(res.status) && (!once || res.status === 429);
      if (mayRetry && attempt < MAX_TRIES) {
        await wait(2000 * attempt);
        continue;
      }
      if (!res.ok) {
        throw new IntegrationApiError(
          `Sharetribe answered ${res.status} to ${path}.`,
          res.status,
          await codesOf(res)
        );
      }
      return res.json();
    }
    throw new IntegrationApiError(`Sharetribe kept refusing ${path}.`, 429);
  };

  return {
    get: async (path, query) => openAnswer(env, await call('GET', path, { query })),
    getAsSaved: (path, query) => call('GET', path, { query }),
    post: async (path, body, query, options) => {
      const sent = path === 'listings/update' ? sealListingUpdate(env, body) : body;
      return openAnswer(env, await call('POST', path, { body: sent, query, ...options }));
    },
  };
};

module.exports = { createIntegrationClient, IntegrationApiError, toQueryString, API_URL, AUTH_URL };
