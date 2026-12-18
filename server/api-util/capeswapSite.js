/**
 * CapeSwap: which site is this server, and the few things that follow from it.
 *
 * One server code runs both sites:
 *   - staging, https://herodrop-staging-55jfd.onrender.com (behind a password),
 *   - production, https://www.capeswap.com (once it goes live).
 *
 * "Production" is read from the site's main address (REACT_APP_MARKETPLACE_ROOT_URL): its
 * host is capeswap.com or www.capeswap.com. Staging's address can never match that. For
 * money-adjacent things (CapeSwap labels) a live Stripe key (pk_live_) also counts as
 * production, so a live key can't slip through on some other address.
 *
 * Settings read here (all optional):
 *   CAPESWAP_SEARCH_ENGINES=allow|block   overrides the search engine choice. Without it:
 *                                         allowed on production, blocked everywhere else.
 *   CAPESWAP_REDIRECT_TO_ROOT_HOST=true   sends visitors who arrive on another host (for
 *                                         example capeswap.com) to the same page on the main
 *                                         address's host (www.capeswap.com) with a 301.
 *
 * Nothing here reads or prints a key: only whether the Stripe key starts with pk_live_.
 */

const PRODUCTION_HOSTS = ['capeswap.com', 'www.capeswap.com'];

// The health check address. It answers before every other check (host, https, password).
const HEALTH_PATH = '/healthz';

// Addresses a person runs on their own computer: never redirected
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1'];

const isTrue = value => typeof value === 'string' && value.trim().toLowerCase() === 'true';

/**
 * The main address as a URL object, or null when it is missing or not an address.
 *
 * @param {Object?} env defaults to process.env
 * @returns {URL|null}
 */
const rootUrlOf = (env = process.env) => {
  const raw =
    typeof env.REACT_APP_MARKETPLACE_ROOT_URL === 'string'
      ? env.REACT_APP_MARKETPLACE_ROOT_URL.trim()
      : '';
  if (!raw) {
    return null;
  }
  try {
    const url = new URL(raw);
    return ['http:', 'https:'].includes(url.protocol) ? url : null;
  } catch (e) {
    return null;
  }
};

/**
 * The main address's host name, lower case, without the port. Null when there is none.
 */
const rootHostOf = (env = process.env) => {
  const url = rootUrlOf(env);
  return url ? url.hostname.toLowerCase() : null;
};

/**
 * Is this the production site? Only by its main address (capeswap.com or www.capeswap.com).
 *
 * @param {Object?} env defaults to process.env
 * @returns {boolean}
 */
const isProductionSite = (env = process.env) => PRODUCTION_HOSTS.includes(rootHostOf(env));

/**
 * Does the site take real card payments? (The Stripe publishable key starts with pk_live_.)
 * Only the start of the key is looked at.
 */
const hasLiveStripeKey = (env = process.env) => {
  const key = env.REACT_APP_STRIPE_PUBLISHABLE_KEY;
  return typeof key === 'string' && key.trim().startsWith('pk_live_');
};

/**
 * Production for anything that can touch money: the production address OR a live Stripe key.
 */
const isLiveSite = (env = process.env) => isProductionSite(env) || hasLiveStripeKey(env);

/**
 * May search engines list this site?
 *
 * @param {Object?} env defaults to process.env
 * @returns {boolean} true on production (or CAPESWAP_SEARCH_ENGINES=allow), false elsewhere
 */
const searchEnginesAllowed = (env = process.env) => {
  const choice = `${env.CAPESWAP_SEARCH_ENGINES || ''}`.trim().toLowerCase();
  if (choice === 'allow') {
    return true;
  }
  if (choice === 'block') {
    return false;
  }
  return isProductionSite(env);
};

// What robots.txt says on a site that search engines must not list
const BLOCKED_ROBOTS_TXT = [
  '# This copy of CapeSwap is not the public site. Search engines: please skip it.',
  'User-agent: *',
  'Disallow: /',
  '',
].join('\n');

/**
 * Express middleware: on a site that search engines must not list, every answer carries
 * "X-Robots-Tag: noindex, nofollow" (pages, pictures, files, everything). Null on production.
 */
const noIndexHeader = (env = process.env) =>
  searchEnginesAllowed(env)
    ? null
    : (req, res, next) => {
        res.set('X-Robots-Tag', 'noindex, nofollow');
        next();
      };

const hostWithoutPort = hostHeader => {
  const host = `${hostHeader || ''}`.trim().toLowerCase();
  if (host.startsWith('[')) {
    // [::1]:3000
    const end = host.indexOf(']');
    return end === -1 ? host : host.slice(0, end + 1);
  }
  return host.split(':')[0];
};

