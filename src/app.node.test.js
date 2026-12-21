/**
 * @jest-environment node
 */

import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { getHostedConfiguration } from './util/testHelpers';
import defaultConfig from './config/configDefault';
import { mergeConfig } from './config/mergeConfig';
import { ServerApp, renderApp } from './app';
import configureStore from './store';

const render = (url, context) => {
  const store = configureStore({});

  const helmetContext = {};

  const body = ReactDOMServer.renderToString(
    <ServerApp
      url={url}
      context={context}
      helmetContext={helmetContext}
      store={store}
      appConfig={mergeConfig(getHostedConfiguration(), defaultConfig)}
    />
  );

  const { helmet: head } = helmetContext;
  return { head, body };
};

describe('Application - node environment', () => {
  it('renders in the server without crashing', () => {
    render('/', {});
  });

  it('renders the styleguide without crashing', () => {
    render('/styleguide', {});
  });

  it('server renders redirects for pages that require authentication', () => {
    const loginPath = '/login';
    const signupPath = '/signup';
    // HeroDrop: checkout starts with the short "Your details" step for a signed-out visitor
    const checkoutDetailsPath = '/checkout/your-details';
    const urlRedirects = {
      // CapeSwap (Rival Radar fixes, round 1): a signed-out visitor's Sell click gets the public
      // "Sell on CapeSwap" page; its "Start selling" goes on to sign up
      '/l/new': '/sell',
      '/l/listing-title-slug/1234/new/description': signupPath,
      '/l/listing-title-slug/1234/checkout': checkoutDetailsPath,
      '/profile-settings': loginPath,
      '/inbox': loginPath,
      '/inbox/orders': loginPath,
      '/inbox/sales': loginPath,
      '/order/1234': loginPath,
      '/sale/1234': loginPath,
      '/listings': loginPath,
      '/account': loginPath,
      '/account/contact-details': loginPath,
      '/account/change-password': loginPath,
      '/account/payments': loginPath,
      '/verify-email': loginPath,
    };
    Object.entries(urlRedirects).forEach(([url, redirectPath]) => {
      const context = {};
      render(url, context);
      expect(context.url).toEqual(redirectPath);
    });
  });

  // CapeSwap: the header's Sell button and "Deals" were purple for the first moment of every
  // page. The server's page had the brand colour on <div id="page"> only, while the names that
  // follow it (--hd-red and others) are worked out on <html>.
  // (That the text is the same as the Page component's own style is checked in
  // src/util/style.test.js: lazy pages draw nothing in this test, so there is no page to compare.)
  it('hands the server the brand colours from Console for the <html> tag', async () => {
    const hostedConfig = getHostedConfiguration();
    const { head, htmlStyle } = await renderApp('/', {}, {}, {}, hostedConfig, app => app);
    const mainColor = hostedConfig.branding.marketplaceColors.mainColor;
    expect(mainColor).toMatch(/^#[0-9a-f]{6}$/);
    expect(htmlStyle).toMatch(
      new RegExp(
        `^--marketplaceColor:${mainColor};` +
          '--marketplaceColorDark:hsl\\([0-9, %]+\\);' +
          '--marketplaceColorLight:hsl\\([0-9, %]+\\)'
      )
    );
    expect(head).toBeDefined();
  });

  it('redirects to correct URLs', () => {
    const urlRedirects = { '/l': '/', '/u': '/' };
    Object.entries(urlRedirects).forEach(([url, redirectPath]) => {
      const context = {};
      render(url, context);
      expect(context.url).toEqual(redirectPath);
    });
  });
});
