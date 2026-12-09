/**
 * CapeSwap away mode (fix #34): the plain rules, no I/O.
 *
 * What is kept on the seller's profile:
 *   publicData.awayUntil     '2027-01-05', the date the profile shows ("Away until Jan 5")
 *   publicData.awayReopenAt  the moment that date starts where the seller is (ISO time)
 *   privateData.capeswapAway { listingIds: [...], since: ISO time }, the listings away mode
 *                            closed, so only those open again
 */
const flags = require('../capeswapReview/flags');
const configAway = require('../../../src/config/configCapeSwapAway');

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_LISTINGS = 500;

const PUBLIC_UNTIL = 'awayUntil';
const PUBLIC_REOPEN_AT = 'awayReopenAt';
const PRIVATE_KEY = 'capeswapAway';

/**
 * Checks the date the seller picked. The browser sends the date and the moment it starts
 * where the seller is (their own midnight), so the listings open on their own day.
 *
 * @param {Object} body { until: 'YYYY-MM-DD', reopenAt: ISO time }
 * @param {number} nowMs
 * @param {number?} maxDays
 * @returns {{ ok: true, until: string, reopenAt: string }|{ ok: false, error: string }}
 */
const checkAwayRequest = (body, nowMs, maxDays = configAway.maxDays) => {
  const until = typeof body?.until === 'string' ? body.until : '';
  const reopenMs = Date.parse(body?.reopenAt);
  if (!DATE_PATTERN.test(until) || !Number.isFinite(reopenMs)) {
    return { ok: false, error: 'bad-date' };
  }
  // The date and the moment must agree (time zones are at most 14 hours from UTC)
  const dateMs = Date.parse(`${until}T00:00:00Z`);
  if (!Number.isFinite(dateMs) || Math.abs(reopenMs - dateMs) > DAY_MS) {
    return { ok: false, error: 'bad-date' };
  }
  if (reopenMs <= nowMs) {
    return { ok: false, error: 'date-passed' };
  }
  if (reopenMs > nowMs + (maxDays + 1) * DAY_MS) {
    return { ok: false, error: 'too-far' };
  }
  return { ok: true, until, reopenAt: new Date(reopenMs).toISOString() };
};

/**
 * Is a listing kept closed by the site itself (a review, or the In-Hand check)? Then away mode
 * never opens it.
 *
 * @param {Object?} metadata the listing's metadata
 * @returns {boolean}
 */
const keptClosedBySite = metadata =>
  flags.mustStayClosed(metadata || {}) || metadata?.inHandBlock?.closed === true;

/**
 * Should this closed listing open again now?
 *
 * @param {Object?} listing { attributes: { state, metadata } }
 * @returns {boolean}
 */
const shouldReopen = listing => {
  const { state, metadata } = listing?.attributes || {};
  return state === 'closed' && !keptClosedBySite(metadata);
};

const listingIdsOf = privateData => {
  const list = privateData?.[PRIVATE_KEY]?.listingIds;
  return Array.isArray(list)
    ? [...new Set(list.filter(id => typeof id === 'string' && UUID_PATTERN.test(id)))].slice(
        0,
        MAX_LISTINGS
      )
    : [];
};

/**
 * Is this seller away and their date come?
 *
 * @param {Object} user a user from the Integration API
 * @param {number} nowMs
 * @returns {boolean}
 */
const isDue = (user, nowMs) => {
  const { publicData, privateData } = user?.attributes?.profile || {};
  const reopenMs = Date.parse(publicData?.[PUBLIC_REOPEN_AT]);
  const isAway = !!publicData?.[PUBLIC_UNTIL] || !!privateData?.[PRIVATE_KEY];
  return isAway && (!Number.isFinite(reopenMs) || reopenMs <= nowMs);
};

// What turning away mode on writes on the profile
const awayProfile = ({ until, reopenAt, listingIds, since }) => ({
  publicData: { [PUBLIC_UNTIL]: until, [PUBLIC_REOPEN_AT]: reopenAt },
  privateData: { [PRIVATE_KEY]: { listingIds: listingIds.slice(0, MAX_LISTINGS), since } },
});

// What ending it writes: the keys are removed
const backProfile = () => ({
  publicData: { [PUBLIC_UNTIL]: null, [PUBLIC_REOPEN_AT]: null },
  privateData: { [PRIVATE_KEY]: null },
});

module.exports = {
  MAX_LISTINGS,
  PRIVATE_KEY,
  checkAwayRequest,
  keptClosedBySite,
  shouldReopen,
  listingIdsOf,
  isDue,
  awayProfile,
  backProfile,
};
