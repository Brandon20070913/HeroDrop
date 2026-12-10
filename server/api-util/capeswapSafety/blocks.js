/**
 * CapeSwap Block (22 features, 5): who a member has blocked.
 *
 * Short lists, each in a member's own private data (only that member and CapeSwap's server
 * can read private data):
 *
 *   capeswapBlocked:      the people this member blocked. This is the list that counts.
 *   capeswapBlockedNames: their display names, for the "People you blocked" list.
 *   capeswapBlockedBy:    the people who blocked this member, so the website can hide their
 *                         listings from this member too. A copy, kept by the server.
 *
 * What a block does:
 *   - The blocked person can't buy from the person who blocked them. The server checks the
 *     seller's own list when an order starts (assertBuyerNotBlocked, used by
 *     /api/initiate-privileged), so it can't be skipped.
 *   - Each one's listings are hidden from the other, and the chat box is hidden in an order
 *     the two already share. The website does this. A message sent anyway is flagged for the
 *     owner (messageWatch.js).
 */
const configFeatures22 = require('../../../src/config/configFeatures22');

const BLOCKED_KEY = 'capeswapBlocked';
const BLOCKED_NAMES_KEY = 'capeswapBlockedNames';
const BLOCKED_BY_KEY = 'capeswapBlockedBy';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CACHE_MS = 2 * 60 * 1000;
const CACHE_MAX = 2000;
const CHECK_TIMEOUT_MS = 3000;
const MAX_NAME = 40;
const ERROR_TEXT = 'capeswapSafety/blocked';

// sellerId => { at, ids: Set }
const cache = new Map();

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const listOf = (privateData, key) =>
  Array.isArray(privateData?.[key])
    ? privateData[key].filter(id => UUID_PATTERN.test(`${id}`))
    : [];

const namesOf = (privateData, ids) => {
  const saved = privateData?.[BLOCKED_NAMES_KEY];
  const names = saved && typeof saved === 'object' ? saved : {};
  return ids.reduce(
    (kept, id) => (typeof names[id] === 'string' ? { ...kept, [id]: names[id] } : kept),
    {}
  );
};

