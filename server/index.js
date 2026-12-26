/**
 * This is the main server to run the production application.
 *
 * Running the server requires that `npm run build` is run so that the
 * production JS bundle can be imported.
 *
 * This server renders the requested URL in the server side for
 * performance, SEO, etc., and properly handles redirects, HTTP status
 * codes, and serving the static assets.
 *
 * When the application is loaded in a browser, the client side app
 * takes control and all the functionality such as routing is handled
 * in the client.
 */

// This enables nice stacktraces from the minified production bundle
require('source-map-support').install();

// Configure process.env with .env.* files
require('./env').configureEnv();

// Setup Sentry
// Note 1: This needs to happen before other express requires
// Note 2: this doesn't use instrument.js file but log.js
const log = require('./log');

const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const bodyParser = require('body-parser');
const path = require('path');
const passport = require('passport');

const auth = require('./auth');
const apiRouter = require('./apiRouter');
const stripeAccountWebhook = require('./api/capeswapStripeAccountWebhook');
const stripeMembershipWebhook = require('./api/capeswapMembershipWebhook');
const stripeDisputeWebhook = require('./api/capeswapDisputeWebhook');
const capeswapLabelsWebhook = require('./api/capeswapLabelsWebhook');
const wellKnownRouter = require('./wellKnownRouter');
const webmanifestResourceRoute = require('./resources/webmanifest');
const faviconRoute = require('./resources/favicon');
const robotsTxtRoute = require('./resources/robotsTxt');
const sitemapResourceRoute = require('./resources/sitemap');
const { getExtractors } = require('./importer');
const renderer = require('./renderer');
const dataLoader = require('./dataLoader');
// New 12 (1): the visitor's picked language (a cookie), so the page is drawn in it
const { LANGUAGE_COOKIE } = require('../src/util/capeswapLanguagesCore');
const { generateCSPNonce, csp } = require('./csp');
const sdkUtils = require('./api-util/sdk');
const { getSDKProxy } = require('./api-util/sdkCacheProxy');
const { startSellerStats } = require('./api-util/capeswapSellerStats');
const { checkConsoleFees } = require('./api-util/capeswapMoneyCheck');
const { startEventWatcher } = require('./api-util/capeswapEvents');
const { startDeliveryWatch } = require('./api-util/capeswapLaunchBasics/deliveryWatch');
const { startReturnWatch } = require('./api-util/capeswapClaims/returnWatch');
const { startUnshippedAlert } = require('./api-util/capeswapSellerReliability/unshippedAlert');
const { startCartReminder } = require('./api-util/capeswapCartReminder/job');
const { startListingStats } = require('./api-util/capeswapListingStats');
const { startAwayMode } = require('./api-util/capeswapAway');
const { startRewardsJob } = require('./api-util/capeswapNew12/rewardsJob');
const { startPrivateMove } = require('./api-util/capeswapMembership/privateMove');
const { startNotesMove } = require('./api-util/capeswapPrivate/move');
const { startPriceCheck } = require('./api-util/capeswapPriceCheck');
const { startAlerts } = require('./api-util/capeswapAlerts');
const { checkLabelsSetup } = require('./api-util/capeswapLabels/setup');
const capeswapSite = require('./api-util/capeswapSite');

const buildPath = path.resolve(__dirname, '..', 'build');
const dev = process.env.REACT_APP_ENV === 'development';
const PORT = parseInt(process.env.PORT, 10);
const redirectSSL =
  process.env.SERVER_SHARETRIBE_REDIRECT_SSL != null
    ? process.env.SERVER_SHARETRIBE_REDIRECT_SSL
    : process.env.REACT_APP_SHARETRIBE_USING_SSL;
const REDIRECT_SSL = redirectSSL === 'true';
const TRUST_PROXY = process.env.SERVER_SHARETRIBE_TRUST_PROXY || null;
const CSP = process.env.REACT_APP_CSP;
const cspReportUrl = '/csp-report';
const cspEnabled = CSP === 'block' || CSP === 'report';

