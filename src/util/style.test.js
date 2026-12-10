import React from 'react';
import ReactDOMServer from 'react-dom/server';

import { mergeBrandingConfig } from '../config/branding/branding';
import { getCustomCSSPropertiesAsInlineStyle, getCustomCSSPropertiesFromConfig } from './style';

// CapeSwap: the brand colours as the server writes them on the <html> tag of the page it sends.
describe('getCustomCSSPropertiesAsInlineStyle', () => {
  const branding = marketplaceColors => mergeBrandingConfig({ marketplaceColors }, {});

  it('gives the brand colour and its two shades', () => {
    const style = getCustomCSSPropertiesAsInlineStyle(branding({ mainColor: '#d1301f' }));
    expect(style.split(';').map(part => part.split(':')[0])).toEqual([
      '--marketplaceColor',
      '--marketplaceColorDark',
      '--marketplaceColorLight',
    ]);
    expect(style).toContain('--marketplaceColor:#d1301f;');
    expect(style).toMatch(/--marketplaceColorDark:hsl\(\d+, \d+%, \d+%\);/);
  });

  it('adds the button colour when Console sets one', () => {
    const style = getCustomCSSPropertiesAsInlineStyle(
      branding({ mainColor: '#d1301f', primaryButton: '#16141c' })
    );
    expect(style).toContain('--colorPrimaryButton:#16141c;');
    expect(style.split(';')).toHaveLength(6);
  });

  it('is the same text React writes on the Page component', () => {
    const config = branding({ mainColor: '#d1301f', primaryButton: '#16141c' });
    const fromReact = ReactDOMServer.renderToStaticMarkup(
      <div style={getCustomCSSPropertiesFromConfig(config)} />
    );
    expect(fromReact).toEqual(`<div style="${getCustomCSSPropertiesAsInlineStyle(config)}"></div>`);
  });

  it('leaves out a value that is not a plain colour', () => {
    const style = getCustomCSSPropertiesAsInlineStyle({
      marketplaceColor: 'red;} body{display:none',
      marketplaceColorDark: 'hsl(4, 74%, 37%)',
      marketplaceColorLight: '"><script>alert(1)</script>',
      colorPrimaryButton: 'url(https://example.com/x.png)',
      colorPrimaryButtonDark: null,
      colorPrimaryButtonLight: undefined,
    });
    expect(style).toEqual('--marketplaceColorDark:hsl(4, 74%, 37%)');
  });

  it('gives an empty text when there is no colour to set', () => {
    expect(getCustomCSSPropertiesAsInlineStyle({})).toEqual('');
    expect(getCustomCSSPropertiesAsInlineStyle(undefined)).toEqual('');
  });
});
