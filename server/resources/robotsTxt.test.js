/**
 * CapeSwap robots.txt: search engines are allowed on production (with the sitemap on the www
 * address) and told to skip everything on staging and on a computer.
 */
const fs = require('fs');
const path = require('path');
const { Writable } = require('stream');

const ENV_NAMES = [
  'REACT_APP_MARKETPLACE_ROOT_URL',
  'REACT_APP_SHARETRIBE_USING_SSL',
  'CAPESWAP_SEARCH_ENGINES',
];
const saved = {};
beforeEach(() => {
  ENV_NAMES.forEach(name => {
    saved[name] = process.env[name];
    delete process.env[name];
  });
});
afterEach(() => {
  ENV_NAMES.forEach(name => {
    if (saved[name] === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = saved[name];
    }
  });
});

// The robots.txt route, loaded fresh with the given settings. Sharetribe is never asked: the
// marketplace's access settings are "not found" (a public marketplace).
const loadRoute = env => {
  Object.assign(process.env, env);
  let route;
  jest.isolateModules(() => {
    jest.doMock('../api-util/sdk.js', () => ({
      getSdk: () => ({}),
      fetchAccessControlAsset: () =>
        Promise.reject(Object.assign(new Error('nf'), { status: 404 })),
    }));
    route = require('./robotsTxt');
  });
  return route;
};

// A response that collects what is written to it, sent at once or streamed
const fakeResponse = () => {
  let resolveDone;
  const done = new Promise(resolve => {
    resolveDone = resolve;
  });
  const chunks = [];
  const res = new Writable({
    write(chunk, encoding, next) {
      chunks.push(Buffer.from(chunk));
      next();
    },
  });
  res.headers = {};
  res.set = (name, value) => {
    if (typeof name === 'object') {
      Object.assign(res.headers, name);
    } else {
      res.headers[name] = value;
    }
    return res;
  };
  res.send = body => {
    resolveDone({ headers: res.headers, body: `${body}` });
    return res;
  };
  res.on('finish', () =>
    resolveDone({ headers: res.headers, body: Buffer.concat(chunks).toString() })
  );
  return { res, done };
};

const robotsFor = env => {
  const route = loadRoute(env);
  const { res, done } = fakeResponse();
  route({}, res);
  return done;
};

describe('robots.txt', () => {
  it('on staging: disallows everything and names no sitemap', async () => {
    const { body } = await robotsFor({
      REACT_APP_MARKETPLACE_ROOT_URL: 'https://herodrop-staging-55jfd.onrender.com',
      REACT_APP_SHARETRIBE_USING_SSL: 'true',
    });
    expect(body).toMatch(/^User-agent: \*$/m);
    expect(body).toMatch(/^Disallow: \/$/m);
    expect(body).not.toMatch(/Sitemap/i);
  });

  it('on a computer: disallows everything', async () => {
    const { body } = await robotsFor({ REACT_APP_MARKETPLACE_ROOT_URL: 'http://localhost:3053' });
    expect(body).toMatch(/^Disallow: \/$/m);
  });

  it('on production: allows the public pages and points at the sitemap on www', async () => {
    const { body } = await robotsFor({
      REACT_APP_MARKETPLACE_ROOT_URL: 'https://www.capeswap.com',
      REACT_APP_SHARETRIBE_USING_SSL: 'true',
    });
    expect(body).toMatch(/^Sitemap: https:\/\/www\.capeswap\.com\/sitemap-index\.xml$/m);
    expect(body).toMatch(/^Disallow: \/inbox$/m);
    // The whole site is not closed for everyone (only AI training bots are)
    const everyone = body.split('User-agent: *')[1];
    expect(everyone).not.toMatch(/^Disallow: \/$/m);
  });

  it('asks no search engine to slow down, in any version of the file (RR-8)', () => {
    ['robots.txt', 'robotsPrivateMarketplace.txt', 'robotsTxt.js'].forEach(file => {
      expect(fs.readFileSync(path.join(__dirname, file), 'utf8')).not.toMatch(/crawl-?delay/i);
    });
  });

  it('follows CAPESWAP_SEARCH_ENGINES=block on production and =allow elsewhere', async () => {
    const blocked = await robotsFor({
      REACT_APP_MARKETPLACE_ROOT_URL: 'https://www.capeswap.com',
      REACT_APP_SHARETRIBE_USING_SSL: 'true',
      CAPESWAP_SEARCH_ENGINES: 'block',
    });
    expect(blocked.body).toMatch(/^Disallow: \/$/m);

    const allowed = await robotsFor({
      REACT_APP_MARKETPLACE_ROOT_URL: 'https://herodrop-staging-55jfd.onrender.com',
      REACT_APP_SHARETRIBE_USING_SSL: 'true',
      CAPESWAP_SEARCH_ENGINES: 'allow',
    });
    expect(allowed.body).toMatch(/^Sitemap: https:\/\/herodrop-staging-55jfd\.onrender\.com\//m);
  });
});
