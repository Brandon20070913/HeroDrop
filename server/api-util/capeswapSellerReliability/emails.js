/**
 * CapeSwap seller reliability: the emails, and sending them.
 *
 * The words are in src/translations/en.json, under "HeroDrop.reliability.email.", so they are
 * edited with every other text. The emails are plain: no pictures, no logos. They never hold a
 * password, bank details or an ID number.
 *
 * They go out through the site's email sender (capeswapEmail/sender.js, Resend). Until it is
 * set up, nothing is sent and the log says so.
 *
 * The owner's own emails (a seller paused, the daily unshipped list) go to the address in the
 * server setting CAPESWAP_OWNER_EMAIL (Render > Environment). It is never written in the code.
 */
const { createIntl, createIntlCache } = require('react-intl');
const messages = require('../../../src/translations/en.json');
const configSellerReliability = require('../../../src/config/configSellerReliability');
const { createSender } = require('../capeswapEmail/sender');
const { getRootURL } = require('../rootURL');

const OWNER_EMAIL_VAR = 'CAPESWAP_OWNER_EMAIL';
const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

const intl = createIntl({ locale: 'en', messages }, createIntlCache());
const text = (key, values) =>
  intl.formatMessage({ id: `HeroDrop.reliability.email.${key}` }, values);

const log = entry => {
  // What happened only. Never an address or a name.
  console.log(`[capeswap-reliability-email] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const escapeHtml = value =>
  `${value}`
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const supportEmail = () => configSellerReliability.supportEmail || 'support@capeswap.com';

/**
 * The owner's address, or null when the setting is missing or isn't an address.
 */
const ownerEmail = (env = process.env) => {
  const value = `${env[OWNER_EMAIL_VAR] || ''}`.trim();
  return EMAIL_PATTERN.test(value) ? value : null;
};

/**
 * "6B20727C": the first 8 characters of the order ID, as the order page shows it.
 */
const orderNumberOf = id =>
  typeof id === 'string' && id.length >= 8 ? id.slice(0, 8).toUpperCase() : '';

/**
 * "Thu, Dec 17" for a calendar day, in English.
 */
const dayLabel = day => {
  const [y, m, d] = `${day || ''}`.split('-').map(Number);
  if (!y || !m || !d) {
    return '';
  }
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
};

/**
 * "Dec 17, 2026, 3:04 PM EST" for a moment, in New York time.
 */
const momentLabel = ms =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/New_York',
    timeZoneName: 'short',
  }).format(new Date(ms));

const rootUrl = () => `${getRootURL()}`.replace(/\/$/, '');

/**
 * A plain email from its parts. A part is a sentence (string), a list ({ list: [...] }) or a
 * button ({ button: { label, url } }).
 *
 * @param {Object} params
 * @param {string} params.subject
 * @param {Array} params.parts
 * @returns {{ subject, text, html }}
 */
const plainEmail = ({ subject, parts }) => {
  const p = 'margin:0 0 16px 0;font-size:16px;line-height:24px;color:#16141c;';
  const small = 'margin:0 0 8px 0;font-size:13px;line-height:19px;color:#3a3542;';
  const shown = (parts || []).filter(part => part != null && part !== '');
  const textLines = [];
  const htmlParts = [];
  shown.forEach(part => {
    if (typeof part === 'string') {
      textLines.push(part, '');
      htmlParts.push(`<p style="${p}">${escapeHtml(part)}</p>`);
    } else if (Array.isArray(part.list)) {
      part.list.forEach(item => textLines.push(`- ${item}`));
      textLines.push('');
      htmlParts.push(
        `<ul style="margin:0 0 16px 0;padding:0 0 0 20px;">${part.list
          .map(item => `<li style="${p}margin-bottom:8px;">${escapeHtml(item)}</li>`)
          .join('')}</ul>`
      );
    } else if (part.button) {
      const { label, url } = part.button;
      textLines.push(`${label}: ${url}`, '');
      htmlParts.push(
        `<p style="${p}"><a href="${escapeHtml(url)}" style="display:inline-block;` +
          'padding:12px 22px;border-radius:999px;background:#16141c;color:#ffffff;' +
          `font-weight:600;text-decoration:none;">${escapeHtml(label)}</a></p>`
      );
    }
  });
  const signOff = text('signOff');
  textLines.push('--', signOff);
  const html = [
    '<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#ffffff;',
    'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif;">',
    '<div style="max-width:520px;margin:0 auto;">',
    ...htmlParts,
    '<hr style="border:0;border-top:1px solid #e6e3eb;margin:24px 0 16px 0;">',
    `<p style="${small}">${escapeHtml(signOff)}</p>`,
    '</div></body></html>',
  ].join('');
  return { subject, text: textLines.join('\n'), html };
};

/**
 * Sends one email. Never throws.
 *
 * @param {Object} params
 * @param {string} params.to
 * @param {Object} params.email { subject, text, html }
 * @param {string} params.idempotencyKey the same key never sends twice within 24 hours
 * @param {string} params.kind for the log, e.g. 'late-order'
 * @param {Object?} params.sender from createSender (tests pass their own)
 * @param {Object?} params.env
 * @returns {Promise<{ sent: boolean, reason?: string }>}
 */
