/**
 * CapeSwap safety (22 features, batch 1): the server addresses the pages call. Each answers
 * 404 while its feature is switched off (see the router), and each checks who is signed in.
 *
 *   New seller limits (3)
 *     GET  /api/capeswap/safety/seller-limits    what the listing form shows the seller
 *
 *   Verified collector links (2)
 *     GET  /api/capeswap/safety/links            the seller's own links, with the code
 *     POST /api/capeswap/safety/links/request    { platform, link }
 *     POST /api/capeswap/safety/links/remove     { platform }
 *
 *   Block and report (5)
 *     POST /api/capeswap/safety/report           { type: 'user'|'listing'|'thread', id, reason }
 *     POST /api/capeswap/safety/block            { userId }
 *     POST /api/capeswap/safety/unblock          { userId }
 *
 *   Admin page (/admin), admins only
 *     GET  /api/capeswap/admin/safety            the inbox: reports, flagged messages, link
 *                                                requests, review photos (22), founding
 *                                                sellers, the switches
 *     POST /api/capeswap/admin/safety/decide     { id, action: 'done'|'approve'|'reject' }
 *     POST /api/capeswap/admin/founding-seller   { user: an ID or a profile link, on }
 */
const configFeatures22 = require('../../src/config/configFeatures22');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');
const { feature22Switches, isFeature22On } = require('../api-util/capeswapFeatures22/switches');
const { adminRule } = require('../api-util/capeswapReview/admins');
const listingReports = require('../api-util/capeswapListingReports');
const { getKeeper } = require('../api-util/capeswapSafety/keeper');
const inbox = require('../api-util/capeswapSafety/inbox');
const blocks = require('../api-util/capeswapSafety/blocks');
const { endFollowsAfterBlock } = require('../api-util/capeswapFollows');
const reports = require('../api-util/capeswapSafety/reports');
const links = require('../api-util/capeswapSafety/links');
const sellerLimits = require('../api-util/capeswapSafety/sellerLimits');
const shelfShots = require('../api-util/capeswapShelfShots');

const FOUNDERS_KEY = 'capeswapFoundingSellers';
const MAX_FOUNDERS = 200;
const UUID_IN_TEXT = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const readLimit = createUserLimit({ perMinute: 30, perDay: 1000 });
const linkLimit = createUserLimit({ perMinute: 5, perDay: 20 });
const reportLimit = createUserLimit({ perMinute: 5, perDay: 30 });
const blockLimit = createUserLimit({ perMinute: 10, perDay: 100 });
const adminLimit = createUserLimit({ perMinute: 60, perDay: 3000 });

const metadataOf = user => user?.attributes?.profile?.metadata || {};

// ================ New seller limits (3) ================ //

