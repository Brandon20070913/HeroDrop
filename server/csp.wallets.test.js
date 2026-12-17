/**
 * CapeSwap Apple Pay and Google Pay: what the wallet button adds to the page security list.
 */
const { walletDirectives } = require('./csp');

const BEFORE = {
  connectSrc: ["'self'", '*.google.com', '*.stripe.com'],
  frameSrc: ["'self'", '*.stripe.com'],
  imgSrc: ["'self'"],
};

describe('the wallet button and the page security list', () => {
  it('changes nothing while CHECKOUT_WALLETS is off', () => {
    expect(walletDirectives(BEFORE, {})).toEqual({});
    expect(walletDirectives(BEFORE, { CHECKOUT_WALLETS: 'false' })).toEqual({});
    expect(walletDirectives(BEFORE, { CHECKOUT_FAST: 'true' })).toEqual({});
  });

  it("adds the addresses of Sharetribe's guide while it is on, each one once", () => {
    const changed = walletDirectives(BEFORE, { CHECKOUT_WALLETS: 'true' });
    expect(Object.keys(changed).sort()).toEqual(['connectSrc', 'frameSrc']);
    expect(changed.connectSrc).toEqual([
      "'self'",
      '*.google.com',
      '*.stripe.com',
      '*.stripe.network',
      'api.stripe.com',
    ]);
    expect(changed.frameSrc).toEqual([
      "'self'",
      '*.stripe.com',
      '*.google.com',
      '*.stripe.network',
      'js.stripe.com',
      'hooks.stripe.com',
    ]);
  });

  it('keeps everything that was allowed before', () => {
    const changed = walletDirectives(BEFORE, { CHECKOUT_WALLETS: 'true' });
    BEFORE.connectSrc.forEach(host => expect(changed.connectSrc).toContain(host));
    BEFORE.frameSrc.forEach(host => expect(changed.frameSrc).toContain(host));
  });
});

// Stripe's newer button (CHECKOUT_WALLETS_EXPRESS) draws itself from one more address
describe("Stripe's newer wallet button and the page security list", () => {
  const BOTH = { CHECKOUT_WALLETS: 'true', CHECKOUT_WALLETS_EXPRESS: 'true' };
  const WITH_SCRIPTS = { ...BEFORE, scriptSrc: ["'self'", 'js.stripe.com'] };

  it('changes nothing while its own switch is off: the list is the one of CHECKOUT_WALLETS', () => {
    const walletsOnly = walletDirectives(WITH_SCRIPTS, { CHECKOUT_WALLETS: 'true' });
    expect(Object.keys(walletsOnly).sort()).toEqual(['connectSrc', 'frameSrc']);
    expect(
      walletDirectives(WITH_SCRIPTS, {
        CHECKOUT_WALLETS: 'true',
        CHECKOUT_WALLETS_EXPRESS: 'false',
      })
    ).toEqual(walletsOnly);
  });

  it('changes nothing without CHECKOUT_WALLETS: there is no button then', () => {
    expect(walletDirectives(WITH_SCRIPTS, { CHECKOUT_WALLETS_EXPRESS: 'true' })).toEqual({});
    expect(
      walletDirectives(WITH_SCRIPTS, {
        CHECKOUT_WALLETS: 'false',
        CHECKOUT_WALLETS_EXPRESS: 'true',
      })
    ).toEqual({});
  });

  it("adds the address of Stripe's guide for frames and scripts while both are on, once", () => {
    const walletsOnly = walletDirectives(WITH_SCRIPTS, { CHECKOUT_WALLETS: 'true' });
    const changed = walletDirectives(WITH_SCRIPTS, BOTH);
    expect(Object.keys(changed).sort()).toEqual(['connectSrc', 'frameSrc', 'scriptSrc']);
    expect(changed.connectSrc).toEqual(walletsOnly.connectSrc);
    expect(changed.frameSrc).toEqual([...walletsOnly.frameSrc, '*.js.stripe.com']);
    expect(changed.scriptSrc).toEqual(["'self'", 'js.stripe.com', '*.js.stripe.com']);
    // Asked twice, nothing is listed twice
    const again = walletDirectives({ ...WITH_SCRIPTS, ...changed }, BOTH);
    expect(again.frameSrc).toEqual(changed.frameSrc);
    expect(again.scriptSrc).toEqual(changed.scriptSrc);
  });

  it('keeps everything that was allowed before', () => {
    const changed = walletDirectives(WITH_SCRIPTS, BOTH);
    WITH_SCRIPTS.connectSrc.forEach(host => expect(changed.connectSrc).toContain(host));
    WITH_SCRIPTS.frameSrc.forEach(host => expect(changed.frameSrc).toContain(host));
    WITH_SCRIPTS.scriptSrc.forEach(host => expect(changed.scriptSrc).toContain(host));
  });
});