// Without these, something will break for sure
const MANDATORY_ENV_VARIABLES = [
  'REACT_APP_SHARETRIBE_SDK_CLIENT_ID',
  'SHARETRIBE_SDK_CLIENT_SECRET',
  'REACT_APP_MARKETPLACE_NAME',
  'REACT_APP_MARKETPLACE_ROOT_URL',
];
const isEmpty = value => value == null || (value.hasOwnProperty('length') && value.length === 0);
const checkEnvVariables = variables => {
  const missingEnvVariables = variables.filter(v => isEmpty(process.env?.[v]));
  if (missingEnvVariables.length > 0) {
    console.error(`Required environment variable is not set: ${missingEnvVariables.join(', ')}`);
    process.exit(9);
  }
};
checkEnvVariables(MANDATORY_ENV_VARIABLES);

const app = express();

const errorPage500 = fs.readFileSync(path.join(buildPath, '500.html'), 'utf-8');
const errorPage404 = fs.readFileSync(path.join(buildPath, '404.html'), 'utf-8');

// Filter out bot requests that scan websites for php vulnerabilities
// from paths like /asdf/index.php, //cms/wp-includes/wlwmanifest.xml, etc.
// There's no need to pass those to React app rendering as it causes unnecessary asset fetches.
// Note: you might want to do this on the edge server instead.
app.use(
  /.*(\.php|\.php7|\/wp-.*\/.*|cgi-bin.*|htdocs\.rar|htdocs\.zip|root\.7z|root\.rar|root\.zip|www\.7z|www\.rar|wwwroot\.7z)$/,
  (req, res) => {
    return res.status(404).send(errorPage404);
  }
);

// The helmet middleware sets various HTTP headers to improve security.
// See: https://www.npmjs.com/package/helmet
// Helmet 4 doesn't disable CSP by default so we need to do that explicitly.
// If csp is enabled we will add that separately.

app.use(
  helmet({
    contentSecurityPolicy: false,
    referrerPolicy: {
      policy: 'origin',
    },
  })
);

// CapeSwap health check (GET /healthz): answers { ok: true } before every other check below
// (the host redirect, https, staging's password), so Render's health check always reaches it.
// It asks Sharetribe nothing and is never cached.
app.get(capeswapSite.HEALTH_PATH, capeswapSite.healthCheck);

// CapeSwap search engines: on every site but production (or with CAPESWAP_SEARCH_ENGINES=block)
// every answer says "X-Robots-Tag: noindex, nofollow", and robots.txt disallows everything.
const noIndexHeader = capeswapSite.noIndexHeader();
if (noIndexHeader) {
  app.use(noIndexHeader);
}

// CapeSwap main address: with CAPESWAP_REDIRECT_TO_ROOT_HOST=true, a visitor on another host
// (for example capeswap.com) goes to the same page on the main address's host
// (www.capeswap.com) with a 301. Never the health check, /.well-known/ or localhost.
const rootHostRedirect = capeswapSite.rootHostRedirect();
if (rootHostRedirect) {
  app.use(rootHostRedirect);
}

if (cspEnabled) {
  app.use(generateCSPNonce);

  // When a CSP directive is violated, the browser posts a JSON body
  // to the defined report URL and we need to parse this body.
  //
  // CapeSwap AI: requests to /api/ai/ are skipped here. They carry photos, which are bigger than
  // this parser's 100 KB limit, and they have their own parser with its own limit
  // (server/api/capeswap-ai.js). Every other request is parsed exactly as before.
  // CapeSwap seller reliability, Build 4: Stripe's notice is skipped too, its signature is
  // checked on the body exactly as sent (server/api/capeswapStripeAccountWebhook.js). The same for
  // Stripe's membership notices (server/api/capeswapMembershipWebhook.js) and dispute notices
  // (server/api/capeswapDisputeWebhook.js).
  const cspReportBodyParser = bodyParser.json({
    type: ['json', 'application/csp-report'],
  });
  app.use((req, res, next) =>
    req.path.startsWith('/api/ai/') ||
    req.path === stripeAccountWebhook.PATH ||
    req.path === stripeMembershipWebhook.PATH ||
    req.path === stripeDisputeWebhook.PATH
      ? next()
      : cspReportBodyParser(req, res, next)
  );

  // CSP can be turned on in report or block mode. In report mode, the
  // browser checks the policy and calls the report URL when the
  // policy is violated, but doesn't block any requests. In block
  // mode, the browser also blocks the requests.

  // In Helmet 4,supplying functions as directive values is not supported.
  // That's why we need to create own middleware function that calls the Helmet's middleware function
  const reportOnly = CSP === 'report';
  app.use((req, res, next) => {
    csp(cspReportUrl, reportOnly)(req, res, next);
  });
}

