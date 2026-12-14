import {
  returnPathOf,
  authLinkTo,
  rememberAfterEmailConfirm,
  peekAfterEmailConfirm,
  forgetAfterEmailConfirm,
} from './capeswapAuthReturn';

// User friction #28: signing in or up comes back to the page people were on
describe('capeswapAuthReturn', () => {
  beforeEach(() => window.localStorage.clear());

  it('comes back to the page, without the open phone menu', () => {
    expect(
      returnPathOf({ pathname: '/l/cape/123', search: '?mobilemenu=open&x=1', hash: '#photos' })
    ).toBe('/l/cape/123?x=1#photos');
    expect(authLinkTo({ pathname: '/cart', search: '' })).toEqual({ state: { from: '/cart' } });
  });

  it('keeps the way back when moving between the sign-in pages', () => {
    expect(authLinkTo({ pathname: '/signup', search: '', state: { from: '/cart' } })).toEqual({
      state: { from: '/cart' },
    });
  });

  it('does not come back to the home page or the sign-in pages', () => {
    ['/', '/login', '/signup', '/signup/buyer', '/reset-password', '/verify-email'].forEach(
      pathname => expect(authLinkTo({ pathname, search: '' })).toEqual({})
    );
  });

  it('remembers where a new member was going until their email address is confirmed', () => {
    rememberAfterEmailConfirm('/l/cape/123');
    expect(peekAfterEmailConfirm()).toBe('/l/cape/123');
    forgetAfterEmailConfirm();
    expect(peekAfterEmailConfirm()).toBeNull();
  });

  it('only remembers pages on this site, for 7 days', () => {
    rememberAfterEmailConfirm('https://elsewhere.example/x');
    expect(peekAfterEmailConfirm()).toBeNull();
    rememberAfterEmailConfirm('//elsewhere.example/x');
    expect(peekAfterEmailConfirm()).toBeNull();

    const now = Date.now();
    rememberAfterEmailConfirm('/cart', now);
    expect(peekAfterEmailConfirm(now + 6 * 864e5)).toBe('/cart');
    expect(peekAfterEmailConfirm(now + 8 * 864e5)).toBeNull();
  });
});
