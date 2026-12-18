/**
 * CapeSwap: which site is this (production or not), the health check, the main-address and
 * https redirects, search engines, and the start-up warnings.
 */
const http = require('http');
const express = require('express');
const site = require('./capeswapSite');
const auth = require('../auth');

const PRODUCTION = {
  REACT_APP_MARKETPLACE_ROOT_URL: 'https://www.capeswap.com',
  REACT_APP_STRIPE_PUBLISHABLE_KEY: 'pk_live_example',
};
const STAGING = {
  REACT_APP_MARKETPLACE_ROOT_URL: 'https://herodrop-staging-55jfd.onrender.com',
  REACT_APP_STRIPE_PUBLISHABLE_KEY: 'pk_test_example',
  BASIC_AUTH_USERNAME: 'someone',
  BASIC_AUTH_PASSWORD: 'something',
  REACT_APP_CSP: 'block',
};
const LOCAL = { REACT_APP_MARKETPLACE_ROOT_URL: 'http://localhost:3053' };

// One request to a small app, with any Host header (fetch can't set it)
const request = (app, { path = '/', method = 'GET', headers = {} } = {}) =>
  new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const { port } = server.address();
      const req = http.request({ port, path, method, headers }, res => {
        let body = '';
        res.on('data', chunk => (body += chunk));
        res.on('end', () => {
          server.close();
          resolve({ status: res.statusCode, headers: res.headers, body });
        });
      });
      req.on('error', e => {
        server.close();
        reject(e);
      });
      req.end();
    });
  });

describe('which site is this', () => {
  it('is production only on capeswap.com and www.capeswap.com', () => {
    expect(site.isProductionSite(PRODUCTION)).toBe(true);
    expect(site.isProductionSite({ REACT_APP_MARKETPLACE_ROOT_URL: 'https://capeswap.com/' })).toBe(
      true
    );
    expect(
      site.isProductionSite({ REACT_APP_MARKETPLACE_ROOT_URL: 'https://WWW.CapeSwap.com' })
    ).toBe(true);
    expect(site.isProductionSite(STAGING)).toBe(false);
    expect(site.isProductionSite(LOCAL)).toBe(false);
    expect(site.isProductionSite({})).toBe(false);
    expect(site.isProductionSite({ REACT_APP_MARKETPLACE_ROOT_URL: 'not an address' })).toBe(false);
    // Look-alikes are not production
    expect(
      site.isProductionSite({ REACT_APP_MARKETPLACE_ROOT_URL: 'https://capeswap.com.evil.example' })
    ).toBe(false);
    expect(
      site.isProductionSite({ REACT_APP_MARKETPLACE_ROOT_URL: 'https://staging.capeswap.com' })
    ).toBe(false);
  });

  it('counts a live Stripe key as live, wherever the site is', () => {
    expect(site.isLiveSite(PRODUCTION)).toBe(true);
    expect(site.isLiveSite({ ...LOCAL, REACT_APP_STRIPE_PUBLISHABLE_KEY: 'pk_live_x' })).toBe(true);
    expect(site.isLiveSite(STAGING)).toBe(false);
    expect(site.isLiveSite(LOCAL)).toBe(false);
  });
});

