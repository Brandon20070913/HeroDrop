/**
 * CapeSwap listing reports (fix #42): the server addresses.
 *
 *   POST /api/capeswap/listing-report           { listingId, reason }   a signed-in member
 *   GET  /api/capeswap/listing-reports          { ok, items }           ADMIN_EMAILS only
 *   POST /api/capeswap/listing-reports/decide   { listingId, action: 'dismiss'|'close' }
 *
 * Reasons: counterfeit, copied-photos, wrong-item, mature-not-marked, other
 * (server/api-util/capeswapListingReports.js).
 */
const store = require('../api-util/capeswapListingReports');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const reportLimit = createUserLimit({ perMinute: 5, perDay: 30 });
const decideLimit = createUserLimit({ perMinute: 30, perDay: 2000 });

const report = async (req, res) => {
  const { listingId, reason } = req.body || {};
  if (!isUuid(listingId) || !store.REASONS.includes(reason)) {
    return sendError(res, 'bad-request');
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  try {
    const who = await requireUser(req, res);
    if (!who) {
      return null;
    }
    if (!reportLimit(res, who.userId)) {
      return null;
    }
    const result = await store.addReport({ client, listingId, userId: who.userId, reason });
    if (!result.ok) {
      return sendError(res, result.error === 'not-found' ? 'not-found' : 'conflict', {
        reason: result.error,
      });
    }
    return sendOk(res, {});
  } catch (e) {
    return sendError(res, e?.status === 404 ? 'not-found' : 'failed');
  }
};

const list = async (req, res) => {
  const admin = await requireUser(req, res, { admin: true });
  if (!admin) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendOk(res, { setupNeeded: true, items: [] });
  }
  try {
    const value = await store.listReports(client, { fresh: req.query?.fresh === '1' });
    return sendOk(res, value);
  } catch (e) {
    return sendError(res, 'failed');
  }
};

const decide = async (req, res) => {
  const admin = await requireUser(req, res, { admin: true });
  if (!admin) {
    return null;
  }
  if (!decideLimit(res, admin.userId)) {
    return null;
  }
  const { listingId, action } = req.body || {};
  if (!isUuid(listingId) || !store.ACTIONS.includes(action)) {
    return sendError(res, 'bad-request');
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  try {
    const result = await store.decide({ client, listingId, action });
    return result.ok
      ? sendOk(res, { closed: result.closed })
      : sendError(res, result.error === 'not-found' ? 'not-found' : 'conflict', {
          reason: result.error,
        });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = { report, list, decide };