// Redirect HTTP to HTTPS if REDIRECT_SSL is `true`.
// This also works behind reverse proxies (load balancers) as they are for example used by Heroku.
// In such cases, however, the TRUST_PROXY parameter has to be set (see below)
//
// CapeSwap: the same rule as express-enforces-ssl (a GET or HEAD goes to https with a 301), in
// server/api-util/capeswapSite.js. That package's answer to a POST over http no longer works
// on Express 5 (it answered 200 with the body "403"); this one answers a real 403. The health
// check is never redirected.
//
if (REDIRECT_SSL) {
  app.use(capeswapSite.httpsRedirect());
}

// Set the TRUST_PROXY when running the app behind a reverse proxy.
//
// For example, when running the app in Heroku, set TRUST_PROXY to `true`.
//
// Read more: https://expressjs.com/en/guide/behind-proxies.html
//
if (TRUST_PROXY === 'true') {
  app.enable('trust proxy');
} else if (TRUST_PROXY === 'false') {
  app.disable('trust proxy');
} else if (TRUST_PROXY !== null) {
  app.set('trust proxy', TRUST_PROXY);
}

app.use(compression());
app.use(
  '/static',
  express.static(path.join(buildPath, 'static'), {
    setHeaders: (res, path) => {
      const isMain = path.match(
        /^\/.*static\/(js|css)\/main\.[a-z0-9]+\.(css|js|css\.map|js\.map)$/g
      );
      const isChunk = path.match(
        /^\/.*static\/(js|css)\/.*\.[a-z0-9]+\.chunk\.(css|js|css\.map|js\.map)$/g
      );
      const isMapboxSDK = path.match(
        /^\/.*static\/scripts\/mapbox\/mapbox-sdk@0.16.2\/mapbox-sdk\.min\.js$/g
      );

      if (isMain || isChunk || isMapboxSDK) {
        // cache for one year
        res.setHeader('Cache-Control', 'public, max-age=31557600');
      }
    },
  })
);
app.use(cookieParser());

// We don't serve favicon.ico from root. PNG images are used instead for icons through link elements.
// CapeSwap (A6): a browser that still asks (a page without those link elements) is sent to the
// Console favicon, or gets 204, instead of a 404 console error. See resources/favicon.js.
app.get('/favicon.ico', faviconRoute);

// robots.txt is generated by resources/robotsTxt.js
// It creates the sitemap URL with the correct marketplace URL
app.get('/robots.txt', robotsTxtRoute);

// CapeSwap (Rival Radar fixes, round 1): /sitemap.xml is where search engines and tools look
// first. The real sitemap is /sitemap-index.xml, so send them there for good (301).
app.get('/sitemap.xml', (req, res) => res.redirect(301, '/sitemap-index.xml'));

// Handle different sitemap-* resources. E.g. /sitemap-index.xml
app.get('/sitemap-:resource', sitemapResourceRoute);

// Generate web app manifest
// When developing with "yarn run dev",
// you can reach the manifest from http://localhost:3500/site.webmanifest
// The corresponding <link> element is set in src/components/Page/Page.js
app.get('/site.webmanifest', webmanifestResourceRoute);

