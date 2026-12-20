const helmet = require('helmet');
const crypto = require('crypto');
const { privateStorageOrigin } = require('./api-util/capeswapFirsts/privateStorage');
const { isBuyingOn } = require('./api-util/capeswapBuying/switches');

const dev = process.env.REACT_APP_ENV === 'development';
const self = "'self'";
const unsafeInline = "'unsafe-inline'";
const unsafeEval = "'unsafe-eval'";
const data = 'data:';
const blob = 'blob:';
const devImagesMaybe = dev ? ['*.localhost:8000'] : [];
const baseUrl = process.env.REACT_APP_SHARETRIBE_SDK_BASE_URL || 'https://flex-api.sharetribe.com';
// Asset Delivery API is using a different domain than other Sharetribe APIs
// cdn.st-api.com
// If assetCdnBaseUrl is used to initialize SDK (for proxy purposes), then that URL needs to be in CSP
const assetCdnBaseUrl = process.env.REACT_APP_SHARETRIBE_SDK_ASSET_CDN_BASE_URL;
const fileStorageDomain =
  process.env.FILE_STORAGE_DOMAIN || 'sharetribe-prod-core-files.s3.eu-west-1.amazonaws.com';

exports.generateCSPNonce = (req, res, next) => {
  // Asynchronously generate a unique nonce for each request.
  crypto.randomBytes(32, (err, randomBytes) => {
    if (err) {
      // If there was a problem, bail.
      next(err);
    } else {
      // Save the nonce, as a hex string, to `res.locals` for later.
      res.locals.cspNonce = randomBytes.toString('hex');
      next();
    }
  });
};

// Default CSP whitelist.
//
// NOTE: Do not change these in the customizations, make custom
// additions within the exported function in the bottom of this file.
const defaultDirectives = {
  baseUri: [self],
  defaultSrc: [self],
  childSrc: [blob],
  connectSrc: [
    self,
    baseUrl,
    assetCdnBaseUrl,
    fileStorageDomain,
    '*.st-api.com',
    'maps.googleapis.com',
    'places.googleapis.com',
    '*.tiles.mapbox.com',
    'api.mapbox.com',
    'events.mapbox.com',

    // Imgix (e.g. fetch/XHR of hosted assets; img-src alone is not enough)
    // Chrome seems to fetch icons through /site.webmanifest
    '*.imgix.net',
    'sharetribe.imgix.net', // Safari 9.1 didn't recognize asterisk rule.

    // Google Analytics
    // TODO: Signals support needs more work
    // https://developers.google.com/tag-platform/security/guides/csp
    '*.google-analytics.com',
    '*.analytics.google.com',
    '*.googletagmanager.com',
    '*.g.doubleclick.net',
    '*.google.com',

    // Plausible analytics
    'plausible.io',
    '*.plausible.io',

    'fonts.googleapis.com',

    'sentry.io',
    '*.sentry.io',
    '*.stripe.com',
  ],
  fontSrc: [self, data, 'assets-sharetribecom.sharetribe.com', 'fonts.gstatic.com'],
  formAction: [self],
  frameSrc: [
    self,
    '*.stripe.com',
    '*.youtube-nocookie.com',
    'https://bid.g.doubleclick.net',
    'https://td.doubleclick.net',
  ],
  imgSrc: [
    self,
    data,
    blob,
    ...devImagesMaybe,
    '*.imgix.net',
    'sharetribe.imgix.net', // Safari 9.1 didn't recognize asterisk rule.

    // Styleguide placeholder images
    'picsum.photos',
    '*.picsum.photos',

    'api.mapbox.com',
    'maps.googleapis.com',
    '*.gstatic.com',
    '*.googleapis.com',
    '*.ggpht.com',

    // Giphy
    '*.giphy.com',

    // Google Analytics
    '*.google-analytics.com',
    '*.analytics.google.com',
    '*.googletagmanager.com',
    '*.g.doubleclick.net',
    '*.google.com',
    'google.com',

    // Youtube (static image)
    '*.ytimg.com',

    // Stripe
    '*.stripe.com',
  ],
  scriptSrc: [
    self,
    (req, res) => `'nonce-${res.locals.cspNonce}'`,
    unsafeEval,
    'maps.googleapis.com',
    'api.mapbox.com',
    '*.googletagmanager.com',
    '*.google-analytics.com',
    'www.googleadservices.com',
    '*.g.doubleclick.net',
    'js.stripe.com',
    // Plausible analytics
    'plausible.io',
  ],
  styleSrc: [self, unsafeInline, 'fonts.googleapis.com', 'api.mapbox.com'],
};

// CapeSwap Apple Pay and Google Pay (Build 2): the addresses Stripe's wallet button talks to and
// opens its sheets from, as listed in Sharetribe's Payment Request Button guide:
// https://www.sharetribe.com/docs/how-to/payments/payment-request-button/
const WALLET_HOSTS = {
  connectSrc: ['*.google.com', '*.stripe.com', '*.stripe.network', 'api.stripe.com'],
  frameSrc: [
    '*.google.com',
    '*.stripe.com',
    '*.stripe.network',
    'js.stripe.com',
    'hooks.stripe.com',
  ],
};

// CHECKOUT_WALLETS_EXPRESS: Stripe's Express Checkout Element may start its frames and scripts
// from other names under js.stripe.com. These are the ones Stripe's own list for Stripe.js has
// that the lists above do not: https://docs.stripe.com/security/guide#content-security-policy
const EXPRESS_HOSTS = {
  frameSrc: ['*.js.stripe.com'],
  scriptSrc: ['*.js.stripe.com'],
};

