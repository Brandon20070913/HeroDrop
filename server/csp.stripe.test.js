/**
 * CapeSwap: the page security policy (block mode) allows everything Stripe's own published list
 * asks for (https://docs.stripe.com/security/guide#content-security-policy): card fields
 * (Stripe.js), 3-D Secure (hooks.stripe.com), and, while CHECKOUT_WALLETS is on, Apple Pay and
 * Google Pay. Checked on the header the server really sends.
 */
const { csp } = require('./csp');

const SETTINGS = ['CHECKOUT_WALLETS', 'CHECKOUT_WALLETS_EXPRESS'];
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

// The policy header the middleware sets, as { directive: [sources] }
const policy = () => {
  const headers = {};
  const res = {
    locals: { cspNonce: 'testnonce' },
    setHeader: (name, value) => {
      headers[name.toLowerCase()] = value;
    },
    getHeader: name => headers[name.toLowerCase()],
  };
  csp('/csp-report', false)({}, res, () => {});
  const header = headers['content-security-policy'];
  return header.split(';').reduce((all, part) => {
    const [name, ...sources] = part.trim().split(/\s+/);
    return { ...all, [name]: sources };
  }, {});
};

const hostOf = source => source.replace(/^https?:\/\//, '').replace(/\/.*$/, '');

// Does this list of sources allow the host (or, for "*.x", every name under x)?
const allows = (sources = [], wanted) => {
  const host = hostOf(wanted);
  return sources.map(hostOf).some(source => {
    if (source === host) {
      return true;
    }
    if (source.startsWith('*.')) {
      const tail = source.slice(1); // ".stripe.com"
      return host.endsWith(tail) && host.length > tail.length;
    }
    return false;
  });
};

// Stripe's list for Stripe.js (December 18, 2026)
const STRIPE_JS = {
  'connect-src': ['https://api.stripe.com', 'https://maps.googleapis.com'],
  'frame-src': ['https://*.js.stripe.com', 'https://js.stripe.com', 'https://hooks.stripe.com'],
  'script-src': ['https://*.js.stripe.com', 'https://js.stripe.com', 'https://maps.googleapis.com'],
};

describe('the page security policy and Stripe', () => {
  it("allows every address of Stripe's list for Stripe.js (card fields, 3-D Secure)", () => {
    const p = policy();
    Object.entries(STRIPE_JS).forEach(([directive, hosts]) => {
      hosts.forEach(host =>
        expect([directive, host, allows(p[directive], host)]).toEqual([directive, host, true])
      );
    });
  });

  it("allows Stripe's own small calls and pictures (q.stripe.com, r.stripe.com)", () => {
    const p = policy();
    expect(allows(p['connect-src'], 'q.stripe.com')).toBe(true);
    expect(allows(p['connect-src'], 'r.stripe.com')).toBe(true);
    expect(allows(p['img-src'], 'q.stripe.com')).toBe(true);
  });

  it('blocks, and keeps its nonce for the page scripts', () => {
    const p = policy();
    expect(p['script-src']).toContain("'nonce-testnonce'");
    expect(p['default-src']).toEqual(["'self'"]);
  });

  it('adds the wallet addresses only while CHECKOUT_WALLETS is on', () => {
    expect(allows(policy()['frame-src'], 'm.stripe.network')).toBe(false);
    process.env.CHECKOUT_WALLETS = 'true';
    const p = policy();
    expect(allows(p['frame-src'], 'm.stripe.network')).toBe(true);
    expect(allows(p['frame-src'], 'pay.google.com')).toBe(true);
    expect(allows(p['connect-src'], 'pay.google.com')).toBe(true);
    expect(allows(p['connect-src'], 'm.stripe.network')).toBe(true);
    // and still everything of Stripe.js
    Object.entries(STRIPE_JS).forEach(([directive, hosts]) => {
      hosts.forEach(host => expect(allows(p[directive], host)).toBe(true));
    });
  });

  it("lists Stripe's script address once, with the newer wallet button on too", () => {
    process.env.CHECKOUT_WALLETS = 'true';
    process.env.CHECKOUT_WALLETS_EXPRESS = 'true';
    const p = policy();
    expect(p['script-src'].filter(s => s === '*.js.stripe.com')).toHaveLength(1);
    expect(p['frame-src'].filter(s => s === '*.js.stripe.com')).toHaveLength(1);
  });
});