// These .well-known/* endpoints will be enabled if you are using this template as OIDC proxy
// https://www.sharetribe.com/docs/cookbook-social-logins-and-sso/setup-open-id-connect-proxy/
// We need to handle these endpoints separately so that they are accessible by Sharetribe backend
// even if you have enabled basic authentication e.g. in staging environment.
app.use('/.well-known', wellKnownRouter);

// CapeSwap Say-it search: one log line when the basic authentication below (staging's password)
// turns a Say-it search away, to tell that apart from a search that never left the browser.
// Nothing about the request is logged.
app.use('/api/ai/search', (req, res, next) => {
  res.on('finish', () => {
    if (res.statusCode === 401 && res.getHeader('WWW-Authenticate')) {
      console.log('[capeswap-say-it] {"result":"password-check"}'); // eslint-disable-line no-console
    }
  });
  next();
});

// CapeSwap seller reliability, Build 4: Stripe's notice that a seller's payout details changed.
// Before staging's password check below (Stripe can't type the password), and read as sent
// (Stripe's signature is checked on the exact bytes). It answers 404 while Build 4 is off.
app.post(
  stripeAccountWebhook.PATH,
  express.raw({ type: 'application/json', limit: '256kb' }),
  (req, res) => stripeAccountWebhook.webhook(req, res)
);

// CapeSwap memberships: Stripe's notices about Premium and Gold (joined, changed, cancelled,
// refunded, renewing). Before staging's password check below, read as sent (Stripe's signature
// is checked on the exact bytes). 503 until STRIPE_MEMBERSHIP_WEBHOOK_SECRET is set.
app.post(
  stripeMembershipWebhook.PATH,
  express.raw({ type: 'application/json', limit: '256kb' }),
  (req, res) => stripeMembershipWebhook.webhook(req, res)
);

// CapeSwap protection suite: Stripe's notices about bank disputes. Before staging's password check
// below, read as sent (Stripe's signature is checked on the exact bytes). 404 while
// PROTECT_CHARGEBACKS is off.
app.post(
  stripeDisputeWebhook.PATH,
  express.raw({ type: 'application/json', limit: '256kb' }),
  (req, res) => stripeDisputeWebhook.webhook(req, res)
);

// CapeSwap labels, Build 5: the label company's tracking updates. Before staging's password
// check below (the label company can't type the password); CapeSwap's own token in the address
// keeps others out. It answers 404 while CapeSwap labels are off. It only saves the tracking
// status on the order: it never starts an order step or a payout.
app.post(capeswapLabelsWebhook.PATH, express.json({ limit: '64kb' }), (req, res) =>
  capeswapLabelsWebhook.webhook(req, res)
);

// Use basic authentication when not in dev mode. This is
// intentionally after the static middleware and /.well-known
// endpoints as those will bypass basic auth.
if (!dev) {
  const USERNAME = process.env.BASIC_AUTH_USERNAME;
  const PASSWORD = process.env.BASIC_AUTH_PASSWORD;
  const hasUsername = typeof USERNAME === 'string' && USERNAME.length > 0;
  const hasPassword = typeof PASSWORD === 'string' && PASSWORD.length > 0;

  // If BASIC_AUTH_USERNAME and BASIC_AUTH_PASSWORD have been set - let's use them
  if (hasUsername && hasPassword) {
    app.use(auth.basicAuth(USERNAME, PASSWORD));
  }
}

// Initialize Passport.js  (http://www.passportjs.org/)
// Passport is authentication middleware for Node.js
// We use passport to enable authenticating with
// a 3rd party identity provider (e.g. Facebook or Google)
app.use(passport.initialize());

// Server-side routes that do not render the application
app.use('/api', apiRouter);

const noCacheHeaders = {
  'Cache-control': 'no-cache, no-store, must-revalidate',
};