// Stripe's published list for Stripe.js (https://docs.stripe.com/security/guide#content-security-policy,
// checked December 18, 2026) has one address the lists above miss: script-src *.js.stripe.com
// (Stripe.js may start its parts from other names under js.stripe.com). The rest of that list is
// already allowed: frame-src *.stripe.com covers js.stripe.com, *.js.stripe.com and
// hooks.stripe.com (3-D Secure), connect-src *.stripe.com covers api.stripe.com (and q.stripe.com,
// r.stripe.com), and maps.googleapis.com is in both. Stripe payment links, the customer portal and
// Klarna's page are whole-page visits (links and redirects), which the policy doesn't limit.
const STRIPE_JS_HOSTS = {
  scriptSrc: ['*.js.stripe.com'],
};

// CapeSwap: a setting that isn't set must not be written into the header. Without this,
// REACT_APP_SHARETRIBE_SDK_ASSET_CDN_BASE_URL (only needed when Sharetribe's asset address goes
// through a proxy, which CapeSwap doesn't use) came out as "undefined" in connect-src.
const isSource = value =>
  typeof value === 'function' ||
  (typeof value === 'string' &&
    value.trim() !== '' &&
    !['undefined', 'null'].includes(value.trim()));

/**
 * Every directive with its empty values left out. A directive that is meant to be empty, such as
 * upgrade-insecure-requests, stays empty.
 *
 * @param {Object} directives { name: [sources] }
 * @returns {Object} the same names, only real sources
 */
const withoutEmptyValues = directives =>
  Object.keys(directives).reduce(
    (all, name) => ({ ...all, [name]: (directives[name] || []).filter(isSource) }),
    {}
  );
exports.withoutEmptyValues = withoutEmptyValues;

// The hosts a list gains, each one once
const withHosts = (directives, changed, hosts) =>
  Object.keys(hosts).reduce((all, name) => {
    const now = all[name] || directives[name] || [self];
    const added = hosts[name].filter(host => !now.includes(host));
    return { ...all, [name]: now.concat(added) };
  }, changed);

/**
 * The directives the wallet button adds. Only while CHECKOUT_WALLETS is on: while it is off the
 * policy is what it was before. With CHECKOUT_WALLETS_EXPRESS on as well, the two names of
 * Stripe's newer button are added.
 *
 * @param {Object} directives the directives so far
 * @param {Object?} env the server's settings (tests)
 * @returns {Object} only the directives that change
 */
const walletDirectives = (directives, env = process.env) => {
  if (!isBuyingOn('checkoutWallets', env)) {
    return {};
  }
  const changed = withHosts(directives, {}, WALLET_HOSTS);
  return isBuyingOn('checkoutWalletsExpress', env)
    ? withHosts(directives, changed, EXPRESS_HOSTS)
    : changed;
};
exports.walletDirectives = walletDirectives;

/**
 * Middleware for creating a Content Security Policy
 *
 * @param {String} reportUri URL where the browser will POST the
 * policy violation reports
 *
 * @param {Boolean} reportOnly In the report mode, requests are only
 * reported to the report URL instead of blocked
 */
const cspDirectives = (reportUri, reportOnly) => {
  // ================ START CUSTOM CSP URLs ================ //

  // Add custom CSP whitelisted URLs here. See commented example
  // below. For format specs and examples, see:
  // https://content-security-policy.com/

  // Example: extend default img directive with custom domain
  // const { imgSrc = [self] } = defaultDirectives;
  // const exampleImgSrc = imgSrc.concat('my-custom-domain.example.com');

  // CapeSwap 20 Firsts: receipts and return close-ups are shown through 5-minute links to the
  // private photo storage (PRIVATE_STORAGE_ENDPOINT), so pages may show pictures from there.
  const privateStorage = privateStorageOrigin();

  // CapeSwap: the one address of Stripe's own list that the template's lists miss
  const stripeDirectives = withHosts(defaultDirectives, {}, STRIPE_JS_HOSTS);
  const withStripe = { ...defaultDirectives, ...stripeDirectives };

  const customDirectives = {
    // Example: Add custom directive override
    // imgSrc: exampleImgSrc,
    ...(privateStorage ? { imgSrc: defaultDirectives.imgSrc.concat(privateStorage) } : {}),
    ...stripeDirectives,
    // CapeSwap Apple Pay and Google Pay (nothing while CHECKOUT_WALLETS is off)
    ...walletDirectives(withStripe),
  };

  // ================ END CUSTOM CSP URLs ================ //

  // Helmet v4 expects every value to be iterable so strings or booleans are not supported directly
  // If we want to add block-all-mixed-content directive we need to add empty array to directives
  // See Helmet's default directives:
  // https://github.com/helmetjs/helmet/blob/bdb09348c17c78698b0c94f0f6cc6b3968cd43f9/middlewares/content-security-policy/index.ts#L51

  const directives = withoutEmptyValues(
    Object.assign({ reportUri: [reportUri] }, defaultDirectives, customDirectives)
  );
  if (!reportOnly && !dev) {
    directives.upgradeInsecureRequests = [];
  }
  return directives;
};
exports.cspDirectives = cspDirectives;

exports.csp = (reportUri, reportOnly) => {
  const directives = cspDirectives(reportUri, reportOnly);

  // See: https://helmetjs.github.io/docs/csp/
  return helmet.contentSecurityPolicy({
    useDefaults: false,
    directives,
    reportOnly,
  });
};
