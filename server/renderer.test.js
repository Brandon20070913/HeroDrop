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
