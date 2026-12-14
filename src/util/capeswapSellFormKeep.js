/**
 * User friction #38: what a seller types on a new listing, kept in this browser until the first
 * "Next" saves it as a draft. Before that nothing is saved anywhere, so a refresh, the Back button
 * or signing out used to lose it all.
 *
 * One copy per signed-in person, so someone else signing in on the same browser never sees it.
 * It's thrown away after 14 days.
 */
const PREFIX = 'capeswap.sellFormKeep.';
const KEEP_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

const storage = () => {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch (e) {
    return null;
  }
};

const keyFor = userId => (userId ? `${PREFIX}${userId}` : null);

const hasSomething = value =>
  Array.isArray(value)
    ? value.length > 0
    : value != null && typeof value === 'object'
    ? Object.values(value).some(hasSomething)
    : value != null && value !== '' && value !== false;

/**
 * True when the seller has typed or picked something that isn't just the form's start.
 *
 * @param {Object} values the form's values now
 * @param {Object} startValues the form's starting values
 * @returns {boolean}
 */
export const hasTypedSomething = (values, startValues = {}) =>
  Object.keys(values || {}).some(
    key =>
      hasSomething(values[key]) &&
      JSON.stringify(values[key]) !== JSON.stringify(startValues?.[key])
  );

/**
 * The kept values for this person, or null.
 *
 * @param {string} userId
 * @param {number} [now]
 * @returns {Object|null}
 */
export const readKeptSellForm = (userId, now = Date.now()) => {
  const s = storage();
  const key = keyFor(userId);
  if (!s || !key) {
    return null;
  }
  try {
    const kept = JSON.parse(s.getItem(key));
    if (!kept || typeof kept.values !== 'object' || !kept.savedAt) {
      return null;
    }
    if (now - kept.savedAt > KEEP_DAYS * DAY_MS) {
      s.removeItem(key);
      return null;
    }
    return kept.values;
  } catch (e) {
    return null;
  }
};

/**
 * Keep the values for this person, or forget them when there is nothing worth keeping.
 *
 * @param {string} userId
 * @param {Object} values
 * @param {Object} startValues
 * @param {number} [now]
 */
export const keepSellForm = (userId, values, startValues, now = Date.now()) => {
  const s = storage();
  const key = keyFor(userId);
  if (!s || !key) {
    return;
  }
  try {
    if (hasTypedSomething(values, startValues)) {
      s.setItem(key, JSON.stringify({ savedAt: now, values }));
    } else {
      s.removeItem(key);
    }
  } catch (e) {
    // Storage full or blocked (private mode): the form still works, it just isn't kept
  }
};

/**
 * Forget the kept values for this person.
 *
 * @param {string} userId
 */
export const forgetKeptSellForm = userId => {
  const s = storage();
  const key = keyFor(userId);
  if (!s || !key) {
    return;
  }
  try {
    s.removeItem(key);
  } catch (e) {
    // ignore
  }
};
