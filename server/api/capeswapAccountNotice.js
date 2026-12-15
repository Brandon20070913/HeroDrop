/**
 * CapeSwap seller reliability, Build 4: POST /api/capeswap/account-notice { kind }
 *
 * The website calls this right after the signed-in member changed something in Settings:
 * - kind 'password': their password (Settings > Password). The email goes to their address.
 * - kind 'email': they asked to change their email address (Settings > Contact details).
 *   Sharetribe keeps the old address until the new one is confirmed (pendingEmail), so the email
 *   goes to the old address, with the new one masked. Nothing is sent when there is no pending
 *   change (an account whose address was never confirmed changes it straight away; there is no
 *   old address left to write to).
 *
 * The member can only ever email themselves, a few times an hour at most. Nothing else changes.
 * 404 while Build 4 is off.
 */
const { isReliabilityOn } = require('../api-util/capeswapSellerReliability/switches');
const { sendAccountChangeEmail } = require('../api-util/capeswapSellerReliability/accountEmails');
const {
  createUserLimit,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const rateLimit = createUserLimit({ perMinute: 3, perDay: 20 });
const MINUTE_MS = 60 * 1000;

const notice = async (req, res, { now = Date.now(), env = process.env, sender } = {}) => {
  if (!isReliabilityOn('accountEmails', env)) {
    return sendError(res, 'not-found');
  }
  const kind = req.body?.kind;
  if (!['password', 'email'].includes(kind)) {
    return sendError(res, 'bad-request');
  }
  const me = await requireUser(req, res);
  if (!me) {
    return null;
  }
  if (!rateLimit(res, me.userId)) {
    return null;
  }
  const { email, pendingEmail, profile } = me.user?.attributes || {};
  if (kind === 'email' && !pendingEmail) {
    return sendOk(res, { sent: false });
  }
  const result = await sendAccountChangeEmail({
    to: email,
    kind,
    firstName: profile?.firstName,
    at: now,
    newEmail: pendingEmail,
    // A password change: once a minute at most. An email change: once per new address.
    dedupeKey:
      kind === 'password'
        ? `${me.userId}:${Math.floor(now / MINUTE_MS)}`
        : `${me.userId}:${pendingEmail}`,
    sender,
    env,
  });
  return sendOk(res, { sent: result.sent });
};

module.exports = { notice };