const sendEmail = async ({ to, email, idempotencyKey, kind, sender, env = process.env }) => {
  if (!EMAIL_PATTERN.test(`${to || ''}`)) {
    log({ event: 'no-address', kind });
    return { sent: false, reason: 'no-address' };
  }
  const service = sender === undefined ? createSender(env) : sender;
  if (!service) {
    log({ event: 'no-email-service', kind });
    return { sent: false, reason: 'no-service' };
  }
  try {
    const result = await service.send({ to, ...email, idempotencyKey });
    log({ event: result?.ok ? 'sent' : 'failed', kind, dryRun: !!service.dryRun });
    return result?.ok ? { sent: true } : { sent: false, reason: 'failed' };
  } catch (e) {
    log({ event: 'failed', kind });
    return { sent: false, reason: 'failed' };
  }
};

// ================ Build 1: late shipping ================ //

const LATE_REASONS = ['not-shipped', 'shipped-late', 'no-tracking', 'cancelled', 'seller-cancel'];

/**
 * To the seller, each time an order is counted late: why, and where they stand ("1 of 3").
 *
 * @param {Object} params
 * @param {string?} params.firstName
 * @param {Object} params.order from lateOrderOf: { id, shipByDay, reason }
 * @param {string?} params.title the listing's title
 * @param {{ count, of, next }} params.standing from standingOf
 * @param {Object?} params.pause the seller's pause after this run: { level, until } or null
 * @param {Object} params.rules configSellerReliability.lateShipping
 * @returns {{ subject, text, html }}
 */
const lateOrderEmail = ({ firstName, order, title, standing, pause, rules }) => {
  const number = orderNumberOf(order.id);
  const name = `${firstName || ''}`.trim().slice(0, 60);
  const item = `${title || ''}`.trim().slice(0, 120);
  const reason = LATE_REASONS.includes(order.reason) ? order.reason : 'not-shipped';
  const values = {
    number,
    item: item || number,
    shipBy: dayLabel(order.shipByDay),
    count: standing.count,
    of: standing.of,
    days: rules.windowDays,
    pauseDays: rules.pauseDays,
  };
  const pauseLine =
    pause?.level === 'ended'
      ? text('late.ended', { email: supportEmail() })
      : pause?.level === 'paused' && pause.until
      ? text('late.paused', { date: dayLabel(pause.until.slice(0, 10)) })
      : null;
  return plainEmail({
    subject: text('late.subject', { number }),
    parts: [
      name ? text('helloName', { name }) : text('hello'),
      text(`late.why.${reason}`, values),
      text(
        { pause: 'late.standing', end: 'late.standingEnd', over: 'late.standingOver' }[
          standing.next
        ] || 'late.standing',
        values
      ),
      pauseLine,
      text('late.mistake', { email: supportEmail() }),
      { button: { label: text('late.button'), url: `${rootUrl()}/sale/${order.id}` } },
    ],
  });
};

/**
 * To the owner, when a seller is paused (or their selling ends).
 *
 * @param {Object} params
 * @param {string} params.sellerId
 * @param {string?} params.sellerName
 * @param {'pause'|'end'} params.action
 * @param {string?} params.until ISO time, for a pause
 * @param {Array<Object>} params.counted the late orders in the count
 * @param {number} params.closed how many listings were closed
 * @param {Object} params.rules configSellerReliability.lateShipping
 * @returns {{ subject, text, html }}
 */
const sellerPausedEmail = ({ sellerId, sellerName, action, until, counted, closed, rules }) => {
  const name = `${sellerName || ''}`.trim().slice(0, 80) || text('owner.someSeller');
  const values = {
    name,
    count: counted.length,
    days: rules.windowDays,
    listings: closed,
    date: until ? dayLabel(until.slice(0, 10)) : '',
  };
  return plainEmail({
    subject: text(action === 'end' ? 'owner.end.subject' : 'owner.pause.subject', { name }),
    parts: [
      text(action === 'end' ? 'owner.end.body' : 'owner.pause.body', values),
      text('owner.ordersTitle'),
      {
        list: counted.map(o =>
          text('owner.orderLine', { number: orderNumberOf(o.id), shipBy: dayLabel(o.shipByDay) })
        ),
      },
      text('owner.adminLine'),
      { button: { label: text('owner.shopButton'), url: `${rootUrl()}/u/${sellerId}` } },
      { button: { label: text('owner.adminButton'), url: `${rootUrl()}/admin` } },
    ],
  });
};

// ================ Build 2: one more day ================ //

/**
 * To the buyer, when the seller adds one business day to ship.
 *
 * @param {Object} params
 * @param {string?} params.firstName the buyer's
 * @param {string} params.orderId
 * @param {string?} params.title the listing's title
 * @param {string} params.newShipBy "YYYY-MM-DD"
 * @returns {{ subject, text, html }}
 */
const oneMoreDayEmail = ({ firstName, orderId, title, newShipBy }) => {
  const number = orderNumberOf(orderId);
  const name = `${firstName || ''}`.trim().slice(0, 60);
  const item = `${title || ''}`.trim().slice(0, 120) || number;
  const date = dayLabel(newShipBy);
  return plainEmail({
    subject: text('oneMoreDay.subject', { number }),
    parts: [
      name ? text('helloName', { name }) : text('hello'),
      text('oneMoreDay.body', { item, number, date }),
      text('oneMoreDay.cancelRight', { date, email: supportEmail() }),
      { button: { label: text('oneMoreDay.button'), url: `${rootUrl()}/order/${orderId}` } },
    ],
  });
};

module.exports = {
  OWNER_EMAIL_VAR,
  ownerEmail,
  orderNumberOf,
  dayLabel,
  momentLabel,
  plainEmail,
  sendEmail,
  lateOrderEmail,
  sellerPausedEmail,
  oneMoreDayEmail,
  text,
  rootUrl,
  supportEmail,
};
