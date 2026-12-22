/**
 * CapeSwap admin page (/admin, and its older address /admin/review): the server addresses it
 * calls. Every one checks, here on the server, that the signed-in person is an admin (their
 * user ID is in ADMIN_USER_IDS; see server/api-util/capeswapReview/admins.js).
 *
 *   GET  /api/capeswap/review              { ok, items, falseAlarms, aiToday, setupNeeded }
 *   POST /api/capeswap/review/approve      { listingId }          clear the flags, open again
 *   POST /api/capeswap/review/keep-closed  { listingId, reason }  stays closed, reason saved
 *   POST /api/capeswap/review/proof-approve { listingId }          Photo proof label shown
 *   POST /api/capeswap/review/proof-reject  { listingId }          photo taken off the listing
 */
const { getSdk } = require('../api-util/sdk');
const { adminRule, isAdminUser } = require('../api-util/capeswapReview/admins');
const store = require('../api-util/capeswapReview/reviewStore');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const budget = require('../api-util/capeswapAi/budget');
const { recheckListing } = require('../api-util/capeswapProtection/listingGuard');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const send = (res, status, body) =>
  res
    .status(status)
    .set('Cache-Control', 'no-store')
    .json(body)
    .end();

/**
 * The signed-in admin, or null after an answer was sent (401 not signed in, 403 not an admin).
 */
const requireAdmin = async (req, res) => {
  const sdk = getSdk(req, res);
  let user = null;
  try {
    const response = await sdk.currentUser.show();
    user = response?.data?.data || null;
  } catch (e) {
    if (!(e && (e.status === 401 || e.status === 403))) {
      send(res, 502, { ok: false, error: 'failed' });
      return null;
    }
  }
  if (!user) {
    send(res, 401, { ok: false, error: 'login' });
    return null;
  }
  if (!isAdminUser(user)) {
    send(res, 403, { ok: false, error: 'not-allowed' });
    return null;
  }
  return user;
};

const list = async (req, res) => {
  const admin = await requireAdmin(req, res);
  if (!admin) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    return send(res, 200, {
      ok: true,
      setupNeeded: true,
      items: [],
      falseAlarms: [],
      proofs: [],
      aiToday: budget.today(),
    });
  }
  try {
    const { items, falseAlarms, proofs } = await store.listForReview(client, {
      fresh: req.query?.fresh === '1',
    });
    return send(res, 200, {
      ok: true,
      items,
      falseAlarms,
      proofs,
      aiToday: budget.today(),
      // For the "who can open this page" note: the admin's own ID, and which setting decided
      adminUserId: admin.id?.uuid || null,
      adminRule: adminRule(),
    });
  } catch (e) {
    return send(res, 502, { ok: false, error: 'failed' });
  }
};

const decide = action => async (req, res) => {
  const admin = await requireAdmin(req, res);
  if (!admin) {
    return null;
  }
  const { listingId, reason } = req.body || {};
  if (typeof listingId !== 'string' || !UUID_PATTERN.test(listingId)) {
    return send(res, 400, { ok: false, error: 'bad-request' });
  }
  const client = getIntegrationClient();
  if (!client) {
    return send(res, 503, { ok: false, error: 'setup-needed' });
  }
  try {
    const result =
      action === 'approve'
        ? await store.approve({ client, listingId })
        : action === 'proof-approve'
        ? await store.approveProof({ client, listingId })
        : action === 'proof-reject'
        ? await store.rejectProof({ client, listingId })
        : await store.keepClosed({ client, listingId, reason });
    // The protection suite: an approved code photo lets a held listing go live, and a listing
    // opened again here is held while it still misses something
    if (result.ok && action !== 'keep-closed') {
      await recheckListing({ client, listingId });
    }
    return send(res, result.ok ? 200 : 409, result);
  } catch (e) {
    return send(res, 502, { ok: false, error: 'failed' });
  }
};

module.exports = {
  list,
  approve: decide('approve'),
  keepClosed: decide('keep-closed'),
  approveProof: decide('proof-approve'),
  rejectProof: decide('proof-reject'),
  requireAdmin,
};
