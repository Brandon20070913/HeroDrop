/**
 * CapeSwap Cart reminder email (22 features, 11): the email's words.
 *
 * The texts come from the site's translation file (src/translations/en.json, the keys under
 * HeroDrop.cartReminder.email), so they are edited in the same place as every other text.
 * The email is plain: no pictures, no logos, the items by their titles and prices, one
 * button to the cart, and at the bottom why it was sent, the unsubscribe link and the
 * postal address.
 */
const { createIntl, createIntlCache } = require('react-intl');
const messages = require('../../../src/translations/en.json');
const configFeatures22 = require('../../../src/config/configFeatures22');
const dealsCore = require('../../../src/util/capeswapDealsCore');
const { isFeature22On } = require('../capeswapFeatures22/switches');
const { settingsUrl, unsubscribeHeaders } = require('../capeswapEmail/unsubscribe');

const intl = createIntl({ locale: 'en', messages }, createIntlCache());
const text = (key, values) =>
  intl.formatMessage({ id: `HeroDrop.cartReminder.email.${key}` }, values);

const escapeHtml = value =>
  `${value}`
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const formatPrice = price => {
  const { amount, currency } = price || {};
  if (!Number.isInteger(amount) || typeof currency !== 'string') {
    return '';
  }
  try {
    const format = new Intl.NumberFormat('en-US', { style: 'currency', currency });
    const digits = format.resolvedOptions().maximumFractionDigits;
    return format.format(amount / 10 ** digits);
  } catch (e) {
    return '';
  }
};

const slugOf = title =>
  `${title || ''}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';

/**
 * The price the listing's page shows right now: the sale price while the seller runs a sale
 * (Shop sales, 14, and only while that feature is switched on), else the listing's own price.
 */
const priceNow = (listing, { env = process.env, now, settings } = {}) => {
  const price = listing?.attributes?.price;
  if (!price || !Number.isInteger(price.amount) || !isFeature22On('shopSales', env)) {
    return price;
  }
  const percent = dealsCore.activeSalePercent(
    listing.attributes.publicData,
    settings || configFeatures22,
    now
  );
  return percent > 0
    ? { amount: dealsCore.priceAfterPercent(price.amount, percent), currency: price.currency }
    : price;
};

/**
 * One listing as the email shows it: { title, price, url }.
 */
const itemOf = (listing, rootUrl, options) => {
  const id = listing?.id?.uuid || listing?.id;
  const title = `${listing?.attributes?.title || ''}`.trim().slice(0, 120);
  return {
    title,
    price: formatPrice(priceNow(listing, options)),
    url: `${rootUrl}/l/${slugOf(title)}/${id}`,
  };
};

/**
 * @param {Object} params
 * @param {string} params.rootUrl the site's address, without a slash at the end
 * @param {string} params.userId the buyer's ID (for the unsubscribe link)
 * @param {string?} params.firstName
 * @param {Array<Object>} params.listings the items to remind about, as the API returns them
 * @param {string} params.postalAddress
 * @param {Object?} params.env
 * @param {Object?} params.settings
 * @param {Date?} params.now
 * @returns {{ subject, text, html, headers, itemCount }}
 */
const buildCartEmail = params => {
  const { rootUrl, userId, firstName, listings, postalAddress, env, settings, now } = params;
  const max = (settings || configFeatures22).cartReminderMaxItems;
  const count = listings.length;
  const items = listings.slice(0, max).map(l => itemOf(l, rootUrl, { env, now, settings }));
  const more = count - items.length;
  const name = `${firstName || ''}`.trim().slice(0, 60);
  const cartUrl = `${rootUrl}/cart`;
  const unsubscribeUrl = settingsUrl(rootUrl, userId, 'cart', env);

  const hello = name ? text('helloName', { name }) : text('hello');
  const intro = text('intro', { count });
  const moreLine = more > 0 ? text('more', { count: more }) : null;
  const itemLine = item => (item.price ? text('item', item) : item.title);

  const lines = [
    hello,
    '',
    intro,
    '',
    ...items.map(item => `- ${itemLine(item)}\n  ${item.url}`),
    ...(moreLine ? [moreLine] : []),
    '',
    `${text('button')}: ${cartUrl}`,
    '',
    text('prices'),
    '',
    '--',
    text('why', { count }),
    `${text('unsubscribe')}: ${unsubscribeUrl}`,
    text('signOff'),
    postalAddress,
  ];

  const p = 'margin:0 0 16px 0;font-size:16px;line-height:24px;color:#16141c;';
  const small = 'margin:0 0 8px 0;font-size:13px;line-height:19px;color:#3a3542;';
  const html = [
    '<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#ffffff;',
    'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif;">',
    '<div style="max-width:520px;margin:0 auto;">',
    `<p style="${p}">${escapeHtml(hello)}</p>`,
    `<p style="${p}">${escapeHtml(intro)}</p>`,
    '<ul style="margin:0 0 16px 0;padding:0 0 0 20px;">',
    ...items.map(
      item =>
        `<li style="${p}margin-bottom:8px;"><a href="${escapeHtml(item.url)}" ` +
        `style="color:#16141c;font-weight:600;">${escapeHtml(item.title)}</a>` +
        `${item.price ? `, ${escapeHtml(item.price)}` : ''}</li>`
    ),
    '</ul>',
    ...(moreLine ? [`<p style="${p}">${escapeHtml(moreLine)}</p>`] : []),
    `<p style="${p}"><a href="${escapeHtml(
      cartUrl
    )}" style="display:inline-block;padding:12px 22px;`,
    'border-radius:999px;background:#16141c;color:#ffffff;font-weight:600;text-decoration:none;">',
    `${escapeHtml(text('button'))}</a></p>`,
    `<p style="${p}">${escapeHtml(text('prices'))}</p>`,
    '<hr style="border:0;border-top:1px solid #e6e3eb;margin:24px 0 16px 0;">',
    `<p style="${small}">${escapeHtml(text('why', { count }))}</p>`,
    `<p style="${small}"><a href="${escapeHtml(unsubscribeUrl)}" style="color:#3a3542;">`,
    `${escapeHtml(text('unsubscribe'))}</a></p>`,
    `<p style="${small}">${escapeHtml(text('signOff'))}<br>${escapeHtml(postalAddress || '')}</p>`,
    '</div></body></html>',
  ].join('');

  return {
    subject: text('subject', { count }),
    text: lines.filter(line => line != null).join('\n'),
    html,
    headers: unsubscribeHeaders(rootUrl, userId, 'cart', env),
    itemCount: items.length,
  };
};

module.exports = { buildCartEmail, formatPrice, itemOf, priceNow };
