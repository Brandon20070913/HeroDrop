const fs = require('fs');
const path = require('path');

// renderer.js reads build/index.html when it is loaded. The tests run without a build, so it is
// handed the file the build is made from (public/index.html, same <html> line and same markers).
const realReadFileSync = fs.readFileSync;
jest
  .spyOn(fs, 'readFileSync')
  .mockImplementation((file, ...rest) =>
    String(file).endsWith(path.join('build', 'index.html'))
      ? realReadFileSync(path.resolve(__dirname, '..', 'public', 'index.html'), ...rest)
      : realReadFileSync(file, ...rest)
  );

const renderer = require('./renderer');

const BRAND_STYLE =
  '--marketplaceColor:#d1301f;--marketplaceColorDark:hsl(6, 74%, 37%);--marketplaceColorLight:hsl(6, 74%, 57%)';

const webExtractor = {
  collectChunks: app => app,
  getStyleTags: () => '',
  getLinkTags: () => '',
  getScriptTags: () => '',
};
const data = { preloadedState: {}, translations: {}, hostedConfig: {} };

const head = htmlAttributes => ({
  htmlAttributes,
  title: '<title>CapeSwap</title>',
  link: '',
  meta: '',
  script: '',
});

const render = app =>
  renderer.render('/', {}, data, () => Promise.resolve(app), webExtractor, null);

const htmlTag = html => html.match(/<html[^>]*>/)[0];

// CapeSwap: the header's Sell button and "Deals" were purple for the first moment of every page,
// because the page the server sent had the brand colour on <div id="page"> only.
describe('the <html> tag of the page the server sends', () => {
  it('carries the brand colours next to the language', async () => {
    const html = await render({
      head: head('lang="en-US"'),
      body: '<div id="page"></div>',
      htmlStyle: BRAND_STYLE,
    });
    expect(htmlTag(html)).toEqual(`<html lang="en-US" style="${BRAND_STYLE}">`);
    expect(html).toContain('<div id="root"><div id="page"></div></div>');
  });

  it('carries the brand colours when Helmet gave no attributes', async () => {
    const html = await render({ head: head(''), body: '', htmlStyle: BRAND_STYLE });
    expect(htmlTag(html)).toEqual(`<html style="${BRAND_STYLE}">`);
  });

  it('stays as it was when there are no colours to set', async () => {
    const without = await render({ head: head('lang="en-US"'), body: '' });
    const empty = await render({ head: head('lang="en-US"'), body: '', htmlStyle: '' });
    expect(htmlTag(without)).toEqual('<html lang="en-US">');
    expect(htmlTag(empty)).toEqual('<html lang="en-US">');
  });

  it('cannot be closed or left by the text of the style', async () => {
    const html = await render({
      head: head('lang="en-US"'),
      body: '',
      htmlStyle: '--marketplaceColor:red"><script>alert(1)</script><!--!body-->&',
    });
    expect(htmlTag(html)).toEqual(
      '<html lang="en-US" style="--marketplaceColor:red&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;&lt;!--!body--&gt;&amp;">'
    );
    expect(html).not.toContain('<script>alert(1)</script>');
  });
});

// User friction #18: a visitor who picked another currency doesn't see dollars first
describe('the early script for a picked currency', () => {
  it('keeps the prices waiting only when the browser remembers another currency', async () => {
    const html = await render({ head: head('lang="en-US"'), body: '' });
    const script = html.match(/<script[^>]*>[^<]*capeswapPricePending[^<]*<\/script>/);
    expect(script).not.toBeNull();
    expect(script[0]).toContain(`getItem("heroDropDisplayCurrency")`);
    expect(script[0]).toContain(`c!=="USD"`);
    // Never kept hidden for long
    expect(script[0]).toContain('10000');

    // What the script does in a browser, step by step
    const run = saved => {
      const classes = new Set();
      const timers = [];
      const window = { localStorage: { getItem: () => saved } };
      const document = {
        documentElement: {
          classList: { add: c => classes.add(c), remove: c => classes.delete(c) },
        },
      };
      const setTimeout = fn => timers.push(fn);
      const body = script[0].replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');
      new Function('window', 'document', 'setTimeout', body)(window, document, setTimeout);
      return { classes, timers };
    };
    expect(run(null).classes.size).toBe(0);
    expect(run('USD').classes.size).toBe(0);
    const cad = run('CAD');
    expect(cad.classes.has('capeswapPricePending')).toBe(true);
    cad.timers.forEach(fn => fn());
    expect(cad.classes.size).toBe(0);
  });
});

// User friction #25: members-only pages had a blank tab title until they had loaded
describe('the tab title of the page the server sends', () => {
  const before = process.env.REACT_APP_MARKETPLACE_NAME;
  afterEach(() => {
    process.env.REACT_APP_MARKETPLACE_NAME = before;
  });

  it("is the site's name when the page gave none", () => {
    process.env.REACT_APP_MARKETPLACE_NAME = 'CapeSwap';
    expect(renderer.titleOrSiteName('<title data-rh="true"></title>')).toEqual(
      '<title data-rh="true">CapeSwap</title>'
    );
    expect(renderer.titleOrSiteName('<title data-rh="true">Fees | CapeSwap</title>')).toEqual(
      '<title data-rh="true">Fees | CapeSwap</title>'
    );
    expect(renderer.titleOrSiteName('')).toEqual('');
  });
});
