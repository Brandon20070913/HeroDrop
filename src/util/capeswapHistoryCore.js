/**
 * CapeSwap History (17): the rules, shared by the order page, the listing page and the server.
 *
 * When a buyer sells on what they bought here, the new listing carries the item's CapeSwap
 * history in its metadata (which only the server writes, so sellers can't change it):
 *
 *   history: [{ monthYear: '2027-02', conditionThen: 'like-new', editionNumber: 123 }, ...]
 *
 * One entry per earlier sale on CapeSwap, oldest first: the month the order was completed, the
 * condition the listing gave then (a condition option), and its edition number then. No
 * prices, people or listing IDs: anyone can read listing metadata.
 *
 * A plain "module.exports" file with no imports, so the server can use it too.
 */

const MAX_HISTORY = 20;
const MONTH_YEAR = /^\d{4}-(0[1-9]|1[0-2])$/;
const CONDITION_OPTION = /^[a-z0-9][a-z0-9-]{0,39}$/;

// The order is completed: the buyer has it and the claim window is over
const COMPLETED_TRANSITIONS = [
  'transition/auto-complete',
  'transition/review-1-by-provider',
  'transition/review-2-by-provider',
  'transition/review-1-by-customer',
  'transition/review-2-by-customer',
  'transition/expire-review-period',
  'transition/expire-provider-review-period',
  'transition/expire-customer-review-period',
];

const isWholeNumber = n => Number.isInteger(n) && n > 0;

/**
 * @param {string} lastTransition
 * @returns {boolean}
 */
const isOrderCompleted = lastTransition => COMPLETED_TRANSITIONS.includes(lastTransition);

/**
 * When the order was completed (the auto-complete), as an ISO time, or null.
 *
 * @param {Array<Object>} transitions [{ transition, createdAt }]
 * @returns {string|null}
 */
const completedAtOf = transitions => {
  const list = Array.isArray(transitions) ? transitions : [];
  const done = list.find(t => COMPLETED_TRANSITIONS.includes(t?.transition));
  const at = done?.createdAt;
  const time = at instanceof Date ? at.getTime() : Date.parse(at);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};

/**
 * '2027-02' from an ISO time (UTC), or null.
 */
const monthYearOf = iso => {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) {
    return null;
  }
  return new Date(time).toISOString().slice(0, 7);
};

/**
 * The saved history, keeping only well-formed entries (at most the last 20).
 *
 * @param {*} value metadata.history
 * @returns {Array<{ monthYear: string, conditionThen: string|null, editionNumber: number|null }>}
 */
const cleanHistory = value => {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter(e => e && typeof e === 'object' && MONTH_YEAR.test(e.monthYear))
    .map(e => ({
      monthYear: e.monthYear,
      conditionThen:
        typeof e.conditionThen === 'string' && CONDITION_OPTION.test(e.conditionThen)
          ? e.conditionThen
          : null,
      editionNumber: isWholeNumber(e.editionNumber) ? e.editionNumber : null,
    }))
    .slice(-MAX_HISTORY);
};

/**
 * The history for the new listing: the earlier listing's history plus the order that just
 * finished.
 *
 * @param {Object} params
 * @param {*} params.earlierHistory the earlier listing's metadata.history
 * @param {Object} params.earlierPublicData the earlier listing's public data
 * @param {string} params.completedAt when the order was completed
 * @returns {Array<Object>|null} null when the order has no completion time
 */
const nextHistoryOf = ({ earlierHistory, earlierPublicData, completedAt }) => {
  const monthYear = monthYearOf(completedAt);
  if (!monthYear) {
    return null;
  }
  const pub = earlierPublicData || {};
  const entry = {
    monthYear,
    conditionThen:
      typeof pub.condition === 'string' && CONDITION_OPTION.test(pub.condition)
        ? pub.condition
        : null,
    editionNumber: isWholeNumber(pub.editionNumber) ? pub.editionNumber : null,
  };
  return [...cleanHistory(earlierHistory), entry].slice(-MAX_HISTORY);
};

/**
 * An entry's edition number next to the listing's: 'same', 'changed', or null when the entry
 * had none. A listing that no longer gives an edition number counts as changed.
 *
 * @param {Object} entry a history entry
 * @param {Object} publicData the listing's public data now
 * @returns {'same'|'changed'|null}
 */
const editionComparisonOf = (entry, publicData) => {
  if (!entry || !isWholeNumber(entry.editionNumber)) {
    return null;
  }
  return publicData?.editionNumber === entry.editionNumber ? 'same' : 'changed';
};

/**
 * True when the latest sale's edition number differs from the listing's (the Edition
 * duplicates queue then gets a look).
 *
 * @param {*} history metadata.history
 * @param {Object} publicData
 * @returns {boolean}
 */
const historyEditionChanged = (history, publicData) => {
  const list = cleanHistory(history);
  return editionComparisonOf(list[list.length - 1], publicData) === 'changed';
};

module.exports = {
  MAX_HISTORY,
  COMPLETED_TRANSITIONS,
  isOrderCompleted,
  completedAtOf,
  monthYearOf,
  cleanHistory,
  nextHistoryOf,
  editionComparisonOf,
  historyEditionChanged,
};
