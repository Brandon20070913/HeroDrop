/**
 * CapeSwap trust rebuild (6-4): this month's leaderboards, worked out on the server from
 * CapeSwap's orders. Nothing here is saved.
 *
 * - The month: from midnight on the 1st in the marketplace's time zone (leaderboards.timeZone)
 *   to midnight on the next 1st. Everything resets when it changes.
 * - A deal: an order that completed this month and was never cancelled or refunded
 *   (isSuccessfulSale). Repeat deals between the same seller and buyer count once a month.
 * - Top sellers: the most deals this month, then the higher "Matched the listing" % (the
 *   seller's saved % positive). Top collectors: the most deals this month as the buyer.
 * - A clean record. A seller: no claim opened against them in the last 90 days, by their saved
 *   numbers and by the orders read here. A buyer: no failed deal and no denied claim in the last
 *   365 days (checked on the server with buyerNumbersOf, the Good Citizen rule).
 * - No amounts are read or sent. A buyer is named only with "Show my name" (publicData
 *   showNameOnBoards); otherwise only "Collector (hidden)" and the count are sent, never who.
 *
 * A plain CommonJS file, so the server can read it without a build step.
 */
const settings = require('../config/configCapeSwapTrust');
const { isSuccessfulSale } = require('./capeswapSellerStatsCore');
const { completedAtOf } = require('./capeswapValueCore');
const { FAILED_DEAL_TRANSITIONS, CLAIM_DENIED_TRANSITIONS } = require('./capeswapBuyerBadgesCore');

const DAY_MS = 24 * 60 * 60 * 1000;
const SHOW_NAME_KEY = 'showNameOnBoards';
const SELLER_TRUST_KEY = 'sellerTrust';
const RANK_KEY = 'rank';
// A buyer's claim (Launch basics Build 5 adds the one after the carrier's tracking showed it
// delivered)
const CLAIM_TRANSITIONS = ['transition/dispute', 'transition/dispute-after-carrier-delivered'];
const IMAGE_VARIANTS = ['square-small', 'square-small2x'];

const rules = () => settings.leaderboards || {};
const topCount = () => rules().topCount || 5;

/**
 * True while the "leaderboards" switch is on.
 */
const isLeaderboardsOn = () => settings.switches?.leaderboards === true;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

// ================ The month ================ //

const partsIn = (ms, timeZone) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const get = type => Number(parts.find(p => p.type === type)?.value);
  return {
    y: get('year'),
    m: get('month'),
    d: get('day'),
    h: get('hour') % 24,
    mi: get('minute'),
    s: get('second'),
  };
};

// How far the time zone's clock is ahead of UTC at this moment, in milliseconds
const offsetAt = (ms, timeZone) => {
  const p = partsIn(ms, timeZone);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000;
};

// Midnight on the 1st of a month in the time zone, as a moment
const monthStartIn = (y, m, timeZone) => {
  const wall = Date.UTC(y, m - 1, 1);
  const guess = wall - offsetAt(wall, timeZone);
  return wall - offsetAt(guess, timeZone);
};

/**
 * The month a moment falls in, in the marketplace's time zone.
 *
 * @param {Date|number} now
 * @param {string?} timeZone e.g. 'America/New_York'
 * @returns {{ key: string, start: number, end: number }} key 'YYYY-MM'; start and end in
 *   milliseconds (end is the next month's start)
 */
const monthOf = (now, timeZone = rules().timeZone || 'America/New_York') => {
  const p = partsIn(new Date(now).getTime(), timeZone);
  const next = p.m === 12 ? { y: p.y + 1, m: 1 } : { y: p.y, m: p.m + 1 };
  return {
    key: `${p.y}-${`${p.m}`.padStart(2, '0')}`,
    start: monthStartIn(p.y, p.m, timeZone),
    end: monthStartIn(next.y, next.m, timeZone),
  };
};

// ================ Deals ================ //

