/**
 * CapeSwap AI features: daily limits for the one-tap features.
 *
 * A signed-in person is counted by their user ID. A visitor who is not signed in is counted
 * twice: by a short-lived id kept in a cookie for one day (cs_aid), and by a scrambled form of
 * their internet address, which may use a few times as many (people at one address, such as a
 * school or an office, share it). Clearing the cookie gives a new id, but the address still
 * counts. Neither id nor address is ever written to a log.
 */
const crypto = require('crypto');
const { createLimiter, visitorKey } = require('./limits');
const settings = require('./settings');

const COOKIE = 'cs_aid';
const COOKIE_DAYS = 1;
const ID_PATTERN = /^[a-f0-9]{32}$/;

/**
 * The visitor's short-lived id: read from the cookie, or made and set now.
 *
 * @param {Object} req
 * @param {Object} res
 * @returns {string}
 */
const anonymousId = (req, res) => {
  const existing = req?.cookies?.[COOKIE];
  if (typeof existing === 'string' && ID_PATTERN.test(existing)) {
    return existing;
  }
  // A first visit: one new id for the whole request, however often it is asked for
  if (req && req.capeswapAnonId) {
    return req.capeswapAnonId;
  }
  const id = crypto.randomBytes(16).toString('hex');
  if (req) {
    req.capeswapAnonId = id;
  }
  if (res && typeof res.cookie === 'function') {
    res.cookie(COOKIE, id, {
      maxAge: COOKIE_DAYS * 24 * 60 * 60 * 1000,
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.REACT_APP_SHARETRIBE_USING_SSL === 'true',
    });
  }
  return id;
};

/**
 * A limit for one feature.
 *
 * @param {Object} options
 * @param {number} options.perDay uses per person per day
 * @param {number?} options.perMinute uses per person in any 60 seconds
 * @param {Function?} options.now tests only
 * @returns {{ take, refund, left }}
 */
const createVisitorLimiter = ({
  perDay,
  perMinute = settings.LIMITS.perMinute,
  now = () => Date.now(),
}) => {
  const byPerson = createLimiter({ perDay, perMinute, now });
  const byAddress = createLimiter({
    perDay: perDay * settings.LIMITS.visitorAddressFactor,
    perMinute: perMinute * settings.LIMITS.visitorAddressFactor,
    now,
  });

  const keysFor = (req, res, userId) =>
    userId
      ? { person: `user:${userId}`, address: null }
      : { person: `anon:${anonymousId(req, res)}`, address: visitorKey(req, null) };

  return {
    /**
     * Use one. countForDay false: a saved answer costs nothing, so only the minute counts.
     *
     * @returns {{ ok: boolean, reason?: 'day'|'minute', retryAfterSeconds?: number, left?: number }}
     */
    take(req, res, userId, { countForDay = true } = {}) {
      const keys = keysFor(req, res, userId);
      const person = byPerson.take(keys.person, { countForDay });
      if (!person.ok || !keys.address) {
        return person;
      }
      const address = byAddress.take(keys.address, { countForDay });
      if (!address.ok) {
        byPerson.refund(keys.person);
        return address;
      }
      return person;
    },
    /**
     * Give one back, when the AI failed and nothing was delivered.
     */
    refund(req, res, userId) {
      const keys = keysFor(req, res, userId);
      byPerson.refund(keys.person);
      if (keys.address) {
        byAddress.refund(keys.address);
      }
    },
    left(req, res, userId) {
      return byPerson.left(keysFor(req, res, userId).person);
    },
  };
};

module.exports = { createVisitorLimiter, anonymousId, COOKIE };
