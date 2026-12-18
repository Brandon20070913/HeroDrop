import { walletScrollBehavior } from './capeswapWallets';

// CapeSwap Apple Pay and Google Pay: how the page moves to the wallet button or its message

describe('walletScrollBehavior', () => {
  const realMatchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = realMatchMedia;
  });

  it('is smooth by default', () => {
    window.matchMedia = jest.fn(() => ({ matches: false }));
    expect(walletScrollBehavior()).toBe('smooth');
    expect(window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
  });

  it('is at once for a buyer who asked their device for less motion', () => {
    window.matchMedia = jest.fn(() => ({ matches: true }));
    expect(walletScrollBehavior()).toBe('auto');
  });

  it('is smooth in a browser that cannot be asked', () => {
    window.matchMedia = undefined;
    expect(walletScrollBehavior()).toBe('smooth');
    window.matchMedia = jest.fn(() => {
      throw new Error('not here');
    });
    expect(walletScrollBehavior()).toBe('smooth');
  });
});
