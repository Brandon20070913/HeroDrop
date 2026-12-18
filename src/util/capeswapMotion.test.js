import { scrollBehaviorNow } from './capeswapMotion';

// CapeSwap: how a page moves to a message, a field or a part of a form

describe('scrollBehaviorNow', () => {
  const realMatchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = realMatchMedia;
  });

  it('is smooth by default', () => {
    window.matchMedia = jest.fn(() => ({ matches: false }));
    expect(scrollBehaviorNow()).toBe('smooth');
    expect(window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
  });

  it('is at once for a buyer who asked their device for less motion', () => {
    window.matchMedia = jest.fn(() => ({ matches: true }));
    expect(scrollBehaviorNow()).toBe('auto');
  });

  it('is smooth in a browser that cannot be asked', () => {
    window.matchMedia = undefined;
    expect(scrollBehaviorNow()).toBe('smooth');
    window.matchMedia = jest.fn(() => {
      throw new Error('not here');
    });
    expect(scrollBehaviorNow()).toBe('smooth');
  });
});