const isLocalHost = host => LOCAL_HOSTS.includes(host) || host.endsWith('.localhost');

const isExemptPath = path =>
  path === HEALTH_PATH || path.startsWith(`${HEALTH_PATH}/`) || path.startsWith('/.well-known/');

/**
 * Express middleware for CAPESWAP_REDIRECT_TO_ROOT_HOST=true: a request whose host is not the
 * main address's host goes to the same path (and query) on the main address. GET and HEAD get
 * a 301; other methods a 308, which keeps the method and the body.
 *
 * Never redirected: the health check, /.well-known/ files, and localhost.
 * Null (nothing to add) while the setting is off or the main address is missing.
 *
 * @param {Object?} env defaults to process.env
 * @returns {Function|null}
 */
const rootHostRedirect = (env = process.env) => {
  const root = rootUrlOf(env);
  if (!isTrue(env.CAPESWAP_REDIRECT_TO_ROOT_HOST) || !root) {
    return null;
  }
  const rootHost = root.hostname.toLowerCase();
  const rootOrigin = root.origin;
  return (req, res, next) => {
    // The Host header as the visitor sent it (not X-Forwarded-Host, which anyone can set)
    const host = hostWithoutPort(req.headers.host);
    if (!host || host === rootHost || isLocalHost(host) || isExemptPath(req.path)) {
      return next();
    }
    const status = ['GET', 'HEAD'].includes(req.method) ? 301 : 308;
    return res.redirect(status, `${rootOrigin}${req.originalUrl}`);
  };
};

/**
 * Express middleware: sends plain http visitors to https. It replaces express-enforces-ssl,
 * whose answer to a POST over http ("res.send(403, ...)") no longer works on Express 5 (it
 * answered 200 with the body "403"). GET and HEAD get a 301 to the same address on https;
 * anything else a real 403. The health check is never redirected.
 *
 * Behind Render, "secure" comes from the X-Forwarded-Proto header, so SERVER_SHARETRIBE_TRUST_PROXY
 * must be true there.
 */
const httpsRedirect = () => (req, res, next) => {
  if (req.secure || isExemptPath(req.path)) {
    return next();
  }
  if (['GET', 'HEAD'].includes(req.method)) {
    return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
  }
  return res
    .status(403)
    .type('text/plain')
    .send('Please use HTTPS when submitting data to this server.');
};

/**
 * GET /healthz: answers { ok: true } right away. It asks Sharetribe nothing, needs no
 * password, is never cached and says nothing about the server's settings.
 */
const healthCheck = (req, res) => {
  res
    .status(200)
    .set('Cache-Control', 'no-store')
    .json({ ok: true });
};

/**
 * Warnings for the server log at start-up, in plain words. Never a value of a setting.
 *
 * @param {Object?} env defaults to process.env
 * @returns {Array<string>}
 */
const startupWarnings = (env = process.env) => {
  const warnings = [];
  const hasBasicAuth =
    `${env.BASIC_AUTH_USERNAME || ''}`.trim().length > 0 &&
    `${env.BASIC_AUTH_PASSWORD || ''}`.trim().length > 0;
  if (isProductionSite(env) && hasBasicAuth) {
    warnings.push(
      'BASIC_AUTH_USERNAME and BASIC_AUTH_PASSWORD are set on the production address: every visitor is asked for a password. Remove both on the production service.'
    );
  }
  if (isProductionSite(env) && !searchEnginesAllowed(env)) {
    warnings.push(
      'CAPESWAP_SEARCH_ENGINES=block on the production address: search engines are told to skip the site.'
    );
  }
  if (!isProductionSite(env) && searchEnginesAllowed(env)) {
    warnings.push(
      'CAPESWAP_SEARCH_ENGINES=allow on a site that is not the production address: search engines may list it.'
    );
  }
  if (isProductionSite(env) && rootUrlOf(env)?.protocol !== 'https:') {
    warnings.push('The production address should start with https://.');
  }
  return warnings;
};

module.exports = {
  PRODUCTION_HOSTS,
  HEALTH_PATH,
  BLOCKED_ROBOTS_TXT,
  rootUrlOf,
  rootHostOf,
  isProductionSite,
  hasLiveStripeKey,
  isLiveSite,
  searchEnginesAllowed,
  noIndexHeader,
  rootHostRedirect,
  httpsRedirect,
  healthCheck,
  startupWarnings,
};
