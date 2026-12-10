/**
 * CapeSwap: the server's own private notebook.
 *
 * The site has no database. A few things still have to be remembered by the server alone:
 * where the event watcher stopped reading, and the admin inbox (reports about people and
 * chats, flagged messages, verified link requests). They can't sit on the person or the order
 * they are about, because the people involved could then read them.
 *
 * So they are kept in the private data of one account, the "keeper": the first user ID in
 * ADMIN_USER_IDS (or CAPESWAP_KEEPER_USER_ID when set). Private data is visible to that
 * account and to CapeSwap's server only. The server writes it with the Integration API.
 *
 * Without a keeper (or without the Integration API keys) getKeeper() answers null: the watcher
 * then remembers its place only until the next restart, and the inbox is not available.
 *
 * One server writes at a time: every change reads the newest copy first, changes it and saves
 * it, one after another.
 */
const { adminUserIds } = require('../capeswapReview/admins');
const { getIntegrationClient } = require('../capeswapIntegration');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const READ_CACHE_MS = 10 * 1000;

const keeperUserId = (env = process.env) => {
  const own = `${env.CAPESWAP_KEEPER_USER_ID || ''}`.trim();
  if (UUID_PATTERN.test(own)) {
    return own.toLowerCase();
  }
  return adminUserIds(env)[0] || null;
};

/**
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {string} options.userId the keeper account
 * @param {Function?} options.now
 * @returns {{ read: Function, update: Function, userId: string }}
 */
const createKeeper = ({ client, userId, now = () => Date.now() }) => {
  let queue = Promise.resolve();
  let cache = null; // { at, privateData }

  const fetchPrivateData = async () => {
    const res = await client.get('users/show', { id: userId });
    const privateData = res?.data?.attributes?.profile?.privateData;
    if (!res?.data) {
      const error = new Error('The keeper account was not found.');
      error.status = 404;
      throw error;
    }
    cache = {
      at: now(),
      privateData: privateData && typeof privateData === 'object' ? privateData : {},
    };
    return cache.privateData;
  };

  /**
   * The saved value of one key, or null. A copy up to 10 seconds old may be used.
   */
  const read = async (key, { fresh = false } = {}) => {
    const privateData =
      !fresh && cache && now() - cache.at < READ_CACHE_MS
        ? cache.privateData
        : await fetchPrivateData();
    const value = privateData[key];
    return value === undefined ? null : value;
  };

  /**
   * Changes one key: change(current) answers the new value, or undefined to leave it alone.
   * Changes run one at a time, each on the newest saved copy.
   *
   * @returns {Promise<any>} the value now saved
   */
  const update = (key, change) => {
    const run = async () => {
      const privateData = await fetchPrivateData();
      const current = privateData[key] === undefined ? null : privateData[key];
      const next = await change(current);
      if (next === undefined) {
        return current;
      }
      await client.post('users/update_profile', { id: userId, privateData: { [key]: next } });
      cache = { at: now(), privateData: { ...privateData, [key]: next } };
      return next;
    };
    const result = queue.then(run, run);
    // One failed change never blocks the ones after it
    queue = result.catch(() => undefined);
    return result;
  };

  return { read, update, userId };
};

let shared = null;
let sharedFor = null;

/**
 * The shared keeper, or null when there is no keeper account or no Integration API keys.
 */
const getKeeper = (env = process.env) => {
  const client = getIntegrationClient();
  const userId = keeperUserId(env);
  if (!client || !userId) {
    return null;
  }
  if (!shared || sharedFor !== userId || shared.client !== client) {
    shared = { client, keeper: createKeeper({ client, userId }) };
    sharedFor = userId;
  }
  return shared.keeper;
};

// Tests only
const setKeeperForTests = keeper => {
  shared = keeper ? { client: getIntegrationClient(), keeper } : null;
  sharedFor = keeper ? keeper.userId : null;
};

module.exports = { createKeeper, getKeeper, keeperUserId, setKeeperForTests };