describe('search engines', () => {
  it('are allowed on production and blocked on staging and locally', () => {
    expect(site.searchEnginesAllowed(PRODUCTION)).toBe(true);
    expect(site.searchEnginesAllowed(STAGING)).toBe(false);
    expect(site.searchEnginesAllowed(LOCAL)).toBe(false);
    expect(site.searchEnginesAllowed({})).toBe(false);
  });

  it('follow CAPESWAP_SEARCH_ENGINES when it says allow or block', () => {
    expect(site.searchEnginesAllowed({ ...PRODUCTION, CAPESWAP_SEARCH_ENGINES: 'block' })).toBe(
      false
    );
    expect(site.searchEnginesAllowed({ ...STAGING, CAPESWAP_SEARCH_ENGINES: ' Allow ' })).toBe(
      true
    );
    // Anything else: the address decides
    expect(site.searchEnginesAllowed({ ...STAGING, CAPESWAP_SEARCH_ENGINES: 'yes' })).toBe(false);
    expect(site.searchEnginesAllowed({ ...PRODUCTION, CAPESWAP_SEARCH_ENGINES: '' })).toBe(true);
  });

  it('adds X-Robots-Tag: noindex to every answer, except on production', async () => {
    expect(site.noIndexHeader(PRODUCTION)).toBe(null);
    const app = express();
    app.use(site.noIndexHeader(STAGING));
    app.get('/l/item/1', (req, res) => res.send('page'));
    const res = await request(app, { path: '/l/item/1' });
    expect(res.headers['x-robots-tag']).toBe('noindex, nofollow');
  });

  it('robots.txt off production disallows everything and names no sitemap', () => {
    expect(site.BLOCKED_ROBOTS_TXT).toMatch(/^User-agent: \*$/m);
    expect(site.BLOCKED_ROBOTS_TXT).toMatch(/^Disallow: \/$/m);
    expect(site.BLOCKED_ROBOTS_TXT).not.toMatch(/Sitemap/i);
  });
});

describe('the health check', () => {
  it('answers 200 { ok: true }, never cached', async () => {
    const app = express();
    app.get(site.HEALTH_PATH, site.healthCheck);
    const res = await request(app, { path: '/healthz' });
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ ok: true });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it("answers before staging's password, the host redirect and the https redirect", async () => {
    // The same order as server/index.js
    const app = express();
    app.enable('trust proxy');
    app.get(site.HEALTH_PATH, site.healthCheck);
    app.use(
      site.rootHostRedirect({ ...PRODUCTION, CAPESWAP_REDIRECT_TO_ROOT_HOST: 'true' }) ||
        ((req, res, next) => next())
    );
    app.use(site.httpsRedirect());
    app.use(auth.basicAuth('someone', 'something'));
    app.get('/', (req, res) => res.send('home'));

    // Render's health check: plain http, the apex host, no password
    const health = await request(app, { path: '/healthz', headers: { host: 'capeswap.com' } });
    expect(health.status).toBe(200);
    expect(JSON.parse(health.body)).toEqual({ ok: true });

    // Every other page still asks for the password
    const page = await request(app, {
      path: '/',
      headers: { host: 'www.capeswap.com', 'x-forwarded-proto': 'https' },
    });
    expect(page.status).toBe(401);
  });
});

describe('the main-address redirect (CAPESWAP_REDIRECT_TO_ROOT_HOST)', () => {
  const ON = { ...PRODUCTION, CAPESWAP_REDIRECT_TO_ROOT_HOST: 'true' };
  const appWith = env => {
    const app = express();
    const redirect = site.rootHostRedirect(env);
    if (redirect) {
      app.use(redirect);
    }
    app.all('/{*splat}', (req, res) => res.send('page'));
    return app;
  };

  it('is off without the setting, and on staging', () => {
    expect(site.rootHostRedirect(PRODUCTION)).toBe(null);
    expect(site.rootHostRedirect({ ...PRODUCTION, CAPESWAP_REDIRECT_TO_ROOT_HOST: 'yes' })).toBe(
      null
    );
    expect(site.rootHostRedirect(STAGING)).toBe(null);
    expect(site.rootHostRedirect({ CAPESWAP_REDIRECT_TO_ROOT_HOST: 'true' })).toBe(null);
  });

  it('sends the apex to the same page on www with a 301, query kept', async () => {
    const res = await request(appWith(ON), {
      path: '/l/spider-man/123?from=search',
      headers: { host: 'capeswap.com' },
    });
    expect(res.status).toBe(301);
    expect(res.headers.location).toBe('https://www.capeswap.com/l/spider-man/123?from=search');
  });

  it('keeps the method of a POST with a 308', async () => {
    const res = await request(appWith(ON), {
      path: '/api/something',
      method: 'POST',
      headers: { host: 'capeswap.com' },
    });
    expect(res.status).toBe(308);
    expect(res.headers.location).toBe('https://www.capeswap.com/api/something');
  });

  it('leaves the main host alone, with or without a port', async () => {
    const res = await request(appWith(ON), { path: '/', headers: { host: 'www.capeswap.com' } });
    expect(res.status).toBe(200);
    const withPort = await request(appWith(ON), {
      path: '/',
      headers: { host: 'WWW.capeswap.com:443' },
    });
    expect(withPort.status).toBe(200);
  });

  it('never redirects the health check, /.well-known/ or localhost', async () => {
    const app = appWith(ON);
    expect(
      (await request(app, { path: '/healthz', headers: { host: 'capeswap.com' } })).status
    ).toBe(200);
    expect(
      (await request(app, {
        path: '/.well-known/apple-developer-merchantid-domain-association',
        headers: { host: 'capeswap.com' },
      })).status
    ).toBe(200);
    expect((await request(app, { path: '/', headers: { host: 'localhost:3053' } })).status).toBe(
      200
    );
    expect((await request(app, { path: '/', headers: { host: '127.0.0.1:3053' } })).status).toBe(
      200
    );
  });

  it('uses the Host header, not X-Forwarded-Host (anyone can send that)', async () => {
    const res = await request(appWith(ON), {
      path: '/',
      headers: { host: 'www.capeswap.com', 'x-forwarded-host': 'evil.example' },
    });
    expect(res.status).toBe(200);
  });
});

