import { withSiteName } from './capeswapPageTitle';

describe('withSiteName', () => {
  it('adds the site name to a page title that does not have it', () => {
    expect(withSiteName('Request a new password', 'CapeSwap')).toBe(
      'Request a new password | CapeSwap'
    );
    expect(withSiteName('Page not found', 'CapeSwap')).toBe('Page not found | CapeSwap');
  });

  it('leaves a title that already names the site', () => {
    expect(withSiteName('Hearts | CapeSwap', 'CapeSwap')).toBe('Hearts | CapeSwap');
    expect(withSiteName('CapeSwap | Buy and Sell Superhero Collectibles', 'CapeSwap')).toBe(
      'CapeSwap | Buy and Sell Superhero Collectibles'
    );
    expect(withSiteName('CapeSwap', 'CapeSwap')).toBe('CapeSwap');
    expect(withSiteName('@vaultkid on CapeSwap', 'CapeSwap')).toBe('@vaultkid on CapeSwap');
    expect(withSiteName('Why collectors pick CapeSwap', 'CapeSwap')).toBe(
      'Why collectors pick CapeSwap'
    );
  });

  it('copes with a missing title or name', () => {
    expect(withSiteName('', 'CapeSwap')).toBe('CapeSwap');
    expect(withSiteName(undefined, 'CapeSwap')).toBe('CapeSwap');
    expect(withSiteName('Page not found', '')).toBe('Page not found');
  });
});
