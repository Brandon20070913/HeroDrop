/**
 * CapeSwap protection suite: the owner's emails, about a bank dispute and about a return that
 * weighs something else. They go to CAPESWAP_OWNER_EMAIL through the site's own email sender, like the seller reliability emails.
 * The words are in src/translations/en.json, under "CapeSwapProtection.email.".
 */
const { createIntl, createIntlCache } = require('react-intl');
const messages = require('../../../src/translations/en.json');
const core = require('../../../src/util/capeswapOrderProtectionCore');
const suite = require('../../../src/config/configProtectionSuite');
const { weightText } = require('../../../src/util/capeswapAntiScamCore');
const emails = require('../capeswapSellerReliability/emails');
const { idOf } = require('../capeswapFirsts/integration');

const intl = createIntl({ locale: 'en', messages }, createIntlCache());
const text = (key, values) => intl.formatMessage({ id: `CapeSwapProtection.email.${key}` }, values);

const dollars = (cents, currency) =>
  Number.isInteger(cents)
    ? intl.formatNumber(cents / 100, { style: 'currency', currency: currency || 'USD' })
    : '';

/**
 * One email when a dispute opens, changes stage or closes. Never throws.
 *
 * @param {Object} params { dispute, order: from orders.loadOrder or null, env, sender }
 */
const sendDisputeEmail = async ({ dispute, order, env = process.env, sender }) => {
  const to = emails.ownerEmail(env);
  const stage = core.chargebackStage({ [suite.chargeback.key]: dispute });
  if (!to || !stage) {
    return { sent: false, reason: 'no-owner-email' };
  }
  const transactionId = idOf(order?.tx?.id);
  const values = {
    number: transactionId ? emails.orderNumberOf(transactionId) : '',
    amount: dollars(dispute.amount, dispute.currency),
    due: dispute.dueBy ? emails.momentLabel(new Date(dispute.dueBy).getTime()) : '',
    held: dispute.hold?.step ? 'yes' : 'no',
  };
  const email = emails.plainEmail({
    subject: text(transactionId ? `subject.${stage}` : 'subject.noOrder', values),
    parts: [
      text(transactionId ? `body.${stage}` : 'body.noOrder', values),
      stage === 'answer' && dispute.dueBy ? text('due', values) : null,
      transactionId && stage !== 'won' ? text('frozen', values) : null,
      { button: { label: text('button'), url: `${emails.rootUrl()}/admin` } },
    ],
  });
  return emails.sendEmail({
    to,
    email,
    idempotencyKey: `dispute-${dispute.id}-${dispute.status}`,
    kind: 'bank-dispute',
    env,
    ...(sender === undefined ? {} : { sender }),
  });
};

/**
 * One email when a return is stopped for its weight. Never throws.
 *
 * @param {Object} params { audit: the order's note, transactionId, env, sender }
 */
const sendWeightEmail = async ({ audit, transactionId, env = process.env, sender }) => {
  const to = emails.ownerEmail(env);
  if (!to || !transactionId) {
    return { sent: false, reason: 'no-owner-email' };
  }
  const values = {
    number: emails.orderNumberOf(transactionId),
    out: weightText(audit.outboundOz),
    back: weightText(audit.returnOz),
    percent: audit.diffPercent,
  };
  const email = emails.plainEmail({
    subject: text('weight.subject', values),
    parts: [
      text('weight.body', values),
      text('weight.next', values),
      { button: { label: text('button'), url: `${emails.rootUrl()}/admin` } },
    ],
  });
  return emails.sendEmail({
    to,
    email,
    idempotencyKey: `weight-${transactionId}-${audit.outboundOz}-${audit.returnOz}`,
    kind: 'weight-mismatch',
    env,
    ...(sender === undefined ? {} : { sender }),
  });
};

module.exports = { sendDisputeEmail, sendWeightEmail };
