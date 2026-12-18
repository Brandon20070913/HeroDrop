/**
 * CapeSwap alerts (Build 7, switch ALERTS): what every member is waiting for, kept in this
 * server's memory so a new listing can be compared with all of it at once.
 *
 * It is read from the members' accounts (the Integration API, 100 members a page): the saved
 * alerts (privateData.capeswapAlerts), the hearts (privateData.favorites), the wishes
 * (privateData.wishlist) and Family Mode (privateData.familyMode). An alert made or changed on
 * this server is put in at once. A heart or a wish is saved by the member's browser straight to
 * Sharetribe, so it counts after the next read (alerts.rereadMinutes).
 *
 * Follow a seller (switch FOLLOW_SELLERS): the sellers a member follows
 * (privateData.capeswapFollowing), without anyone they have a block with. A follow counts after
 * the next read too.
 *
 * Nothing of this is ever logged: the log lines hold counts only.
 */
const core = require('../../../src/util/capeswapAlertsCore');
const followsCore = require('../../../src/util/capeswapFollowsCore');

const PER_PAGE = 100;
const MAX_PAGES = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;
const isText = value => typeof value === 'string' && value.trim().length > 0;

const heartsOf = privateData =>
  new Set(
    (Array.isArray(privateData?.favorites) ? privateData.favorites : [])
      .filter(id => typeof id === 'string' && UUID.test(id))
      .map(id => id.toLowerCase())
  );

const wishesOf = privateData =>
  (Array.isArray(privateData?.wishlist) ? privateData.wishlist : [])
    .filter(w => isText(w?.id) && w.id.length <= 64 && isText(w?.title))
    .slice(-50)
    .map(w => ({
      id: w.id,
      title: w.title.trim().slice(0, 120),
      category: isText(w.category) ? w.category : null,
      maxPrice:
        Number.isInteger(w.maxPrice?.amount) && typeof w.maxPrice?.currency === 'string'
          ? { amount: w.maxPrice.amount, currency: w.maxPrice.currency }
          : null,
    }));

/**
 * One member as the memory keeps them, or null for an account that gets no alerts (banned or
 * deleted) or waits for nothing.
 *
 * @param {Object} user as the Integration API returns it
 * @param {Object?} state the member's alerts when they were just changed here (core.alertsOf)
 */
const memberOf = (user, state = null) => {
  const { banned, deleted, profile } = user?.attributes || {};
  const id = idOf(user?.id);
  if (!id || banned || deleted) {
    return null;
  }
  const privateData = profile?.privateData || {};
  const alerts = state || core.alertsOf(privateData);
  const member = {
    id,
    saved: alerts.saved.filter(a => !a.paused),
    hearts: heartsOf(privateData),
    wishes: wishesOf(privateData),
    // Follow a seller: used only while FOLLOW_SELLERS is on (see findsForNew)
    following: new Set(followsCore.shownFollowingOf(privateData)),
    familyMode: privateData.familyMode === true,
    // true while a find waits for its email
    waiting: core.hasUnmailed(alerts),
  };
  const idle =
    member.saved.length === 0 &&
    member.hearts.size === 0 &&
    member.wishes.length === 0 &&
    member.following.size === 0 &&
    !member.waiting;
  return idle ? null : member;
};

/**
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {number} options.maxAgeMs how old the memory may be before it is read again
 * @param {Function?} options.now () => milliseconds
 * @param {Function?} options.log entry => void
 */
const createMembers = ({ client, maxAgeMs, now = () => Date.now(), log = () => {} }) => {
  let members = new Map();
  let readAt = null;
  let reading = null;

  const read = () => {
    if (reading) {
      return reading;
    }
    reading = (async () => {
      const next = new Map();
      let seen = 0;
      let page = 1;
      let totalPages = 1;
      while (page <= totalPages && page <= MAX_PAGES) {
        const response = await client.get('users/query', { page, perPage: PER_PAGE });
        totalPages = response?.meta?.totalPages || 1;
        (response?.data || []).forEach(user => {
          seen += 1;
          const member = memberOf(user);
          if (member) {
            next.set(member.id, member);
          }
        });
        page += 1;
      }
      members = next;
      readAt = now();
      log({
        event: 'members-read',
        members: seen,
        waiting: next.size,
        capped: totalPages > MAX_PAGES,
      });
      return members;
    })();
    const done = () => {
      reading = null;
    };
    reading.then(done, done);
    return reading;
  };

  return {
    read,
    /** The memory, read again first when it is older than it may be. */
    fresh: async () => (readAt == null || now() - readAt >= maxAgeMs ? read() : members),
    /** After a change made here: this member as they are now. */
    put: (user, state) => {
      const id = idOf(user?.id);
      if (!id || readAt == null) {
        return;
      }
      const member = memberOf(user, state);
      if (member) {
        members.set(id, member);
      } else {
        members.delete(id);
      }
    },
    readAt: () => readAt,
    size: () => members.size,
  };
};

module.exports = { createMembers, memberOf, heartsOf, wishesOf };
