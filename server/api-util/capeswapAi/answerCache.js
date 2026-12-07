/**
 * CapeSwap AI features: saved answers. The same question gets the same answer, so a repeat
 * costs nothing. Kept in the server's memory (lost when the server restarts, which only means
 * one new AI call).
 *
 * Each feature keeps its own shelf with its own size. A key is made from everything the
 * answer depends on (for a listing: its text, details and photos), so a changed listing gets
 * a fresh answer by itself.
 */
const crypto = require('crypto');
const { logCacheHit } = require('./claudeClient');

/**
 * A key made from any number of parts (text, numbers, objects).
 *
 * @returns {string}
 */
const cacheKey = (...parts) =>
  crypto
    .createHash('sha256')
    .update(JSON.stringify(parts))
    .digest('hex')
    .slice(0, 40);

/**
 * @param {Object} options
 * @param {number} options.ttlMs how long an answer is kept
 * @param {number?} options.maxEntries the most answers kept; the oldest go first
 * @param {Function?} options.now tests only
 */
const createAnswerCache = ({ ttlMs, maxEntries = 1000, now = Date.now }) => {
  const entries = new Map(); // key => { value, expiresAt }
  const pending = new Map(); // key => Promise, so two people asking at once make one call

  const get = key => {
    const entry = entries.get(key);
    if (!entry) {
      return undefined;
    }
    if (entry.expiresAt <= now()) {
      entries.delete(key);
      return undefined;
    }
    return entry.value;
  };

  const set = (key, value, ttl = ttlMs) => {
    entries.delete(key);
    entries.set(key, { value, expiresAt: now() + ttl });
    while (entries.size > maxEntries) {
      entries.delete(entries.keys().next().value);
    }
  };

  /**
   * The saved answer, or a new one from compute() (which is then saved).
   *
   * @param {string} feature for the log
   * @param {string} key
   * @param {Function} compute () => Promise<value>
   * @returns {Promise<{ value, cached: boolean }>}
   */
  const remember = async (feature, key, compute) => {
    const saved = get(key);
    if (saved !== undefined) {
      logCacheHit(feature);
      return { value: saved, cached: true };
    }
    if (pending.has(key)) {
      const value = await pending.get(key);
      logCacheHit(feature);
      return { value, cached: true };
    }
    const promise = new Promise(resolve => resolve(compute()));
    pending.set(key, promise);
    try {
      const value = await promise;
      set(key, value);
      return { value, cached: false };
    } finally {
      pending.delete(key);
    }
  };

  return { get, set, remember, clear: () => entries.clear(), size: () => entries.size };
};

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

module.exports = { createAnswerCache, cacheKey, HOUR_MS, DAY_MS };
