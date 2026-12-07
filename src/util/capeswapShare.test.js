import { profileShareUrl, shareTargets } from './capeswapShare';

describe('share links', () => {
  it('links to the profile, or straight to its Collection tab', () => {
    expect(profileShareUrl('https://capeswap.com', 'abc')).toBe('https://capeswap.com/u/abc');
    expect(profileShareUrl('https://capeswap.com/', 'abc', { collection: true })).toBe(
      'https://capeswap.com/u/abc?tab=collection'
    );
  });

  it('offers X, Facebook and Reddit with the link and text in the address', () => {
    const url = 'https://capeswap.com/u/abc';
    const targets = shareTargets({ url, text: '@vaultkid on CapeSwap' });
    expect(targets.map(t => t.id)).toEqual(['x', 'facebook', 'reddit']);
    targets.forEach(t => {
      expect(t.href).toContain(encodeURIComponent(url));
      expect(t.href.startsWith('https://')).toBe(true);
    });
    expect(targets[0].href).toContain(encodeURIComponent('@vaultkid on CapeSwap'));
  });
});
