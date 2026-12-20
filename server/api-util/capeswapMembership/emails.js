/**
 * CapeSwap memberships: the two emails to a member.
 *  - after joining: the plan, the price, how often it renews, and how to cancel online
 *  - before each yearly renewal (Stripe's "upcoming invoice" notice): the same, with the date
 * The words are in src/translations/en.json under "HeroDrop.membership.email.". They go out
 * through the site's email service (server/api-util/capeswapEmail/sender.js); while none is set,
 * nothing is sent and the log says "no-email-service".
 */
const crypto = require('crypto');
const { createIntl, createIntlCache } = require('react-intl');
const messages = require('../../../src/translations/en.json');
const emails = require('../capeswapSellerReliability/emails');
const { pickPaymentLink } = require('../../../src/config/capeswapPaymentLinks');

const intl = createIntl({ locale: 'en', messages }, createIntlCache());
const text = (key, values) =>
  intl.formatMessage({ id: `HeroDrop.membership.email.${key}` }, values);

const ACCOUNT_PATH = '/account/membership';

/** "$10", or "$10.50" with cents. Memberships are charged in US dollars. */
const priceLabel = (amount, currency) => {
  if (!Number.isInteger(amount) || amount < 0) {
    return null;
  }
  const dollars = amount / 100;
  const shown = Number.isInteger(dollars) ? `${dollars}` : dollars.toFixed(2);
  return !currency || currency === 'USD' ? `$${shown}` : `${shown} ${currency}`;
};

/** "January 20, 2027", in New York time */
const dateLabel = iso => {
  const ms = Date.parse(iso || '');
  return Number.isFinite(ms)
    ? new Intl.DateTimeFormat('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'America/New_York',
      }).format(new Date(ms))
    : null;
};

/**
 * Where the member cancels online: Stripe's customer portal link (REACT_APP_MEMBERSHIP_MANAGE_URL,
 * by the same rules as the site's buttons) with their email filled in, else the account page.
 */
const manageLinkOf = (to, env = process.env) => {
  const link = pickPaymentLink({
    setting: env.REACT_APP_MEMBERSHIP_MANAGE_URL,
    testFallback: '',
    publishableKey: env.REACT_APP_STRIPE_PUBLISHABLE_KEY,
  });
  if (!link) {
    return null;
  }
  const url = new URL(link);
  if (to) {
    url.searchParams.set('prefilled_email', to);
  }
  return url.toString();
};

const planName = plan => text(`plan.${plan === 'gold' ? 'gold' : 'premium'}`);

/**
 * The plan, the price, how often it renews, and how to cancel online: in both emails.
 */
const planParts = ({ plan, record }) => {
  const price = priceLabel(record.amount, record.currency);
  const every = record.interval === 'year' ? 'year' : 'month';
  return [
    price ? text(`price.${every}`, { plan: planName(plan), price }) : null,
    text(`renews.${every}`),
  ];
};

const cancelParts = ({ manageUrl, accountUrl }) => [
  ...(manageUrl
    ? [text('cancelWithButton'), { button: { label: text('manageButton'), url: manageUrl } }]
    : [text('cancelOnline', { url: accountUrl })]),
  text('keepPerks'),
  text('account', { url: accountUrl }),
  text('questions', { email: emails.supportEmail() }),
];

/**
 * @param {Object} params { plan, firstName, record, to, env }
 * @returns {{ subject, text, html }}
 */
const joinedEmail = ({ plan, firstName, record, to, env }) => {
  const name = `${firstName || ''}`.trim().slice(0, 60);
  const renewsOn = dateLabel(record.renewsOn);
  const accountUrl = `${emails.rootUrl()}${ACCOUNT_PATH}`;
  return emails.plainEmail({
    subject: text('joined.subject', { plan: planName(plan) }),
    parts: [
      name ? text('helloName', { name }) : text('hello'),
      text('joined.intro', { plan: planName(plan) }),
      ...planParts({ plan, record }),
      renewsOn ? text('nextRenewal', { date: renewsOn }) : null,
      ...cancelParts({ manageUrl: manageLinkOf(to, env), accountUrl }),
    ],
  });
};

/**
 * @param {Object} params { plan, firstName, record, to, env }
 * @returns {{ subject, text, html }|null} null without a renewal date
 */
const renewalEmail = ({ plan, firstName, record, to, env }) => {
  const renewsOn = dateLabel(record.renewsOn);
  const price = priceLabel(record.amount, record.currency);
  if (!renewsOn || !price) {
    return null;
  }
  const name = `${firstName || ''}`.trim().slice(0, 60);
  const accountUrl = `${emails.rootUrl()}${ACCOUNT_PATH}`;
  return emails.plainEmail({
    subject: text('renewal.subject', { plan: planName(plan), date: renewsOn }),
    parts: [
      name ? text('helloName', { name }) : text('hello'),
      text('renewal.intro', { plan: planName(plan), date: renewsOn, price }),
      ...planParts({ plan, record }),
      text('renewal.cancelBefore', { date: renewsOn }),
      ...cancelParts({ manageUrl: manageLinkOf(to, env), accountUrl }),
    ],
  });
};

// The email service never sees an address in a key: only a hash
const keyOf = (kind, dedupeKey) =>
  `membership-${kind}-${crypto
    .createHash('sha256')
    .update(`${dedupeKey}`)
    .digest('hex')
    .slice(0, 32)}`;

/**
 * Sends one membership email. Never throws.
 *
 * @param {Object} params { kind: 'joined'|'renewal', to, plan, firstName, record, dedupeKey,
 *   sender?, env? }
 * @returns {Promise<{ sent: boolean, reason?: string }>}
 */
const sendMembershipEmail = async ({
  kind,
  to,
  plan,
  firstName,
  record,
  dedupeKey,
  sender,
  env,
}) => {
  const build = kind === 'renewal' ? renewalEmail : joinedEmail;
  const email = build({ plan, firstName, record, to, env: env || process.env });
  if (!email) {
    return { sent: false, reason: 'bad-request' };
  }
  return emails.sendEmail({
    to,
    email,
    idempotencyKey: keyOf(kind, dedupeKey),
    kind: `membership-${kind}`,
    sender,
    env,
  });
};

module.exports = {
  ACCOUNT_PATH,
  priceLabel,
  dateLabel,
  manageLinkOf,
  joinedEmail,
  renewalEmail,
  sendMembershipEmail,
};