const stepsOf = tx => (Array.isArray(tx?.attributes?.transitions) ? tx.attributes.transitions : []);
const stepTimes = (tx, names) =>
  stepsOf(tx)
    .filter(s => names.includes(s?.transition))
    .map(s => Date.parse(s.createdAt))
    .filter(Number.isFinite);
const sellerIdOf = tx => idOf(tx?.relationships?.provider?.data?.id);
const buyerIdOf = tx => idOf(tx?.relationships?.customer?.data?.id);

/**
 * This month's deals: one per seller and buyer pair, the first one that completed.
 *
 * @param {Array<Object>} txs orders with transitions and provider and customer relationships
 * @param {{ start: number, end: number }} month from monthOf
 * @returns {Array<{ sellerId: string, buyerId: string, at: number }>}
 */
const monthlyDealsOf = (txs, month) => {
  const pairs = new Map();
  (Array.isArray(txs) ? txs : []).forEach(tx => {
    if (!isSuccessfulSale(tx)) {
      return;
    }
    const at = Date.parse(completedAtOf(tx));
    const sellerId = sellerIdOf(tx);
    const buyerId = buyerIdOf(tx);
    if (!(at >= month.start && at < month.end) || !sellerId || !buyerId || sellerId === buyerId) {
      return;
    }
    const key = `${sellerId}|${buyerId}`;
    const before = pairs.get(key);
    if (!before || at < before.at) {
      pairs.set(key, { sellerId, buyerId, at });
    }
  });
  return [...pairs.values()];
};

/**
 * Who has trouble on their record in the orders read: sellers with a claim opened against them
 * in the last 90 days, and buyers with a failed deal or a denied claim in the last 365 days.
 *
 * @param {Array<Object>} txs
 * @param {number} now milliseconds
 * @returns {{ sellers: Set<string>, buyers: Set<string> }}
 */
const troubleSeenIn = (txs, now) => {
  const claimDays = settings.sellerNumbers?.claimsDays || 90;
  const buyerDays = settings.buyerBadges?.cleanRecordDays || 365;
  const within = (times, days) => times.some(t => t >= now - days * DAY_MS && t <= now);
  const sellers = new Set();
  const buyers = new Set();
  (Array.isArray(txs) ? txs : []).forEach(tx => {
    if (within(stepTimes(tx, CLAIM_TRANSITIONS), claimDays) && sellerIdOf(tx)) {
      sellers.add(sellerIdOf(tx));
    }
    const failed = within(stepTimes(tx, FAILED_DEAL_TRANSITIONS), buyerDays);
    const denied =
      stepTimes(tx, CLAIM_TRANSITIONS).length > 0 &&
      within(stepTimes(tx, CLAIM_DENIED_TRANSITIONS), buyerDays);
    if ((failed || denied) && buyerIdOf(tx)) {
      buyers.add(buyerIdOf(tx));
    }
  });
  return { sellers, buyers };
};

// ================ Members ================ //

const profileOf = user => user?.attributes?.profile || {};
const isActiveMember = user => !!user && !user.attributes?.banned && !user.attributes?.deleted;
const sellerTrustOf = user => {
  const saved = profileOf(user).metadata?.[SELLER_TRUST_KEY];
  return saved && typeof saved === 'object' ? saved : null;
};
const matchedPercentOf = user => {
  const p = sellerTrustOf(user)?.positivePercent;
  return typeof p === 'number' && Number.isFinite(p) ? Math.round(p) : null;
};

/**
 * A seller with a clean record by their saved numbers: the daily job counted them, and no claim
 * was opened against them in the last 90 days. Unknown counts as not clean.
 */
const isCleanSeller = user => {
  const claims = sellerTrustOf(user)?.claims90;
  return isActiveMember(user) && Number.isInteger(claims) && claims === 0;
};

// Count deals per member, then sort: most deals first, then the tie-breaks
const countBy = (deals, key) =>
  deals.reduce((acc, deal) => {
    const id = deal[key];
    const before = acc.get(id) || { id, count: 0, first: deal.at };
    acc.set(id, { id, count: before.count + 1, first: Math.min(before.first, deal.at) });
    return acc;
  }, new Map());

