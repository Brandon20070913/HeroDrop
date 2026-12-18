const path = require('path');
const fs = require('fs');
const _ = require('lodash');
const { types } = require('sharetribe-flex-sdk');

const heroDropPromoSettings = require('../src/config/heroDropPromo');
const heroDropPromoCore = require('../src/util/heroDropPromoCore');
const { promoBarKeyOf } = require('../src/util/capeswapLaunchModeCore');
const { isBuyingClosed } = require('./api-util/capeswapLaunchMode');
const { isFirstOn } = require('./api-util/capeswapFirsts/switches');
const displayCurrencySettings = require('../src/config/configDisplayCurrency');

const PREVENT_DATA_LOADING_IN_SSR = process.env.PREVENT_DATA_LOADING_IN_SSR === 'true';

// HeroDrop grand opening bar: a visitor who closed the bar should not see it flash on the
// next page load. This tiny script runs before the page is drawn. It only reads the browser's
// own note that the bar was closed and puts a class on <html>, which the bar's style file
// hides the bar by. The names must stay the same as in src/util/heroDropPromo.js
// (PROMO_BAR_STORAGE_KEY and PROMO_BAR_CLOSED_CLASS).
// CapeSwap launch switch (LAUNCH_MODE): while buying is closed the bar says "Buying opens ..."
// whether or not the offer is on, and a closed bar has its own note per mode
// (capeswapLaunchModeCore.promoBarKeyOf), so the bar comes back on the day buying opens.
const heroDropPromoBarScript = nonceMaybe => {
  const buyingClosed = isBuyingClosed();
  if (!buyingClosed && !heroDropPromoCore.isPromoOn(heroDropPromoSettings, new Date())) {
    return '';
  }
  const barKey = promoBarKeyOf(heroDropPromoCore.promoKey(heroDropPromoSettings), buyingClosed);
  const key = JSON.stringify(barKey).replace(/</g, '\\u003c');
  return `<script ${nonceMaybe}>try{if(window.localStorage.getItem('heroDropPromoBarClosed')===${key}){document.documentElement.classList.add('hdPromoBarClosed')}}catch(e){}</script>`;
};

// CapeSwap Family Mode (10): a visitor who turned it on should never see a mature listing
// flash before the page runs. This tiny script runs before the page is drawn. It only reads the
// browser's own note and puts a class on <html>, which src/styles/capeswapFamilyMode.css hides
// mature listings by. The names must stay the same as in src/util/capeswapFamilyMode.js
// (FAMILY_MODE_STORAGE_KEY and FAMILY_MODE_CLASS). Nothing is added while the feature is off.
const capeswapFamilyModeScript = nonceMaybe =>
  isFirstOn('familyMode')
    ? `<script ${nonceMaybe}>try{if(window.localStorage.getItem('capeswapFamilyMode')==='on'){document.documentElement.classList.add('capeswapFamilyMode')}}catch(e){}</script>`
    : '';

// User friction #18: a visitor who picked another currency should not see the prices in US
// dollars first. The server can't see their choice, so it draws dollars; this tiny script runs
// before the page is drawn and, when the browser remembers another currency, puts a class on
// <html> that keeps the prices invisible (src/styles/capeswapDisplayCurrency.css) until the
// page shows them in that currency (src/context/displayCurrencyContext.js takes the class
// away). After 10 seconds the class goes anyway, so a price is never kept hidden. The names
// must stay the same as PRICE_PENDING_CLASS in src/util/displayCurrency.js and the storage key
// in src/config/configDisplayCurrency.js.
const capeswapPricePendingScript = nonceMaybe => {
  if (displayCurrencySettings.on !== true) {
    return '';
  }
  const asJs = value => JSON.stringify(value).replace(/</g, '\\u003c');
  const key = asJs(displayCurrencySettings.storageKey);
  const base = asJs(displayCurrencySettings.baseCurrency);
  return `<script ${nonceMaybe}>try{var c=window.localStorage.getItem(${key});if(c&&c!==${base}){var h=document.documentElement;h.classList.add('capeswapPricePending');setTimeout(function(){h.classList.remove('capeswapPricePending')},10000)}}catch(e){}</script>`;
};

// CapeSwap: the brand colours go on the <html> tag of the page the server sends, next to the
// attributes from Helmet (lang). The colours come from Sharetribe Console through the app
// (renderApp in src/app.js returns them as htmlStyle, already limited to plain colour values).
// Before this they were only on <div id="page">, and the names that follow the brand colour on
// :root (--hd-red and others in src/styles/marketplaceDefaults.css) held the template's purple
// until the browser's script ran: the header's Sell button and "Deals" were purple at first.
// The text is escaped here as well, so nothing can close the attribute or the tag.
const escapeAttribute = text =>
  String(text)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const htmlAttributesWithStyle = (htmlAttributes, htmlStyle) => {
  const attributes = htmlAttributes || '';
  if (!htmlStyle || typeof htmlStyle !== 'string') {
    return attributes;
  }
  const style = `style="${escapeAttribute(htmlStyle)}"`;
  return attributes ? `${attributes} ${style}` : style;
};

const buildPath = path.resolve(__dirname, '..', 'build');

// The HTML build file is generated from the `public/index.html` file
// and used as a template for server side rendering. The application
// head and body are injected to the template from the results of
// calling the `renderApp` function imported from the bundle above.
const indexHtml = fs.readFileSync(path.join(buildPath, 'index.html'), 'utf-8');

const reNoMatch = /($^)/;

