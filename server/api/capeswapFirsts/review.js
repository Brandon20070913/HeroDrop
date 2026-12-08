/**
 * CapeSwap 20 Firsts: the four new queues on /admin/review (0.5). Only for the emails in
 * ADMIN_EMAILS, checked here on the server for every request.
 *
 *   GET  /api/firsts/review          { ok, on, mature, edition, receipts, returns }
 *   POST /api/firsts/review/decide   { queue, id, action: 'approve'|'reject', reason? }
 *
 * Each queue belongs to one feature (reviewQueues.js QUEUE_FEATURE). The list answers 404 while
 * all four features are off, and a decision answers 404 while its queue's feature is off.
 */
const { getIntegrationClient } = require('../../api-util/capeswapIntegration');
const queues = require('../../api-util/capeswapFirsts/reviewQueues');
const { isFirstOn } = require('../../api-util/capeswapFirsts/switches');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../../api-util/capeswapFirsts/routeHelpers');

const decideLimit = createUserLimit({ perMinute: 30, perDay: 2000 });

const queueOn = queue => isFirstOn(queues.QUEUE_FEATURE[queue]);

const list = async (req, res) => {
  if (!queues.QUEUES.some(queueOn)) {
    return sendError(res, 'not-found');
  }
  const admin = await requireUser(req, res, { admin: true });
  if (!admin) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendOk(res, {
      setupNeeded: true,
      on: [],
      mature: [],
      edition: [],
      receipts: [],
      returns: [],
    });
  }
  try {
    const value = await queues.listQueues(client, { fresh: req.query?.fresh === '1' });
    return sendOk(res, value);
  } catch (e) {
    return sendError(res, 'failed');
  }
};

const decide = async (req, res) => {
  const { queue } = req.body || {};
  if (queues.QUEUES.includes(queue) && !queueOn(queue)) {
    return sendError(res, 'not-found');
  }
  const admin = await requireUser(req, res, { admin: true });
  if (!admin) {
    return null;
  }
  if (!decideLimit(res, admin.userId)) {
    return null;
  }
  const { id, action, reason } = req.body || {};
  if (!queues.QUEUES.includes(queue) || !isUuid(id) || !['approve', 'reject'].includes(action)) {
    return sendError(res, 'bad-request');
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  try {
    const result = await queues.decide({ client, queue, id, action, reason });
    return result.ok
      ? sendOk(res, {})
      : sendError(res, result.error === 'not-found' ? 'not-found' : 'conflict', {
          reason: result.error,
        });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = { list, decide };