/**
 * The sellers' board: the top sellers with a clean record.
 *
 * @param {Array<Object>} deals from monthlyDealsOf
 * @param {Map<string, Object>} users by ID
 * @param {Set<string>} troubledSellers from troubleSeenIn
 * @returns {Array<{ id, count }>}
 */
const topSellers = (deals, users, troubledSellers) =>
  [...countBy(deals, 'sellerId').values()]
    .filter(s => isCleanSeller(users.get(s.id)) && !troubledSellers.has(s.id))
    .map(s => ({ ...s, matched: matchedPercentOf(users.get(s.id)) }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        (b.matched ?? -1) - (a.matched ?? -1) ||
        a.first - b.first ||
        (a.id < b.id ? -1 : 1)
    )
    .slice(0, topCount())
    .map(({ id, count }) => ({ id, count }));

// A claim against the member as a seller, by their saved numbers
const hasSellerClaims = user => {
  const claims = sellerTrustOf(user)?.claims90;
  return Number.isInteger(claims) && claims > 0;
};

/**
 * The collectors who could be on the board, best first: no trouble seen as a buyer, and no
 * claim against them as a seller either. Their 12-month record as a buyer is checked on the
 * server before they are listed.
 *
 * @param {Array<Object>} deals
 * @param {Map<string, Object>} users
 * @param {{ sellers: Set<string>, buyers: Set<string> }} trouble from troubleSeenIn
 * @returns {Array<{ id, count }>}
 */
const collectorCandidates = (deals, users, trouble) =>
  [...countBy(deals, 'buyerId').values()]
    .filter(
      b =>
        isActiveMember(users.get(b.id)) &&
        !hasSellerClaims(users.get(b.id)) &&
        !trouble.buyers.has(b.id) &&
        !trouble.sellers.has(b.id)
    )
    .sort((a, b) => b.count - a.count || a.first - b.first || (a.id < b.id ? -1 : 1))
    .map(({ id, count }) => ({ id, count }));

// The public name and photo, the way the Hall of Fame sends them
const publicFaceOf = (user, imagesById) => {
  const profile = profileOf(user);
  const imageId = idOf(user?.relationships?.profileImage?.data?.id);
  const variants = imageId ? imagesById.get(imageId)?.attributes?.variants : null;
  const image = variants
    ? IMAGE_VARIANTS.reduce((acc, name) => {
        const v = variants[name];
        return v?.url ? { ...acc, [name]: { url: v.url, width: v.width, height: v.height } } : acc;
      }, {})
    : null;
  const rank = profile.metadata?.[RANK_KEY]?.level;
  return {
    id: idOf(user.id),
    name: typeof profile.displayName === 'string' ? profile.displayName : '',
    initials: typeof profile.abbreviatedName === 'string' ? profile.abbreviatedName : '',
    image: image && Object.keys(image).length > 0 ? image : null,
    rank: typeof rank === 'string' ? rank : null,
  };
};

/**
 * A seller on the board: public name and photo, sales this month, "Matched the listing" %.
 */
const sellerEntryOf = (user, imagesById, count) => ({
  ...publicFaceOf(user, imagesById),
  sales: count,
  matchedPercent: matchedPercentOf(user),
});

/**
 * A collector on the board: named only with "Show my name"; otherwise nothing about who.
 */
const collectorEntryOf = (user, imagesById, count) =>
  profileOf(user).publicData?.[SHOW_NAME_KEY] === true
    ? { ...publicFaceOf(user, imagesById), orders: count }
    : { hidden: true, orders: count };

module.exports = {
  SHOW_NAME_KEY,
  IMAGE_VARIANTS,
  isLeaderboardsOn,
  monthOf,
  monthlyDealsOf,
  troubleSeenIn,
  isCleanSeller,
  topSellers,
  collectorCandidates,
  sellerEntryOf,
  collectorEntryOf,
  idOf,
};
