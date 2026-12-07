/**
 * CapeSwap AI features: counts how often each person used a feature, to cap the cost.
 *
 * The counts live in the server's memory. They start again when the server restarts (on
 * Render's free plan that also happens after 15 quiet minutes), so they are a brake, not a
 * wall. The site-wide daily cap in claudeClient.js and a spending limit in the Anthropic
 * Console are the other two brakes.
 *
 * A "who" is a seller's user ID, or for a visitor who is not signed in a scrambled form of
 * their internet address (see visitorKey). Neither is ever written to a log.
 */
const crypto = require('crypto');

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

const todayUtc = now => new Date(now).toISOString().slice(0, 10);

/**
 * A counter for one feature.
 *
 * @param {Object} options
 * @param {number?} options.perDay uses per person per day (days start at midnight UTC)
 * @param {number?} options.perMinute uses per person in any 60 seconds
 * @param {Function?} options.now for tests: returns the time in milliseconds
 */
const createLimiter = ({ perDay = Infinity, perMinute = Infinity, now = Date.now } = {}) => {
  // who => { date, count, recent: [timestamps] }
  const entries = new Map();

  const entryFor = (who, time) => {
    const date = todayUtc(time);
    const entry = entries.get(who);
    if (!entry || entry.date !== date) {
      const fresh = { date, count: 0, recent: entry ? entry.recent : [] };
      entries.set(who, fresh);
      return fresh;
    }
    return entry;
  };

  const forgetOld = time => {
    // Keep the memory small: drop people who used nothing today and nothing this minute.
    if (entries.size < 5000) {
      return;
    }
    const date = todayUtc(time);
    entries.forEach((entry, who) => {
      const recent = entry.recent.filter(t => time - t < MINUTE_MS);
      if (entry.date !== date && recent.length === 0) {
        entries.delete(who);
      }
    });
  };

  return {
    /**
     * Use one. Answers whether it was allowed.
     *
     * @param {string} who
     * @param {Object?} options
     * @param {boolean?} options.countForDay false: count it for the per-minute limit only
     *   (a saved answer costs nothing, so it does not use up the day)
     * @returns {{ ok: boolean, reason?: 'day'|'minute', retryAfterSeconds?: number, left?: number }}
     */
    take(who, { countForDay = true } = {}) {
      const time = now();
      forgetOld(time);
      const entry = entryFor(who, time);
      entry.recent = entry.recent.filter(t => time - t < MINUTE_MS);

      if (entry.recent.length >= perMinute) {
        const oldest = entry.recent[0];
        return {
          ok: false,
          reason: 'minute',
          retryAfterSeconds: Math.max(1, Math.ceil((oldest + MINUTE_MS - time) / 1000)),
        };
      }
      if (countForDay && entry.count >= perDay) {
        const nextDay = Date.parse(`${entry.date}T00:00:00.000Z`) + DAY_MS;
        return {
          ok: false,
          reason: 'day',
          retryAfterSeconds: Math.max(1, Math.ceil((nextDay - time) / 1000)),
        };
      }
      entry.recent.push(time);
      if (countForDay) {
        entry.count += 1;
      }
      return { ok: true, left: perDay === Infinity ? null : perDay - entry.count };
    },

    /**
     * Give one back, when the AI failed and nothing was delivered.
     *
     * @param {string} who
     */
    refund(who) {
      const entry = entries.get(who);
      if (entry && entry.count > 0) {
        entry.count -= 1;
      }
      if (entry && entry.recent.length > 0) {
        entry.recent.pop();
      }
    },

    /**
     * How many are left today, without using one.
     *
     * @param {string} who
     * @returns {number}
     */
    left(who) {
      const entry = entryFor(who, now());
      return perDay === Infinity ? Infinity : Math.max(0, perDay - entry.count);
    },
  };
};

// A secret made fresh each time the server starts. The scrambled internet address can't be
// turned back into the address, and means nothing outside this running server.
const SALT = crypto.randomBytes(16).toString('hex');

/**
 * Who is asking: the signed-in user's ID, or a scrambled internet address for a visitor.
 *
 * @param {Object} req the Express request
 * @param {string?} userId the signed-in user's ID, when there is one
 * @returns {string}
 */
const visitorKey = (req, userId) => {
  if (userId) {
    return `user:${userId}`;
  }
  const ip = (req && (req.ip || req.socket?.remoteAddress)) || 'unknown';
  const hash = crypto
    .createHash('sha256')
    .update(`${SALT}:${ip}`)
    .digest('hex')
    .slice(0, 32);
  return `visitor:${hash}`;
};

module.exports = { createLimiter, visitorKey };
