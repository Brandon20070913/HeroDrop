/**
 * CapeSwap Verified collector links (22 features, 2).
 *
 * A seller adds an Instagram, Reddit, Discord or Whatnot link in their profile settings.
 * CapeSwap gives them a short code to put in that bio. The request shows on /admin; the owner
 * opens the page, sees the code there, and taps Approve. CapeSwap's server never visits the
 * other site.
 *
 * Saved in the seller's user metadata (only CapeSwap can write it, with the Integration API;
 * the seller can't approve themselves):
 *
 *   capeswapLinks: {
 *     instagram: { handle, url, code, status: 'pending'|'approved'|'rejected', requestedAt, decidedAt }
 *   }
 *
 * The profile shows approved links only (src/util/capeswapSafetyCore.js, approvedLinksOf).
 * The code is made from the seller's account, the place and the name, with a secret of this
 * server, so the same request always gets the same code.
 */
const crypto = require('crypto');
const configFeatures22 = require('../../../src/config/configFeatures22');
const core = require('../../../src/util/capeswapSafetyCore');
const inbox = require('./inbox');

const PLATFORMS = configFeatures22.linkPlatforms;
// Letters and digits that are hard to mix up (no 0/O, 1/I/L)
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const fallbackSecret = crypto.randomBytes(32).toString('hex');
const secret = (env = process.env) => env.SHARETRIBE_INTEGRATION_CLIENT_SECRET || fallbackSecret;

const codeFor = (userId, platform, handle, env = process.env) => {
  const bytes = crypto
    .createHmac('sha256', secret(env))
    .update(`verified-link:${userId}:${platform}:${handle}`)
    .digest();
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `CAPE-${code}`;
};

const log = entry => {
  console.log(`[capeswap-links] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const pointerId = (userId, platform) => inbox.entryId('link', userId, platform);

/**
 * What the seller sees in their settings: one entry per place.
 *
 * @param {Object} metadata the seller's user metadata
 * @returns {Object} { instagram: { handle, url, code, status } | null, ... }
 */
const linksForOwner = metadata => {
  const saved = core.linksOf(metadata);
  return PLATFORMS.reduce((all, platform) => {
    const link = saved[platform];
    return {
      ...all,
      [platform]: link
        ? { handle: link.handle, url: link.url || null, code: link.code, status: link.status }
        : null,
    };
  }, {});
};

/**
 * The seller asks for a link to be verified (or changes the name: that starts over).
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {Object} params.keeper the private notebook
 * @param {Object} params.user the signed-in member (the SDK's current user resource)
 * @param {string} params.platform
 * @param {string} params.link what they typed
 * @returns {Promise<Object>} { ok: true, links } or { ok: false, error }
 */
const requestLink = async ({ client, keeper, user, platform, link, now = new Date() }) => {
  const userId = idOf(user?.id);
  const parsed = PLATFORMS.includes(platform) ? core.parseLink(platform, link) : null;
  if (!userId || !parsed) {
    return { ok: false, error: 'bad-link' };
  }
  const metadata = user.attributes?.profile?.metadata || {};
  const saved = core.linksOf(metadata);
  const before = saved[platform];
  if (before && before.handle === parsed.handle && before.status !== core.LINK_REJECTED) {
    // The same name again: nothing to do (an approved link stays approved)
    return { ok: true, links: linksForOwner(metadata), unchanged: true };
  }
  const entry = {
    handle: parsed.handle,
    url: parsed.url,
    code: codeFor(userId, platform, parsed.handle),
    status: core.LINK_PENDING,
    requestedAt: now.toISOString(),
  };
  const next = { ...saved, [platform]: entry };
  await client.post('users/update_profile', { id: userId, metadata: { [core.LINKS_KEY]: next } });
  await inbox.removeEntries(keeper, i => i.id === pointerId(userId, platform));
  await inbox.addEntry(keeper, {
    id: pointerId(userId, platform),
    k: 'link',
    user: userId,
    name: inbox.nameOf(user),
    platform,
    handle: entry.handle,
    code: entry.code,
    at: entry.requestedAt,
  });
  log({ event: 'requested', platform });
  return { ok: true, links: linksForOwner({ [core.LINKS_KEY]: next }) };
};

/**
 * The seller takes a link away.
 */
const removeLink = async ({ client, keeper, user, platform }) => {
  const userId = idOf(user?.id);
  if (!userId || !PLATFORMS.includes(platform)) {
    return { ok: false, error: 'bad-link' };
  }
  const metadata = user.attributes?.profile?.metadata || {};
  const saved = core.linksOf(metadata);
  if (!saved[platform]) {
    return { ok: true, links: linksForOwner(metadata), unchanged: true };
  }
  const next = { ...saved };
  delete next[platform];
  await client.post('users/update_profile', { id: userId, metadata: { [core.LINKS_KEY]: next } });
  if (keeper) {
    await inbox.removeEntries(keeper, i => i.id === pointerId(userId, platform));
  }
  log({ event: 'removed', platform });
  return { ok: true, links: linksForOwner({ [core.LINKS_KEY]: next }) };
};

/**
 * The owner's decision on /admin.
 *
 * @param {Object} params
 * @param {string} params.userId the seller
 * @param {string} params.platform
 * @param {string} params.handle the name the owner looked at (a request changed since then is
 *   not decided by an old tap)
 * @param {'approve'|'reject'} params.action
 * @returns {Promise<Object>} { ok: true } or { ok: false, error }
 */
const decideLink = async ({
  client,
  keeper,
  userId,
  platform,
  handle,
  action,
  now = new Date(),
}) => {
  if (!PLATFORMS.includes(platform) || !['approve', 'reject'].includes(action)) {
    return { ok: false, error: 'bad-request' };
  }
  let user = null;
  try {
    user = (await client.get('users/show', { id: userId }))?.data || null;
  } catch (e) {
    if (e?.status !== 404) {
      throw e;
    }
  }
  const saved = core.linksOf(user?.attributes?.profile?.metadata);
  const link = saved[platform];
  if (!user || !link || link.handle !== handle || link.status !== core.LINK_PENDING) {
    // Gone or changed: the old request leaves the inbox
    await inbox.removeEntries(
      keeper,
      i => i.id === pointerId(userId, platform) && i.handle === handle
    );
    return { ok: false, error: 'changed' };
  }
  const next = {
    ...saved,
    [platform]: {
      ...link,
      status: action === 'approve' ? core.LINK_APPROVED : core.LINK_REJECTED,
      decidedAt: now.toISOString(),
    },
  };
  await client.post('users/update_profile', { id: userId, metadata: { [core.LINKS_KEY]: next } });
  await inbox.removeEntries(keeper, i => i.id === pointerId(userId, platform));
  log({ event: action === 'approve' ? 'approved' : 'rejected', platform });
  return { ok: true };
};

module.exports = { codeFor, decideLink, linksForOwner, removeLink, requestLink, PLATFORMS };
