import fs from 'fs';
import path from 'path';

import {
  importLinkProps,
  isListingStartPath,
  isSellFormPath,
  sellLinkProps,
} from './capeswapSellLink';

describe('sellLinkProps(): where "Start selling" and "Sell" go', () => {
  it('takes a signed-in member to the sell form, also from the Sell page', () => {
    ['/', '/sell', '/premium', '/l/new'].forEach(pathname =>
      expect(sellLinkProps({ isAuthenticated: true, pathname })).toEqual({
        name: 'NewListingPage',
        to: {},
      })
    );
  });

  it('takes a visitor to the Sell page, never to the sell form (it answers 401)', () => {
    ['/', '/s', '/premium', '/sell-something', undefined].forEach(pathname =>
      expect(sellLinkProps({ isAuthenticated: false, pathname })).toEqual({
        name: 'SellPage',
        to: {},
      })
    );
  });

  it('on the Sell page itself, takes a visitor to sign up, and on to the sell form after', () => {
    ['/sell', '/sell/'].forEach(pathname =>
      expect(sellLinkProps({ isAuthenticated: false, pathname })).toEqual({
        name: 'SignupPage',
        to: { state: { from: '/l/new' } },
      })
    );
  });
});

describe('importLinkProps(): where "Import your eBay listings" goes', () => {
  it('takes a member to the import tool, and a visitor to sign up first', () => {
    expect(importLinkProps({ isAuthenticated: true })).toEqual({
      name: 'CapeSwapEbayImportPage',
      to: {},
    });
    expect(importLinkProps({ isAuthenticated: false })).toEqual({
      name: 'SignupPage',
      to: { state: { from: '/import-listings' } },
    });
  });
});

describe('isSellFormPath() and isListingStartPath()', () => {
  it('know the sell form and the import tool, with or without a search', () => {
    expect(isSellFormPath('/l/new')).toBe(true);
    expect(isSellFormPath('/sell')).toBe(false);
    expect(isListingStartPath('/l/new')).toBe(true);
    expect(isListingStartPath('/import-listings')).toBe(true);
    expect(isListingStartPath('/account')).toBe(false);
    expect(isListingStartPath(undefined)).toBe(false);
  });
});

describe('every sell link goes through this helper', () => {
  // A link straight to the sell form gives a signed-out visitor a 401 page. These places may have
  // one: only a signed-in member sees them, or they are not a link at all.
  const ALLOWED = [
    'containers/ManageListingsPage/ManageListingsPage.js',
    'containers/ProfilePage/ProfilePage.js',
    'containers/CapeSwapEbayImportPage/EbayImportView.js',
    'containers/CapeSwapShopSetupPage/CapeSwapShopSetupPage.js',
    'routing/routeConfiguration.js',
    'util/capeswapSellLink.js',
  ];
  const SRC = path.join(__dirname, '..');
  const sourceFiles = dir =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return entry.name === 'translations' ? [] : sourceFiles(file);
      }
      return /\.js$/.test(entry.name) && !/\.(test|example)\.js$/.test(entry.name) ? [file] : [];
    });

  it('no other file links to the sell form itself', () => {
    const direct = sourceFiles(SRC)
      .filter(file => {
        const text = fs.readFileSync(file, 'utf8');
        return (
          /<(NamedLink|NamedRedirect)[^>]*name="NewListingPage"/.test(text) ||
          /(href|to)=["{`'"]+\/l\/new/.test(text) ||
          /name: 'NewListingPage'/.test(text)
        );
      })
      .map(file => path.relative(SRC, file));
    expect(direct.filter(file => !ALLOWED.includes(file))).toEqual([]);
  });
});
