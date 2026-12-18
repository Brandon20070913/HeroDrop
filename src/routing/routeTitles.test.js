/**
 * @jest-environment node
 */

/**
 * Fix round 2, fix 5: every route in routeConfiguration.js has a tab title "Page name |
 * CapeSwap". This loads every route the way the server does (signed out, so members-only pages
 * come out empty, as they do for everyone on the server) and fails when a title is empty or
 * only the site's name.
 */
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { getHostedConfiguration } from '../util/testHelpers';
import defaultConfig from '../config/configDefault';
import { mergeConfig } from '../config/mergeConfig';
import { ServerApp } from '../app';
import configureStore from '../store';
import routeConfiguration from './routeConfiguration';
import { ROUTE_TITLE_KEYS, routeTitleId } from './routeTitles';
import en from '../translations/en.json';

const appConfig = mergeConfig(getHostedConfiguration(), defaultConfig);
const SITE = appConfig.marketplaceName;
const routes = routeConfiguration(appConfig.layout, appConfig.accessControl);

const titleOf = url => {
  const helmetContext = {};
  ReactDOMServer.renderToString(
    <ServerApp
      url={url}
      context={{}}
      helmetContext={helmetContext}
      store={configureStore({})}
      appConfig={appConfig}
    />
  );
  // The <title> tag's text, as the server puts it in the page
  const tag = helmetContext.helmet.title.toString();
  const match = tag.match(/<title[^>]*>([\s\S]*)<\/title>/);
  return match ? match[1].replace(/&amp;/g, '&').replace(/&#x27;/g, "'") : '';
};

const SAMPLE_PARAMS = {
  slug: 'x-men-1',
  id: '00000000-0000-4000-8000-000000000001',
  pageId: 'about',
  listingType: 'comics',
  variant: 'pending-approval',
  type: 'edit',
  tab: 'details',
  returnURLType: 'success',
  userType: 'seller',
  group: 'Typography',
  component: 'Button',
  example: 'Default',
  missingAccessRight: 'posting-rights',
};
const INBOX_PARAMS = { tab: 'sales' };

const urlOf = route => {
  const params = route.name === 'InboxPage' ? { ...SAMPLE_PARAMS, ...INBOX_PARAMS } : SAMPLE_PARAMS;
  return route.path
    .replace(/:([A-Za-z]+)/g, (_, name) => params[name] || name)
    .replace(/\(.*?\)/g, '');
};

describe('Every route has a tab title "Page name | CapeSwap"', () => {
  it('every route in the route file has an entry in routeTitles.js, with words in en.json', () => {
    expect(routes.length).toBeGreaterThan(80);
    routes.forEach(route => {
      expect([route.name, !!ROUTE_TITLE_KEYS[route.name]]).toEqual([route.name, true]);
      const id = routeTitleId(route.name, { params: SAMPLE_PARAMS, search: '' });
      expect([route.name, typeof en[id]]).toEqual([route.name, 'string']);
    });
  });

  routes.forEach(route => {
    const url = urlOf(route);
    it(`${route.name} (${url})`, () => {
      const title = titleOf(url);
      expect(title.trim()).not.toBe('');
      expect(title).not.toBe(SITE);
      expect(title.endsWith(` | ${SITE}`)).toBe(true);
      expect(title.length).toBeGreaterThan(` | ${SITE}`.length);
    });
  });

  it('names the pages Brandon listed after their headings', () => {
    // In tests the app shows each text's key instead of its words (src/app.js), so the title is
    // checked by its key, and the key's words in en.json are checked next to it.
    const cases = [
      ['/s?sold=1', 'soldItems', 'Sold items'],
      ['/s', 'shopAll', 'Shop all'],
      ['/l/new', 'sellAnItem', 'Sell an item'],
      ['/l/x-men-1/00000000-0000-4000-8000-000000000001/new/details', 'sellAnItem', 'Sell an item'],
      [
        '/l/x-men-1/00000000-0000-4000-8000-000000000001/draft/photos',
        'sellAnItem',
        'Sell an item',
      ],
      [
        '/l/x-men-1/00000000-0000-4000-8000-000000000001/edit/details',
        'editListing',
        'Edit listing',
      ],
      ['/favorites', 'hearts', 'Hearts'],
      ['/cart', 'cart', 'Your cart'],
      ['/profile-settings', 'profileSettings', 'Profile settings'],
      ['/shop-tools', 'shopTools', 'Shop tools'],
      ['/order/00000000-0000-4000-8000-000000000001', 'orderDetails', 'Order details'],
      ['/sale/00000000-0000-4000-8000-000000000001', 'saleDetails', 'Sale details'],
      ['/inbox/sales', 'inboxSales', 'Inbox: Sales'],
      ['/inbox/orders', 'inboxPurchases', 'Inbox: Purchases'],
      ['/login', 'login', 'Sign in'],
      ['/signup', 'signup', 'Create account'],
      ['/account/addresses', 'addresses', 'Addresses'],
    ];
    cases.forEach(([url, key, words]) => {
      const id = `HeroDrop.routeTitle.${key}`;
      expect([url, titleOf(url)]).toEqual([url, `${id} | ${SITE}`]);
      expect([id, en[id]]).toEqual([id, words]);
    });
  });
});
