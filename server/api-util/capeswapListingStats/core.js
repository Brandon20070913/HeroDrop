/**
 * CapeSwap listing stats (fix #33 of the "50 fixes" job): the plain rules, no I/O.
 *
 * What is kept on a listing, in metadata.capeswapStats (anyone can read listing metadata, so it
 * holds counts only, never who viewed or asked):
 *
 *   { views: { '2026-12-08': 12, ... },  // views per day (UTC), the last 30 days only
 *     aiQuestions: 7 }                     // questions asked with "Ask about this item", in all
 */
const VIEW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const dayOf = ms => new Date(ms).toISOString().slice(0, 10);

/**
 * The days that count as "the last 30 days", today included.
 *
 * @param {number} nowMs
 * @returns {Set<string>} e.g. '2026-12-08'
 */
const recentDays = nowMs => {
  const days = new Set();
  for (let i = 0; i < VIEW_DAYS; i += 1) {
    days.add(dayOf(nowMs - i * DAY_MS));
  }
  return days;
};

const countOf = n => (Number.isInteger(n) && n > 0 ? n : 0);

/**
 * Adds the views and questions counted since the last save to what the listing has. Days older
 * than 30 are dropped.
 *
 * @param {Object?} saved metadata.capeswapStats
 * @param {{ views: Object, aiQuestions: number }} pending
 * @param {number} nowMs
 * @returns {Object} the new metadata.capeswapStats
 */
const mergeStats = (saved, pending, nowMs) => {
  const keep = recentDays(nowMs);
  const views = {};
  Object.entries(saved?.views || {}).forEach(([day, n]) => {
    if (keep.has(day) && countOf(n) > 0) {
      views[day] = countOf(n);
    }
  });
  Object.entries(pending?.views || {}).forEach(([day, n]) => {
    if (keep.has(day) && countOf(n) > 0) {
      views[day] = (views[day] || 0) + countOf(n);
    }
  });
  return {
    views,
    aiQuestions: countOf(saved?.aiQuestions) + countOf(pending?.aiQuestions),
  };
};

/**
 * Views in the last 30 days.
 *
 * @param {Object?} stats metadata.capeswapStats
 * @param {number} nowMs
 * @returns {number}
 */
const viewsLast30Days = (stats, nowMs) => {
  const keep = recentDays(nowMs);
  return Object.entries(stats?.views || {}).reduce(
    (sum, [day, n]) => (keep.has(day) ? sum + countOf(n) : sum),
    0
  );
};

/**
 * Hearts per listing, from the users' saved favorites (each user's private data "favorites",
 * a list of listing IDs).
 *
 * @param {Array<Object>} users Integration API users
 * @returns {Map<string, number>}
 */
const countHearts = users => {
  const counts = new Map();
  (users || []).forEach(user => {
    const list = user?.attributes?.profile?.privateData?.favorites;
    if (!Array.isArray(list)) {
      return;
    }
    const ids = list
      .filter(id => typeof id === 'string' && UUID_PATTERN.test(id))
      .map(id => id.toLowerCase());
    new Set(ids).forEach(id => {
      counts.set(id, (counts.get(id) || 0) + 1);
    });
  });
  return counts;
};

module.exports = {
  VIEW_DAYS,
  UUID_PATTERN,
  dayOf,
  mergeStats,
  viewsLast30Days,
  countHearts,
};
