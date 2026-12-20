/**
 * CapeSwap: the page security policy never carries "undefined" or an empty value.
 *
 * Until December 2026 the live header said
 *   connect-src 'self' https://flex-api.sharetribe.com undefined ...
 * because REACT_APP_SHARETRIBE_SDK_ASSET_CDN_BASE_URL is not set on Render. These tests build
 * the header the server really sends, in block mode and report mode, with every setting that
 * changes the policy both set and not set, and fail if any directive has such a value.
 */

// Every setting csp.js (or what it reads) looks at
const SETTINGS = [
  'REACT_APP_ENV',
  'REACT_APP_SHARETRIBE_SDK_BASE_URL',
  'REACT_APP_SHARETRIBE_SDK_ASSET_CDN_BASE_URL',
  'FILE_STORAGE_DOMAIN',
  'CHECKOUT_WALLETS',
  'CHECKOUT_WALLETS_EXPRESS',
  'PRIVATE_STORAGE_ENDPOINT',
  'PRIVATE_STORAGE_BUCKET',
  'PRIVATE_STORAGE_KEY_ID',
  'PRIVATE_STORAGE_SECRET',
];

const saved = {};
beforeEach(() => {
  SETTINGS.forEach(name => {
    saved[name] = process.env[name];
    delete process.env[name];
  });
});
afterEach(() => {
  SETTINGS.forEach(name => {
    if (saved[name] === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = saved[name];
    }
  });
});

// csp.js reads some settings when it is loaded, so each case loads its own copy
const loadCsp = settings => {
  Object.assign(process.env, settings);
  let module;
  jest.isolateModules(() => {
    module = require('./csp');
  });
  return module;
};

// The header the middleware sets: { headerName, text }
const header = (cspModule, reportOnly) => {
  const headers = {};
  const res = {
    locals: { cspNonce: 'testnonce' },
    setHeader: (name, value) => {
      headers[name.toLowerCase()] = value;
    },
    getHeader: name => headers[name.toLowerCase()],
  };
  cspModule.csp('/csp-report', reportOnly)({}, res, () => {});
  const name = reportOnly ? 'content-security-policy-report-only' : 'content-security-policy';
  return { name, text: headers[name] };
};

// What is wrong with a header: one line per directive with a bad value
const problems = text =>
  text
    .split(';')
    .map(part => part.trim())
    .filter(Boolean)
    .reduce((found, part) => {
      const [name, ...sources] = part.split(' ');
      // A source that is "undefined", "null", an empty word (two spaces) or nothing at all
      const bad = sources.filter(s => s === '' || /^(undefined|null)$/i.test(s));
      const isEmptyOnPurpose = name === 'upgrade-insecure-requests';
      if (bad.length > 0) {
        return found.concat(`${name}: ${JSON.stringify(bad)}`);
      }
      if (sources.length === 0 && !isEmptyOnPurpose) {
        return found.concat(`${name}: no sources`);
      }
      return found;
    }, []);

const PRIVATE_STORAGE = {
  PRIVATE_STORAGE_ENDPOINT: 'https://example-account.r2.cloudflarestorage.com',
  PRIVATE_STORAGE_BUCKET: 'capeswap-private',
  PRIVATE_STORAGE_KEY_ID: 'test-key-id',
  PRIVATE_STORAGE_SECRET: 'test-not-a-secret',
};

const CASES = {
  'nothing optional set (as on Render today)': {},
  'the asset address set': {
    REACT_APP_SHARETRIBE_SDK_ASSET_CDN_BASE_URL: 'https://assets-proxy.example.test',
  },
  'the asset address set to an empty value': { REACT_APP_SHARETRIBE_SDK_ASSET_CDN_BASE_URL: '' },
  'the asset address set to spaces': { REACT_APP_SHARETRIBE_SDK_ASSET_CDN_BASE_URL: '   ' },
  'wallet buttons on': { CHECKOUT_WALLETS: 'true', CHECKOUT_WALLETS_EXPRESS: 'true' },
  'private photo storage set': PRIVATE_STORAGE,
  'everything set': {
    REACT_APP_SHARETRIBE_SDK_BASE_URL: 'https://flex-api.sharetribe.com',
    REACT_APP_SHARETRIBE_SDK_ASSET_CDN_BASE_URL: 'https://assets-proxy.example.test',
    FILE_STORAGE_DOMAIN: 'files.example.test',
    CHECKOUT_WALLETS: 'true',
    CHECKOUT_WALLETS_EXPRESS: 'true',
    ...PRIVATE_STORAGE,
  },
};

describe('the security policy has no "undefined" or empty values', () => {
  Object.keys(CASES).forEach(label => {
    [false, true].forEach(reportOnly => {
      it(`${label}, ${reportOnly ? 'report mode' : 'block mode'}`, () => {
        const { name, text } = header(loadCsp(CASES[label]), reportOnly);
        expect(typeof text).toBe('string');
        expect(name).toBe(
          reportOnly ? 'content-security-policy-report-only' : 'content-security-policy'
        );
        expect(problems(text)).toEqual([]);
        expect(text).not.toMatch(/undefined|null/i);
      });
    });
  });

  it('keeps the Sharetribe addresses the site needs when the asset address is not set', () => {
    const { text } = header(loadCsp({}), false);
    const connect = text
      .split(';')
      .map(p => p.trim())
      .find(p => p.startsWith('connect-src '))
      .split(' ');
    expect(connect).toEqual(
      expect.arrayContaining(["'self'", 'https://flex-api.sharetribe.com', '*.st-api.com'])
    );
    // Block mode keeps upgrade-insecure-requests, an empty directive on purpose
    expect(text).toMatch(/(^|;)upgrade-insecure-requests(;|$)/);
  });

  it('lists the asset address when it is set', () => {
    const { text } = header(
      loadCsp({ REACT_APP_SHARETRIBE_SDK_ASSET_CDN_BASE_URL: 'https://assets-proxy.example.test' }),
      false
    );
    expect(text).toMatch(/connect-src [^;]*https:\/\/assets-proxy\.example\.test/);
  });

  it('withoutEmptyValues leaves out only the empty values', () => {
    const { withoutEmptyValues } = loadCsp({});
    const nonce = () => "'nonce-x'";
    expect(
      withoutEmptyValues({
        connectSrc: ["'self'", undefined, null, '', '  ', 'undefined', 'a.example.test'],
        scriptSrc: ["'self'", nonce],
        upgradeInsecureRequests: [],
      })
    ).toEqual({
      connectSrc: ["'self'", 'a.example.test'],
      scriptSrc: ["'self'", nonce],
      upgradeInsecureRequests: [],
    });
  });
});