// Not all the Helmet provided data is tags to be added inside <head> or <body>
// <html> tag's attributes need separate interpolation functionality
const templateWithHtmlAttributes = _.template(indexHtml, {
  // Interpolate htmlAttributes (Helmet data) in the HTML template with the following
  // syntax: data-htmlattr="variableName"
  //
  // This syntax is very intentional: it works as a data attribute and
  // doesn't render attributes that have special meaning in HTML renderig
  // (except containing some data).
  //
  // This special attribute should be added to <html> tag
  // It may contain attributes like lang, itemscope, and itemtype
  interpolate: /data-htmlattr=\"([\s\S]+?)\"/g,
  // Disable evaluated and escaped variables in the template
  evaluate: reNoMatch,
  escape: reNoMatch,
});

// Template tags inside given template string (templatedWithHtmlAttributes),
// which cantains <html> attributes already.
const templateTags = templatedWithHtmlAttributes =>
  _.template(templatedWithHtmlAttributes, {
    // Interpolate variables in the HTML template with the following
    // syntax: <!--!variableName-->
    //
    // This syntax is very intentional: it works as a HTML comment and
    // doesn't render anything visual in the dev mode, and in the
    // production mode, HtmlWebpackPlugin strips out comments using
    // HTMLMinifier except those that aren't explicitly marked as custom
    // comments. By default, custom comments are those that begin with a
    // ! character.
    //
    // Note that the variables are _not_ escaped since we only inject
    // HTML content.
    //
    // See:
    // - https://github.com/ampedandwired/html-webpack-plugin
    // - https://github.com/kangax/html-minifier
    // - Plugin options in the production Webpack configuration file
    interpolate: /<!--!([\s\S]+?)-->/g,
    // Disable evaluated and escaped variables in the template
    evaluate: reNoMatch,
    escape: reNoMatch,
  });

// Interpolate htmlAttributes and other helmet data into the template
const template = params => {
  const { htmlAttributes, ...tags } = params || {};
  const templatedWithHtmlAttributes = templateWithHtmlAttributes({ htmlAttributes });
  return templateTags(templatedWithHtmlAttributes)(tags);
};

//
// Clean Error details when stringifying Error.
//
const cleanErrorValue = value => {
  // This should not happen
  // Pick only selected few values to be stringified if Error object is encountered.
  // Other values might contain circular structures
  // (SDK's Axios library might add ctx and config which has such structures)
  if (value instanceof Error) {
    const { name, message, status, statusText, apiErrors } = value;
    return { type: 'error', name, message, status, statusText, apiErrors };
  }
  return value;
};

//
// JSON replacer
// This stringifies SDK types and errors.
//
const replacer = (key = null, value) => {
  const cleanedValue = cleanErrorValue(value);
  return types.replacer(key, cleanedValue);
};

// User friction #25: members-only pages come from the server empty, with an empty <title>, so
// the browser tab was blank until the page had loaded. It shows the site's name instead.
const titleOrSiteName = title => {
  const siteName = (process.env.REACT_APP_MARKETPLACE_NAME || '').trim();
  if (!siteName || !/<title[^>]*>\s*<\/title>/.test(title || '')) {
    return title;
  }
  const safeName = siteName
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return title ? title.replace(/(<title[^>]*>)\s*(<\/title>)/, `$1${safeName}$2`) : title;
};
exports.titleOrSiteName = titleOrSiteName;
// For tests: the top bar's early script
exports.heroDropPromoBarScript = heroDropPromoBarScript;

exports.render = function(requestUrl, context, data, renderApp, webExtractor, nonce) {
  const { preloadedState, translations, hostedConfig } = data;

  // Bind webExtractor as "this" for collectChunks call.
  const collectWebChunks = webExtractor.collectChunks.bind(webExtractor);

  const getHeadAndBody = () =>
    PREVENT_DATA_LOADING_IN_SSR
      ? Promise.resolve({
          head: { htmlAttributes: '', title: '', link: '', meta: '', script: '' },
          body: '',
        })
      : renderApp(
          requestUrl,
          context,
          preloadedState,
          translations,
          hostedConfig,
          collectWebChunks
        );
  // Render the app with given route, preloaded state, hosted translations.
  return getHeadAndBody().then(({ head, body, htmlStyle }) => {
    // Preloaded state needs to be passed for client side too.
    // For security reasons we ensure that preloaded state is considered as a string
    // by replacing '<' character with its unicode equivalent.
    // http://redux.js.org/docs/recipes/ServerRendering.html#security-considerations
    const serializedState = JSON.stringify(preloadedState, replacer).replace(/</g, '\\u003c');

    // At this point the serializedState is a string, the second
    // JSON.stringify wraps it within double quotes and escapes the
    // contents properly so the value can be injected in the script tag
    // as a string.
    const nonceMaybe = nonce ? `nonce="${nonce}"` : '';
    const preloadedStateScript = PREVENT_DATA_LOADING_IN_SSR
      ? ''
      : `<script ${nonceMaybe}>window.__PRELOADED_STATE__ = ${JSON.stringify(
          serializedState
        )};</script>`;
    // Add nonce to server-side rendered script tags
    const nonceParamMaybe = nonce ? { nonce } : {};

    return template({
      htmlAttributes: htmlAttributesWithStyle(head.htmlAttributes.toString(), htmlStyle),
      title: titleOrSiteName(head.title.toString()),
      link: head.link.toString(),
      meta: head.meta.toString(),
      script: `${heroDropPromoBarScript(nonceMaybe)}${capeswapFamilyModeScript(
        nonceMaybe
      )}${capeswapPricePendingScript(nonceMaybe)}${head.script.toString()}`,
      preloadedStateScript,
      ssrStyles: webExtractor.getStyleTags(),
      ssrLinks: webExtractor.getLinkTags(),
      ssrScripts: webExtractor.getScriptTags(nonceParamMaybe),
      body,
    });
  });
};