app.get('/{*splat}', async (req, res) => {
  if (req.url.startsWith('/static/')) {
    // The express.static middleware only handles static resources
    // that it finds, otherwise passes them through. However, we don't
    // want to render the app for missing static resources and can
    // just return 404 right away.
    return res.status(404).send('Static asset not found.');
  }

  if (req.url === '/_status.json') {
    return res.status(200).send({ status: 'ok' });
  }

  const context = {};

  // Until we have a better plan for caching dynamic content and we
  // make sure that no sensitive data can appear in the prefetched
  // data, let's disable response caching altogether.
  res.set(noCacheHeaders);

  // Get chunk extractors from node and web builds
  // https://loadable-components.com/docs/api-loadable-server/#chunkextractor
  const { nodeExtractor, webExtractor } = getExtractors();

  // Server-side entrypoint provides us the functions for server-side data loading and rendering
  const nodeEntrypoint = nodeExtractor.requireEntrypoint();
  const { default: renderApp, ...appInfo } = nodeEntrypoint;

  // Note: Check ttl (time-to-live) and maxBytes (10MB by default for cached data) from sdkCacheProxy.js
  // You could also define maxBytes based on free memory: const maxBytes = os.freemem() * 0.5;
  const sharetribeSDK = sdkUtils.getSdk(req, res);
  const sdk = getSDKProxy(sharetribeSDK);

  res.locals.beforeLoadDataTimestamp = Date.now();

  dataLoader
    .loadData(req.url, sdk, appInfo, { languageCookie: req.cookies?.[LANGUAGE_COOKIE] })
    .then(data => {
      res.locals.timestampAfterLoadData = Date.now();
      const cspNonce = cspEnabled ? res.locals.cspNonce : null;

      return renderer.render(req.url, context, data, renderApp, webExtractor, cspNonce);
    })
    .then(html => {
      res.locals.timestampAfterRender = Date.now();

      if (dev) {
        // Simple logging to inspect the SSR behavior against localhost:4000 (yarn run dev-server)
        const debugData = {
          url: req.url,
          context,
          loadDataMs: res.locals.timestampAfterLoadData - res.locals.beforeLoadDataTimestamp,
          renderingMs: res.locals.timestampAfterRender - res.locals.timestampAfterLoadData,
        };
        console.log(`\nRender info:\n${JSON.stringify(debugData, null, '  ')}`); // eslint-disable-line no-console
      }

      if (context.unauthorized) {
        // Routes component injects the context.unauthorized when the
        // user isn't logged in to view the page that requires
        // authentication.
        sdk.authInfo().then(authInfo => {
          if (authInfo && authInfo.isAnonymous === false) {
            // It looks like the user is logged in.
            // Full verification would require actual call to API
            // to refresh the access token
            res.status(200).send(html);
          } else {
            // Current token is anonymous.
            res.status(401).send(html);
          }
        });
      } else if (context.forbidden) {
        res.status(403).send(html);
      } else if (context.url) {
        // React Router injects the context.url if a redirect was rendered
        res.redirect(context.url);
      } else if (context.notfound) {
        // NotFoundPage component injects the context.notfound when a
        // 404 should be returned
        res.status(404).send(html);
      } else {
        res.send(html);
      }
    })
    .catch(e => {
      log.error(e, 'server-side-render-failed', undefined, { route: log.routeOf(req) });
      res.status(500).send(errorPage500);
    });
});

// Set error handler. If Sentry is set up, all error responses
// will be logged there.
// CapeSwap: then one short log line per error, and the 500 page (server/log.js).
log.setupExpressErrorHandler(app, { errorPage500 });

if (cspEnabled) {
  // Dig out the value of the given CSP report key from the request body.
  const reportValue = (req, key) => {
    const report = req.body ? req.body['csp-report'] : null;
    return report && report[key] ? report[key] : key;
  };

  // Handler for CSP violation reports.
  app.post(cspReportUrl, (req, res) => {
    const effectiveDirective = reportValue(req, 'effective-directive');
    const blockedUri = reportValue(req, 'blocked-uri');
    const msg = `CSP: ${effectiveDirective} doesn't allow ${blockedUri}`;
    log.error(new Error(msg), 'csp-violation');
    res.status(204).end();
  });
}

