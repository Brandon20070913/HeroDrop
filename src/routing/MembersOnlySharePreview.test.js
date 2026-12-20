/**
 * @jest-environment node
 */

/**
 * CapeSwap link preview: the server sends a members-only page (the Sell page, /l/new) empty to
 * signed-out visitors and link bots. Its head carries the home page's preview tags, following
 * LAUNCH_MODE.
 */
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { getHostedConfiguration } from '../util/testHelpers';
import defaultConfig from '../config/configDefault';
import { mergeConfig } from '../config/mergeConfig';
import { ServerApp } from '../app';
import configureStore from '../store';
import { setLaunchMode } from '../ducks/capeswapLaunchMode.duck';
import en from '../translations/en.json';

const appConfig = mergeConfig(getHostedConfiguration(), defaultConfig);
const ROOT = `${appConfig.marketplaceRootURL}`.replace(/\/+$/, '');

const headOf = (url, launch) => {
  const helmetContext = {};
  const context = {};
  const store = configureStore({});
  store.dispatch(setLaunchMode(launch));
  ReactDOMServer.renderToString(
    <ServerApp
      url={url}
      context={context}
      helmetContext={helmetContext}
      store={store}
      appConfig={appConfig}
      hostedTranslations={en}
    />
  );
  return { meta: helmetContext.helmet.meta.toString(), context };
};

const contentOf = (meta, attr, name) => {
  const match = meta.match(new RegExp(`<meta[^>]*${attr}="${name}"[^>]*content="([^"]*)"`));
  return match ? match[1].replace(/&amp;/g, '&') : null;
};

describe('MembersOnlySharePreview', () => {
  afterAll(() => {
    // the launch duck keeps the last mode outside the store; leave it as tests expect it
    configureStore({}).dispatch(setLaunchMode(null));
  });

  it('gives the Sell page the sellers preview while buying is closed', () => {
    const { meta, context } = headOf('/l/new', {
      mode: 'sellers_only',
      buyingOpens: '2027-01-20',
    });
    expect(context.unauthorized).toBe(true);
    expect(contentOf(meta, 'property', 'og:title')).toEqual('CapeSwap is now open for sellers!');
    expect(contentOf(meta, 'property', 'og:description')).toEqual(
      'List your superhero collectibles for free. Buyers arrive January 20, 2027.'
    );
    expect(contentOf(meta, 'property', 'og:image')).toEqual(
      `${ROOT}/static/capeswap-share-image.png`
    );
    expect(contentOf(meta, 'property', 'og:image:width')).toEqual('1200');
    expect(contentOf(meta, 'property', 'og:image:height')).toEqual('630');
    expect(contentOf(meta, 'property', 'og:image:alt')).toEqual('CapeSwap logo');
    expect(contentOf(meta, 'property', 'og:url')).toEqual(`${ROOT}/l/new`);
    expect(contentOf(meta, 'name', 'twitter:card')).toEqual('summary_large_image');
    expect(contentOf(meta, 'name', 'twitter:title')).toEqual('CapeSwap is now open for sellers!');
    expect(contentOf(meta, 'name', 'twitter:image')).toEqual(
      `${ROOT}/static/capeswap-share-image.png`
    );
  });

  it('switches to the open preview with LAUNCH_MODE=open', () => {
    const { meta } = headOf('/l/new', { mode: 'open', buyingOpens: '2027-01-20' });
    expect(contentOf(meta, 'property', 'og:title')).toEqual(
      'CapeSwap is open! Suit up your shelf.'
    );
    expect(contentOf(meta, 'name', 'twitter:description')).toEqual(
      'The marketplace for superhero collectibles.'
    );
  });
});
