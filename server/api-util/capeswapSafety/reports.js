/**
 * CapeSwap Report (22 features, 5): a member reports a person or a chat.
 *
 * (A reported LISTING keeps its own place, the "Reported listings" queue: see
 * ../capeswapListingReports.js.)
 *
 * A report goes to the admin inbox (inbox.js) as:
 *
 *   { k: 'report', type: 'user'|'thread', target, about, name, reason, by, at }
 *
 *   target: the person's ID, or the order's ID for a chat
 *   about:  the person the report is about (for a chat: the other person in the order)
 *   name:   that person's public display name
 *   by:     a short code made from the reporter's account with a secret of this server. It
 *           tells two reports from the same person apart, but can't be turned back into a
 *           person.
 *
 * No text from the reporter is saved. Details and photos come by email.
 */
const crypto = require('crypto');
const configFeatures22 = require('../../../src/config/configFeatures22');
const inbox = require('./inbox');

const TYPES = ['user', 'thread'];
const REASONS = configFeatures22.reportReasons;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

// Any long secret of this server works. Without one, a restart only means a person could
// report the same thing once more.
const fallbackSecret = crypto.randomBytes(32).toString('hex');
const secret = (env = process.env) => env.SHARETRIBE_INTEGRATION_CLIENT_SECRET || fallbackSecret;

const reporterCodeOf = (userId, env = process.env) =>
  crypto
    .createHmac('sha256', secret(env))
    .update(`report:${userId}`)
    .digest('hex')
    .slice(0, 16);

const log = entry => {
  // What was reported and why. Never who reported.
  console.log(`[capeswap-reports] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const showOrNull = async (client, path, query) => {
  try {
    const res = await client.get(path, query);
    return res?.data || null;
  } catch (e) {
    if (e?.status === 404) {
      return null;
    }
    throw e;
  }
};

/**
 * Saves one report.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {Object} params.keeper the private notebook
 * @param {string} params.reporterId
 * @param {'user'|'thread'} params.type
 * @param {string} params.targetId a user ID or an order ID
 * @param {string} params.reason one of configFeatures22.reportReasons
 * @returns {Promise<Object>} { ok: true, already? } or { ok: false, error }
 */
const addReport = async ({
  client,
  keeper,
  reporterId,
  type,
  targetId,
  reason,
  now = new Date(),
}) => {
  if (!TYPES.includes(type) || !REASONS.includes(reason)) {
    return { ok: false, error: 'bad-request' };
  }
  let about = null;
  let name = '';
  if (type === 'user') {
    if (targetId === reporterId) {
      return { ok: false, error: 'own' };
    }
    const user = await showOrNull(client, 'users/show', { id: targetId });
    if (!user || user.attributes?.deleted) {
      return { ok: false, error: 'not-found' };
    }
    about = targetId;
    name = inbox.nameOf(user);
  } else {
    let shown = null;
    try {
      shown = await client.get('transactions/show', { id: targetId, include: 'customer,provider' });
    } catch (e) {
      if (e?.status !== 404) {
        throw e;
      }
    }
    const tx = shown?.data;
    const customerId = idOf(tx?.relationships?.customer?.data?.id);
    const providerId = idOf(tx?.relationships?.provider?.data?.id);
    // Only the two people in an order can report its chat. To anyone else it doesn't exist.
    if (!tx || ![customerId, providerId].includes(reporterId)) {
      return { ok: false, error: 'not-found' };
    }
    about = reporterId === customerId ? providerId : customerId;
    name = inbox.nameOf((shown.included || []).find(i => idOf(i.id) === about));
  }
  const by = reporterCodeOf(reporterId);
  const entry = {
    id: inbox.entryId('report', type, targetId, by, reason),
    k: 'report',
    type,
    target: targetId,
    about,
    name,
    reason,
    by,
    at: now.toISOString(),
  };
  const result = await inbox.addEntry(keeper, entry);
  if (!result.already) {
    log({ event: 'reported', type, reason });
  }
  return result;
};

module.exports = { addReport, reporterCodeOf, REASONS, TYPES };