const log = entry => {
  // Counts and what happened only. Never who.
  console.log(`[capeswap-blocks] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * Blocks or unblocks someone for the signed-in member.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {Object} params.user the signed-in member (the SDK's current user resource)
 * @param {string} params.targetId
 * @param {boolean} params.on true to block, false to unblock
 * @returns {Promise<Object>} { ok: true, blocked: [...], names, copied } or { ok: false, error }.
 *   "copied" is a promise that ends when the copy on the other person is saved (a web request
 *   doesn't have to wait for it).
 */
const setBlock = async ({ client, user, targetId, on }) => {
  const userId = idOf(user?.id);
  if (!userId || !UUID_PATTERN.test(`${targetId}`) || targetId === userId) {
    return { ok: false, error: 'bad-request' };
  }
  let target = null;
  try {
    target = (await client.get('users/show', { id: targetId }))?.data || null;
  } catch (e) {
    if (e?.status !== 404) {
      throw e;
    }
  }
  if (!target || target.attributes?.deleted) {
    return { ok: false, error: 'not-found' };
  }
  const targetPrivateData = target.attributes?.profile?.privateData || {};
  const myPrivateData = user.attributes?.profile?.privateData;
  const mine = listOf(myPrivateData, BLOCKED_KEY).filter(id => id !== targetId);
  if (on && mine.length >= configFeatures22.maxBlocked) {
    return { ok: false, error: 'too-many' };
  }
  const blocked = on ? [...mine, targetId] : mine;
  const targetName = `${target.attributes?.profile?.displayName || ''}`.slice(0, MAX_NAME);
  const names = { ...namesOf(myPrivateData, mine), ...(on ? { [targetId]: targetName } : {}) };
  await client.post('users/update_profile', {
    id: userId,
    privateData: { [BLOCKED_KEY]: blocked, [BLOCKED_NAMES_KEY]: names },
  });
  cache.delete(userId);

  // The copy on the other person, so the website hides this member's listings from them too
  const theirs = listOf(targetPrivateData, BLOCKED_BY_KEY).filter(id => id !== userId);
  const blockedBy = on ? [...theirs, userId].slice(-configFeatures22.maxBlocked) : theirs;
  const copied = client
    .post('users/update_profile', { id: targetId, privateData: { [BLOCKED_BY_KEY]: blockedBy } })
    .then(() => true)
    .catch(e => {
      log({ event: 'copy-failed', status: e?.status || null });
      return false;
    });
  log({ event: on ? 'blocked' : 'unblocked', count: blocked.length });
  return { ok: true, blocked, names, copied };
};

/**
 * Has this person blocked that one? Read from the blocker's own list (a copy up to 2 minutes
 * old may be used; a block made on this server is seen at once).
 */
const hasBlocked = async ({ client, blockerId, otherId, now = Date.now() }) => {
  if (!blockerId || !otherId || blockerId === otherId) {
    return false;
  }
  const saved = cache.get(blockerId);
  if (saved && now - saved.at < CACHE_MS) {
    return saved.ids.has(otherId);
  }
  const res = await client.get('users/show', { id: blockerId });
  const ids = new Set(listOf(res?.data?.attributes?.profile?.privateData, BLOCKED_KEY));
  if (cache.size >= CACHE_MAX) {
    cache.clear();
  }
  cache.set(blockerId, { at: now, ids });
  return ids.has(otherId);
};

/**
 * An error the checkout page can read: its statusText is "capeswapSafety/blocked".
 */
const createBlockedError = () => {
  const error = new Error(ERROR_TEXT);
  error.status = 403;
  error.statusText = ERROR_TEXT;
  error.data = { capeswapSafetyError: 'blocked' };
  error.isCapeSwapBlockedError = true;
  return error;
};

const isBlockedError = error => !!error && error.isCapeSwapBlockedError === true;

/**
 * Stops an order when the seller has blocked the buyer. If the check itself can't be made
 * (Sharetribe is slow or down), the order goes on: a block must never take the whole checkout
 * down.
 *
 * @param {Object} params
 * @param {Object|null} params.client the Integration API client (null: nothing is checked)
 * @param {string} params.sellerId
 * @param {string} params.buyerId
 * @returns {Promise<void>} rejects with createBlockedError() when blocked
 */
const assertCanBuy = async ({ client, sellerId, buyerId, timeoutMs = CHECK_TIMEOUT_MS }) => {
  if (!client || !sellerId || !buyerId) {
    return;
  }
  let blocked = false;
  let timer = null;
  try {
    blocked = await Promise.race([
      hasBlocked({ client, blockerId: sellerId, otherId: buyerId }),
      new Promise(resolve => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
  } catch (e) {
    log({ event: 'check-failed', status: e?.status || null });
  } finally {
    clearTimeout(timer);
  }
  if (blocked) {
    log({ event: 'order-stopped' });
    throw createBlockedError();
  }
};

/**
 * For /api/initiate-privileged: who is buying and who is selling, then assertCanBuy. It asks
 * Sharetribe with the buyer's own session, and reads nothing from the request body but the
 * listing's ID. Nothing is asked while Block and report is switched off.
 *
 * @param {Object} params
 * @param {Object} params.sdk the buyer's SDK
 * @param {Object|null} params.client the Integration API client
 * @param {string|Object} params.listingId
 * @param {boolean} params.isOn the feature's switch
 * @returns {Promise<void>} rejects with createBlockedError() when the seller blocked the buyer
 */
const assertBuyerNotBlocked = async ({ sdk, client, listingId, isOn }) => {
  if (!isOn || !client || !listingId) {
    return;
  }
  let sellerId = null;
  let buyerId = null;
  try {
    const [listing, me] = await Promise.all([
      sdk.listings.show({ id: listingId, include: ['author'], 'fields.listing': ['title'] }),
      sdk.currentUser.show(),
    ]);
    sellerId = idOf(listing?.data?.data?.relationships?.author?.data?.id);
    buyerId = idOf(me?.data?.data?.id);
  } catch (e) {
    // The order code right after this reports a missing listing or a signed-out buyer itself
    return;
  }
  await assertCanBuy({ client, sellerId, buyerId });
};

const clearCacheForTests = () => cache.clear();

module.exports = {
  BLOCKED_KEY,
  BLOCKED_BY_KEY,
  BLOCKED_NAMES_KEY,
  ERROR_TEXT,
  assertBuyerNotBlocked,
  assertCanBuy,
  clearCacheForTests,
  createBlockedError,
  hasBlocked,
  isBlockedError,
  listOf,
  setBlock,
};
