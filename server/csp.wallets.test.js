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
