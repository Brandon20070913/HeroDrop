/**
 * CapeSwap seller reliability, Build 4: the emails a member gets when their account changes.
 *
 * Each says what changed and when, and to write to support@capeswap.com if it wasn't them. They
 * never include a password, bank details or an ID number: a new email address is shown masked
 * ("j•••@e•••.com"), and a payout change only says that a bank account or card was added,
 * changed or removed.
 *
 * What Sharetribe and Stripe already send (December 2026):
 * - Password: Sharetribe's "Password changed" email goes out after a reset with the emailed
 *   link, not after a change in Settings. This covers the change in Settings.
 * - Email address: Sharetribe emails the new address to confirm it. This tells the old address.
 * - Payout details: Sharetribe's Stripe accounts get no emails from Stripe. This covers them,
 *   from Stripe's own notice (stripeAccountWebhook.js).
 */
const crypto = require('crypto');
const emails = require('./emails');

const KINDS = ['password', 'email', 'payout-created', 'payout-updated', 'payout-deleted'];

/**
 * "jane@example.com" -> "j•••@e•••.com". Null when it isn't an address.
 */
const maskEmail = address => {
  const match = `${address || ''}`.trim().match(/^([^@\s]+)@([^@\s]+)\.([^@\s.]+)$/);
  if (!match) {
    return null;
  }
  const [, local, domain, tld] = match;
  return `${local[0]}•••@${domain[0]}•••.${tld}`;
};

/**
 * The email for one change.
 *
 * @param {Object} params
 * @param {'password'|'email'|'payout-created'|'payout-updated'|'payout-deleted'} params.kind
 * @param {string?} params.firstName
 * @param {number} params.at when it changed (milliseconds)
 * @param {string?} params.newEmail for 'email': the requested address (shown masked)
 * @returns {{ subject, text, html }|null}
 */
const accountChangeEmail = ({ kind, firstName, at, newEmail }) => {
  if (!KINDS.includes(kind)) {
    return null;
  }
  const name = `${firstName || ''}`.trim().slice(0, 60);
  const when = emails.momentLabel(at);
  const group = kind.startsWith('payout-') ? 'payout' : kind;
  const masked = kind === 'email' ? maskEmail(newEmail) : null;
  if (kind === 'email' && !masked) {
    return null;
  }
  return emails.plainEmail({
    subject: emails.text(`account.${group}.subject`),
    parts: [
      name ? emails.text('helloName', { name }) : emails.text('hello'),
      emails.text(`account.${kind}.body`, { when, address: masked }),
      emails.text('account.notYou', { email: emails.supportEmail() }),
      emails.text('account.never'),
    ],
  });
};

/**
 * Sends one change email to the member. Never throws.
 *
 * @param {Object} params
 * @param {string} params.to the member's address
 * @param {string} params.kind as accountChangeEmail
 * @param {string} params.dedupeKey the same key never sends twice within 24 hours
 * @param {Object?} params.sender tests only: the email service
 * @returns {Promise<{ sent: boolean, reason?: string }>}
 */
const sendAccountChangeEmail = async ({
  to,
  kind,
  firstName,
  at,
  newEmail,
  dedupeKey,
  sender,
  env,
}) => {
  const email = accountChangeEmail({ kind, firstName, at, newEmail });
  if (!email) {
    return { sent: false, reason: 'bad-request' };
  }
  // Payout notices share one key, so a new bank account (added, then the old one removed) is
  // one email. The key is made of hashed parts only: the email service never sees an address.
  const group = kind.startsWith('payout-') ? 'payout' : kind;
  const idempotencyKey = `account-${group}-${crypto
    .createHash('sha256')
    .update(`${dedupeKey}`)
    .digest('hex')
    .slice(0, 32)}`;
  return emails.sendEmail({ to, email, idempotencyKey, kind: `account-${kind}`, sender, env });
};

module.exports = { KINDS, maskEmail, accountChangeEmail, sendAccountChangeEmail };