describe('the https redirect', () => {
  const appWith = () => {
    const app = express();
    app.enable('trust proxy');
    app.use(site.httpsRedirect());
    app.all('/{*splat}', (req, res) => res.send('page'));
    return app;
  };

  it('sends a plain http GET to https with a 301', async () => {
    const res = await request(appWith(), {
      path: '/s?q=lego',
      headers: { host: 'www.capeswap.com', 'x-forwarded-proto': 'http' },
    });
    expect(res.status).toBe(301);
    expect(res.headers.location).toBe('https://www.capeswap.com/s?q=lego');
  });

  it('answers a real 403 to a POST over plain http', async () => {
    const res = await request(appWith(), {
      path: '/api/x',
      method: 'POST',
      headers: { host: 'www.capeswap.com' },
    });
    expect(res.status).toBe(403);
  });

  it('lets https through (Render says so in X-Forwarded-Proto) and never moves the health check', async () => {
    const app = appWith();
    const secure = await request(app, {
      path: '/',
      headers: { host: 'www.capeswap.com', 'x-forwarded-proto': 'https' },
    });
    expect(secure.status).toBe(200);
    const health = await request(app, { path: '/healthz', headers: { host: 'www.capeswap.com' } });
    expect(health.status).toBe(200);
  });
});

describe('start-up warnings', () => {
  it("warns when staging's password is set on the production address", () => {
    const warnings = site.startupWarnings({
      ...PRODUCTION,
      BASIC_AUTH_USERNAME: 'user-value-123',
      BASIC_AUTH_PASSWORD: 'password-value-456',
    });
    expect(warnings.join(' ')).toMatch(/BASIC_AUTH_USERNAME and BASIC_AUTH_PASSWORD/);
    // Never a value
    expect(warnings.join(' ')).not.toMatch(/user-value-123|password-value-456/);
  });

  it('is quiet on staging as it is today, and on production without a password', () => {
    expect(site.startupWarnings(STAGING)).toEqual([]);
    expect(site.startupWarnings(PRODUCTION)).toEqual([]);
    expect(site.startupWarnings(LOCAL)).toEqual([]);
  });

  it('warns about a search engine choice that does not fit the site', () => {
    expect(site.startupWarnings({ ...PRODUCTION, CAPESWAP_SEARCH_ENGINES: 'block' })).toHaveLength(
      1
    );
    expect(site.startupWarnings({ ...STAGING, CAPESWAP_SEARCH_ENGINES: 'allow' })).toHaveLength(1);
  });
});