const sellerLimitsStatus = async (req, res) => {
  const who = await requireUser(req, res);
  if (!who || !readLimit(res, who.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  try {
    const limits = await sellerLimits.limitsFor({
      client,
      userId: who.userId,
      metadata: metadataOf(who.user),
    });
    return sendOk(res, { limits });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

// ================ Verified collector links (2) ================ //

const linksStatus = async (req, res) => {
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  return sendOk(res, {
    links: links.linksForOwner(metadataOf(who.user)),
    platforms: links.PLATFORMS,
    // false: a request can't reach the owner yet (ADMIN_USER_IDS is not set on the server)
    ready: !!getIntegrationClient() && !!getKeeper(),
  });
};

const linksChange = action => async (req, res) => {
  const { platform, link } = req.body || {};
  if (!links.PLATFORMS.includes(platform) || (action === 'request' && typeof link !== 'string')) {
    return sendError(res, 'bad-request', { reason: 'bad-link' });
  }
  const who = await requireUser(req, res);
  if (!who || !linkLimit(res, who.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  const keeper = getKeeper();
  if (!client || !keeper) {
    return sendError(res, 'setup-needed');
  }
  try {
    const result =
      action === 'request'
        ? await links.requestLink({ client, keeper, user: who.user, platform, link })
        : await links.removeLink({ client, keeper, user: who.user, platform });
    return result.ok
      ? sendOk(res, { links: result.links })
      : sendError(res, 'bad-request', { reason: result.error });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

// ================ Block and report (5) ================ //

const report = async (req, res) => {
  const { type, id, reason } = req.body || {};
  const types = ['listing', ...reports.TYPES];
  if (!types.includes(type) || !isUuid(id) || !reports.REASONS.includes(reason)) {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res);
  if (!who || !reportLimit(res, who.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  const keeper = getKeeper();
  if (!client || (type !== 'listing' && !keeper)) {
    return sendError(res, 'setup-needed');
  }
  try {
    const result =
      type === 'listing'
        ? await listingReports.addReport({ client, listingId: id, userId: who.userId, reason })
        : await reports.addReport({
            client,
            keeper,
            reporterId: who.userId,
            type,
            targetId: id,
            reason,
          });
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

const block = on => async (req, res) => {
  const { userId } = req.body || {};
  if (!isUuid(userId)) {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res);
  if (!who || !blockLimit(res, who.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  try {
    const result = await blocks.setBlock({ client, user: who.user, targetId: userId, on });
    if (!result.ok) {
      return sendError(
        res,
        result.error === 'not-found'
          ? 'not-found'
          : result.error === 'too-many'
          ? 'conflict'
          : 'bad-request',
        { reason: result.error }
      );
    }
    if (on) {
      // CapeSwap Follow a seller (FOLLOW_SELLERS): a block ends a follow between the two, both
      // ways. In the background, and it can never fail the block.
      endFollowsAfterBlock({ blockerId: who.userId, targetId: userId });
    }
    // The copy on the other person is saved in the background
    return sendOk(res, { blocked: result.blocked, names: result.names });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

// ================ Admin page ================ //

const adminList = async (req, res) => {
  const admin = await requireUser(req, res, { admin: true });
  if (!admin) {
    return null;
  }
  const switches = feature22Switches();
  const base = {
    switches,
    adminUserId: admin.userId,
    adminRule: adminRule(),
    limits: {
      sales: configFeatures22.newSellerSales,
      listings: configFeatures22.newSellerMaxListings,
      priceCents: configFeatures22.newSellerMaxPriceCents,
      lowPricePercent: configFeatures22.lowPricePercent,
    },
    // The seller numbers job counts each seller's completed sales. Without it, nobody ever
    // leaves the new seller limits.
    salesCounted: process.env.CAPESWAP_SELLER_STATS_ENABLED === 'true',
  };
  const client = getIntegrationClient();
  const keeper = getKeeper();
  if (!client || !keeper) {
    return sendOk(res, {
      ...base,
      setupNeeded: !client ? 'keys' : 'keeper',
      reports: [],
      messages: [],
      links: [],
      shots: [],
      approvedShots: [],
      founders: [],
      dropped: 0,
    });
  }
  try {
    const { items, dropped } = await inbox.readInbox(keeper, { fresh: true });
    const founders = await keeper.read(FOUNDERS_KEY);
    const newestFirst = kind =>
      items
        .filter(i => i.k === kind)
        .slice()
        .reverse();
    // CapeSwap Shelf shot reviews (22 features, 22): the photos waiting, and the ones showing
    const shotsOn = isFeature22On('shelfShots');
    const shots = shotsOn
      ? await shelfShots.waitingShots({ client, entries: newestFirst('shot') })
      : [];
    const approvedShots = shotsOn ? await shelfShots.approvedShots(keeper) : [];
    return sendOk(res, {
      ...base,
      reports: newestFirst('report'),
      messages: newestFirst('message'),
      links: newestFirst('link'),
      shots,
      approvedShots,
      founders: Array.isArray(founders) ? founders : [],
      dropped,
    });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

const adminDecide = async (req, res) => {
  const admin = await requireUser(req, res, { admin: true });
  if (!admin || !adminLimit(res, admin.userId)) {
    return null;
  }
  const { id, action } = req.body || {};
  if (typeof id !== 'string' || !/^[0-9a-f]{16}$/.test(id)) {
    return sendError(res, 'bad-request');
  }
  if (!['done', 'approve', 'reject'].includes(action)) {
    return sendError(res, 'bad-request');
  }
  const client = getIntegrationClient();
  const keeper = getKeeper();
  if (!client || !keeper) {
    return sendError(res, 'setup-needed');
  }
  try {
    const { items } = await inbox.readInbox(keeper, { fresh: true });
    const entry = items.find(i => i.id === id);
    if (!entry) {
      // Decided already (in another tab): nothing left to do
      return sendOk(res, { already: true });
    }
    if (entry.k === 'link') {
      if (action === 'done') {
        return sendError(res, 'bad-request');
      }
      if (!isFeature22On('verifiedLinks')) {
        return sendError(res, 'conflict', { reason: 'off' });
      }
      const result = await links.decideLink({
        client,
        keeper,
        userId: entry.user,
        platform: entry.platform,
        handle: entry.handle,
        action,
      });
      return result.ok ? sendOk(res, {}) : sendError(res, 'conflict', { reason: result.error });
    }
    // CapeSwap Shelf shot reviews (22 features, 22): approve or turn down a buyer's photos
    if (entry.k === 'shot') {
      if (action === 'done') {
        return sendError(res, 'bad-request');
      }
      if (!isFeature22On('shelfShots')) {
        return sendError(res, 'conflict', { reason: 'off' });
      }
      const result = await shelfShots.decideShots({ client, keeper, entry, action });
      return result.ok ? sendOk(res, {}) : sendError(res, 'conflict', { reason: result.error });
    }
    if (action !== 'done') {
      return sendError(res, 'bad-request');
    }
    await inbox.removeEntries(keeper, i => i.id === id);
    return sendOk(res, {});
  } catch (e) {
    return sendError(res, 'failed');
  }
};

const foundingSeller = async (req, res) => {
  const admin = await requireUser(req, res, { admin: true });
  if (!admin || !adminLimit(res, admin.userId)) {
    return null;
  }
  const { user, on } = req.body || {};
  // A user ID, or a profile link that has the ID in it
  const userId = typeof user === 'string' ? (user.match(UUID_IN_TEXT) || [])[0] : null;
  if (!userId || typeof on !== 'boolean') {
    return sendError(res, 'bad-request');
  }
  const client = getIntegrationClient();
  const keeper = getKeeper();
  if (!client || !keeper) {
    return sendError(res, 'setup-needed');
  }
  try {
    const id = userId.toLowerCase();
    const result = await sellerLimits.setFoundingSeller({ client, userId: id, on });
    if (!result.ok) {
      return sendError(res, 'not-found');
    }
    // The flag itself is in the seller's metadata. This list is only what the page shows.
    let founders = [];
    await keeper.update(FOUNDERS_KEY, current => {
      const others = (Array.isArray(current) ? current : []).filter(f => f && f.id !== id);
      founders = on
        ? [...others, { id, name: result.name.slice(0, 40), at: new Date().toISOString() }].slice(
            -MAX_FOUNDERS
          )
        : others;
      return founders;
    });
    return sendOk(res, { founders, name: result.name });
  } catch (e) {
    return sendError(res, 'failed');
  }
};

module.exports = {
  adminDecide,
  adminList,
  block: block(true),
  foundingSeller,
  linksRemove: linksChange('remove'),
  linksRequest: linksChange('request'),
  linksStatus,
  report,
  sellerLimitsStatus,
  unblock: block(false),
};
