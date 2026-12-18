/**
 * CapeSwap alerts (Build 7, switch ALERTS): the alert email's words.
 *
 * The texts come from the site's translation file (src/translations/en.json, the keys under
 * HeroDrop.alerts.email), so they are edited in the same place as every other text. The email
 * is plain, like the cart reminder: no pictures, the listings by their titles and prices, one
 * button to the Alerts page, and at the bottom why it was sent, the unsubscribe link and the
 * business mailing address.
 *
 * It never names a seller. A title that carries a phone number, an email address, a handle, a
 * link or a way to pay outside CapeSwap is not printed: the listing is named "A listing on
 * CapeSwap" and linked, so an alert email never carries a seller's contact details.
 */
const { createIntl, createIntlCache } = require('react-intl');
const messages = require('../../../src/translations/en.json');
const settings = require('../../../src/config/configCapeSwapBuying');
const core = require('../../../src/util/capeswapAlertsCore');
const { findOffsite } = require('../../../src/util/capeswapDealBlockerCore');
const { formatPrice, priceNow } = require('../capeswapCartReminder/email');
const { settingsUrl, unsubscribeHeaders } = require('../capeswapEmail/unsubscribe');

const intl = createIntl({ locale: 'en', messages }, createIntlCache());
const text = (key, values) => intl.formatMessage({ id: `HeroDrop.alerts.email.${key}` }, values);

const escapeHtml = value =>
  `${value}`
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const slugOf = title =>
  `${title || ''}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

/**
 * The listing's title as the email may print it, or null when it carries contact details.
 */
const safeTitleOf = listing => {
  const title = `${listing?.attributes?.title || ''}`
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return title && !findOffsite(title).blocked ? title : null;
};

// The line of one find, by why it was found
const LINE_KEYS = {
  [core.REASON_NEW]: 'item',
  [core.REASON_DROP]: 'itemDrop',
  [core.REASON_OFFER]: 'itemOffer',
  [core.REASON_BACK]: 'itemBack',
};

/**
 * One find as the email shows it: { line, url }. The line is the link's text: "LEGO Toothless,
 * $60.00", or "Price drop: LEGO Toothless, now $54.00".
 *
 * @param {Object} match { r } why it was found
 * @param {Object} listing as the API returns it
 */
const itemOf = (match, listing, rootUrl, options) => {
  const safe = safeTitleOf(listing);
  const title = safe || text('noTitle');
  const price = formatPrice(priceNow(listing, options));
  const key = LINE_KEYS[match.r] || 'item';
  return {
    line: text(price ? key : `${key}NoPrice`, { title, price }),
    url: `${rootUrl}/l/${slugOf(safe)}/${idOf(listing.id)}`,
  };
};

/**
 * @param {Object} params
 * @param {string} params.rootUrl the site's address, without a slash at the end
 * @param {string} params.userId the member's ID (for the unsubscribe link)
 * @param {string?} params.firstName
 * @param {Array<Object>} params.groups [{ kind: 'alert'|'wish'|'hearts'|'follows', label, finds:
 *   [{ match, listing }] }] what was found, by what it was found for
 * @param {string} params.postalAddress
 * @param {Object?} params.env
 * @param {Date?} params.now
 * @returns {{ subject, text, html, headers, itemCount }}
 */
const buildAlertsEmail = params => {
  const { rootUrl, userId, firstName, groups, postalAddress, env, now } = params;
  const max = Number.isInteger(settings.alerts?.emailMaxItems) ? settings.alerts.emailMaxItems : 8;
  const count = groups.reduce((sum, group) => sum + group.finds.length, 0);
  let room = max;
  const shown = groups
    .map(group => {
      const finds = group.finds.slice(0, Math.max(room, 0));
      room -= finds.length;
      const label = `${group.label || ''}`
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
      return {
        heading:
          group.kind === 'hearts'
            ? text('groupHearts')
            : group.kind === 'follows'
            ? text('groupFollows')
            : text(group.kind === 'wish' ? 'groupWish' : 'groupAlert', { label }),
        items: finds.map(f => itemOf(f.match, f.listing, rootUrl, { env, now })),
      };
    })
    .filter(group => group.items.length > 0);
  const itemCount = shown.reduce((sum, group) => sum + group.items.length, 0);
  const more = count - itemCount;
  const name = `${firstName || ''}`.trim().slice(0, 60);
  const alertsUrl = `${rootUrl}/account/alerts`;
  const unsubscribeUrl = settingsUrl(rootUrl, userId, 'alerts', env);

  const hello = name ? text('helloName', { name }) : text('hello');
  const intro = text('intro', { count });
  const moreLine = more > 0 ? text('more', { count: more }) : null;
  // Follow a seller: an email that names a followed seller's listing says so in its "why"
  const why = text(groups.some(group => group.kind === 'follows') ? 'whyFollows' : 'why');

  const lines = [
    hello,
    '',
    intro,
    ...shown.flatMap(group => [
      '',
      group.heading,
      ...group.items.map(item => `- ${item.line}\n  ${item.url}`),
    ]),
    ...(moreLine ? ['', moreLine] : []),
    '',
    `${text('button')}: ${alertsUrl}`,
    '',
    text('prices'),
    '',
    '--',
    why,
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
    ...shown.flatMap(group => [
      `<p style="${p}margin-bottom:8px;font-weight:600;">${escapeHtml(group.heading)}</p>`,
      '<ul style="margin:0 0 16px 0;padding:0 0 0 20px;">',
      ...group.items.map(
        item =>
          `<li style="${p}margin-bottom:8px;"><a href="${escapeHtml(item.url)}" ` +
          `style="color:#16141c;font-weight:600;">${escapeHtml(item.line)}</a></li>`
      ),
      '</ul>',
    ]),
    ...(moreLine ? [`<p style="${p}">${escapeHtml(moreLine)}</p>`] : []),
    `<p style="${p}"><a href="${escapeHtml(alertsUrl)}" style="display:inline-block;`,
    'padding:12px 22px;border-radius:999px;background:#16141c;color:#ffffff;font-weight:600;',
    `text-decoration:none;">${escapeHtml(text('button'))}</a></p>`,
    `<p style="${p}">${escapeHtml(text('prices'))}</p>`,
    '<hr style="border:0;border-top:1px solid #e6e3eb;margin:24px 0 16px 0;">',
    `<p style="${small}">${escapeHtml(why)}</p>`,
    `<p style="${small}"><a href="${escapeHtml(unsubscribeUrl)}" style="color:#3a3542;">`,
    `${escapeHtml(text('unsubscribe'))}</a></p>`,
    `<p style="${small}">${escapeHtml(text('signOff'))}<br>${escapeHtml(postalAddress || '')}</p>`,
    '</div></body></html>',
  ].join('');

  return {
    subject: text('subject', { count }),
    text: lines.filter(line => line != null).join('\n'),
    html,
    headers: unsubscribeHeaders(rootUrl, userId, 'alerts', env),
    itemCount,
  };
};

module.exports = { buildAlertsEmail, safeTitleOf };