const server = app.listen(PORT, () => {
  const mode = dev ? 'development' : 'production';
  console.log(`Listening to port ${PORT} in ${mode} mode`); // eslint-disable-line no-console
  // CapeSwap: plain-words warnings about settings that don't fit this site (for example
  // staging's password on the production address). Never a setting's value.
  capeswapSite.startupWarnings().forEach(warning => {
    console.warn(`[capeswap-site] WARNING: ${warning}`); // eslint-disable-line no-console
  });
  if (dev) {
    console.log(`Open http://localhost:${PORT}/ and start hacking!\n`); // eslint-disable-line no-console
  }
  // CapeSwap: keep sellers' sales count, Trusted Seller badge, rating and shipping time up to
  // date. Off unless its switch and keys are set (server/api-util/capeswapSellerStats/settings.js).
  startSellerStats();
  // CapeSwap event watcher: ONE job that reads Sharetribe's events (listings, chat messages)
  // and runs the checks that are switched on: the knockoff word check, keeping a listing under
  // review closed, the 20 Firsts guards, and the 22 features' safety rules. It remembers where
  // it stopped after a restart (server/api-util/capeswapEvents/). Off unless the Integration
  // API keys are set and a check is on.
  startEventWatcher();
  // CapeSwap Cart reminder email (22 features, 11): one look an hour at the carts. Off until
  // an email service is set (server/api-util/capeswapEmail/sender.js).
  startCartReminder();
  // CapeSwap listing stats (fix #33): saves view counts, reads hearts
  startListingStats();
  // CapeSwap away mode (fix #34): opens listings again when a seller's away date comes
  startAwayMode();
  // CapeSwap launch basics, Build 5: asks the carriers (Shippo) once an hour which shipped
  // orders were delivered. Off unless Build 5 is on and SHIPPO_API_KEY is set.
  startDeliveryWatch();
  // CapeSwap sealed item protection: once an hour, returns that tracking shows delivered, and the
  // outcome of claims a timer closed. Off unless CLAIMS_FROM_PROCESS_VERSION is set.
  startReturnWatch();
  // CapeSwap seller reliability, Build 6: once a day, the owner's list of paid orders not
  // shipped after 7 days. It only reads orders. Off unless Build 6 is on.
  startUnshippedAlert();
  // CapeSwap Rewards (new 12, 12): every few minutes, writes on each newly completed order what
  // it earned. Off unless NEW12_REWARDS_ENABLED and the Integration API keys are set.
  startRewardsJob();
  // CapeSwap memberships: moves billing records an older version saved in the public part of an
  // account to its private part, then stops. Off unless the Integration API keys are set.
  startPrivateMove();
  // CapeSwap private notes: takes what an older version noted about members and listings out of
  // the public part of the account or listing, then stops. Same keys.
  startNotesMove();
  // CapeSwap Price Check (Build 5): every few hours, reads the completed orders of the last 12
  // months and writes each one's sold record. Off unless PRICE_CHECK is "true" and the
  // Integration API keys are set.
  startPriceCheck();
  // CapeSwap alerts (Build 7): every few minutes, sends the alert emails whose time has come
  // (one a day for each alert, 3 a day for each member). New listings reach it through the
  // event watcher above. Off unless ALERTS is "true" and the Integration API keys are set.
  startAlerts();
  // CapeSwap labels: one line in the log saying whether labels are on, or why not (a missing,
  // refused or live key). Never the key. Quiet while CAPESWAP_LABELS_ENABLED is off.
  checkLabelsSetup();
  // CapeSwap: compare the fees in Console with src/config/configMoney.js and log a warning
  // when they differ. It only reads, and never stops the server.
  checkConsoleFees();
});

// Graceful shutdown:
// https://expressjs.com/en/advanced/healthcheck-graceful-shutdown.html
['SIGINT', 'SIGTERM'].forEach(signal => {
  process.on(signal, () => {
    console.log('Shutting down...'); // eslint-disable-line no-console
    server.close(() => {
      console.log('Server shut down.'); // eslint-disable-line no-console
    });
  });
});
