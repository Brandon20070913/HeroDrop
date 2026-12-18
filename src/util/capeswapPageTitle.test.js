import { withSiteName, followsTitleRule } from './capeswapPageTitle';

describe('withSiteName', () => {
  it('adds the site name to a page title that does not have it', () => {
    expect(withSiteName('Request a new password', 'CapeSwap')).toBe(
      'Request a new password | CapeSwap'
    );
    expect(withSiteName('Page not found', 'CapeSwap')).toBe('Page not found | CapeSwap');
  });

  it('leaves a title that already ends with the site name', () => {
    expect(withSiteName('Hearts | CapeSwap', 'CapeSwap')).toBe('Hearts | CapeSwap');
    expect(withSiteName('Batman | Signed | CapeSwap', 'CapeSwap')).toBe(
      'Batman | Signed | CapeSwap'
    );
  });

  it('fix round 2: puts the page name first and the site name last, once', () => {
    expect(withSiteName('CapeSwap | Buy and Sell Superhero Collectibles', 'CapeSwap')).toBe(
      'Buy and Sell Superhero Collectibles | CapeSwap'
    );
    expect(withSiteName('Search results for x | CapeSwap | 4 results', 'CapeSwap')).toBe(
      'Search results for x | CapeSwap'
    );
    expect(withSiteName('Why collectors pick CapeSwap', 'CapeSwap')).toBe(
      'Why collectors pick CapeSwap | CapeSwap'
    );
    expect(withSiteName('Hearts | CapeSwap | CapeSwap', 'CapeSwap')).toBe('Hearts | CapeSwap');
  });

  it('copes with a missing title or name', () => {
    expect(withSiteName('', 'CapeSwap')).toBe('CapeSwap');
    expect(withSiteName(undefined, 'CapeSwap')).toBe('CapeSwap');
    expect(withSiteName('CapeSwap', 'CapeSwap')).toBe('CapeSwap');
    expect(withSiteName('Page not found', '')).toBe('Page not found');
  });
});

describe('followsTitleRule', () => {
  it('says yes to "Page name | CapeSwap" only', () => {
    expect(followsTitleRule('Sold items | CapeSwap', 'CapeSwap')).toBe(true);
    expect(followsTitleRule('CapeSwap', 'CapeSwap')).toBe(false);
    expect(followsTitleRule('', 'CapeSwap')).toBe(false);
    expect(followsTitleRule(' | CapeSwap', 'CapeSwap')).toBe(false);
    expect(followsTitleRule('Post a new listing | Listing details', 'CapeSwap')).toBe(false);
  });
});
