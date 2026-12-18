/**
 * User friction 46 (Q3): the red dot next to "Messages" counted only orders that need the
 * seller to act, never a reply, and a buyer never got one. Now it also counts each order or sale
 * whose newest message came from the other person after the member last opened that order.
 *
 * When the member last opened each order is kept in their own account (private data, which
 * only they can read), so the dot is the same on their phone and computer. Opening the order
 * clears it. Nothing here changes who can chat or when: chat still opens after payment.
 */

/** The private-data key: { [orderId]: the newest message seen, as an ISO time } */
export const SEEN_KEY = 'capeswapChatSeen';

/** Messages from before this moment count as seen, so old chats don't light up the dot. */
export const UNREAD_SINCE = '2026-12-15T00:00:00.000Z';

/** A message older than this never lights up the dot. */
export const UNREAD_WINDOW_DAYS = 30;

/** The most chats looked at for each side (purchases, sales), newest message first. */
export const MAX_CHECKED_PER_SIDE = 6;

/** The most orders whose "last seen" time is kept in the account (the newest ones). */
export const MAX_SEEN = 50;

/** How often the dot is checked again while the site is on screen. */
export const UNREAD_REFRESH_MS = 3 * 60 * 1000;

/** A check younger than this is reused: moving between pages doesn't check again. */
export const UNREAD_REUSE_MS = 2 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * @param {Date|string|null|undefined} value
 * @returns {number|null} milliseconds, or null when it isn't a time
 */
export const timeOf = value => {
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : null;
};

/**
 * The member's "last seen" times, from their account.
 *
 * @param {Object?} currentUser
 * @returns {Object} { [orderId]: ISO time }, empty when there are none
 */
export const seenOf = currentUser => {
  const raw = currentUser?.attributes?.profile?.privateData?.[SEEN_KEY];
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
};

/**
 * A message only counts as new after this moment.
 *
 * @param {string?} seenAt when the member last saw this order's newest message
 * @param {number} now
 * @returns {number} milliseconds
 */
export const unreadAfter = (seenAt, now) =>
  Math.max(timeOf(UNREAD_SINCE), now - UNREAD_WINDOW_DAYS * DAY_MS, timeOf(seenAt) ?? -Infinity);

/** Who sent a message: a loaded message, or one straight from the API. */
const senderIdOf = message =>
  message?.sender?.id?.uuid || message?.relationships?.sender?.data?.id?.uuid || null;

/**
 * Is this message new for the member: from the other person, and newer than what they've seen?
 *
 * @param {Object} params
 * @param {Object} params.message
 * @param {string} params.currentUserId
 * @param {string?} params.seenAt
 * @param {number} params.now
 * @returns {boolean}
 */
export const isUnreadMessage = ({ message, currentUserId, seenAt, now }) => {
  const at = timeOf(message?.attributes?.createdAt);
  const senderId = senderIdOf(message);
  return at !== null && !!senderId && senderId !== currentUserId && at > unreadAfter(seenAt, now);
};

/**
 * On an open order: the time to save as "seen", when the other person's newest message is
 * still counted as new. Null when there's nothing to save, so most visits write nothing.
 *
 * @param {Object} params
 * @param {Array} params.messages the order's loaded messages
 * @param {string} params.currentUserId
 * @param {string?} params.seenAt
 * @param {number} params.now
 * @returns {string|null} an ISO time
 */
export const seenTimeToSave = ({ messages, currentUserId, seenAt, now }) => {
  const newest = (messages || [])
    .filter(m => isUnreadMessage({ message: m, currentUserId, seenAt, now }))
    .reduce(
      (best, m) =>
        !best || timeOf(m.attributes.createdAt) > timeOf(best.attributes.createdAt) ? m : best,
      null
    );
  return newest ? new Date(timeOf(newest.attributes.createdAt)).toISOString() : null;
};

/**
 * The "last seen" times with one order updated, keeping only the newest MAX_SEEN.
 *
 * @param {Object} seen
 * @param {string} orderId
 * @param {string} at an ISO time
 * @returns {Object}
 */
export const withSeen = (seen, orderId, at) => {
  const entries = Object.entries({ ...seen, [orderId]: at })
    .filter(([, value]) => timeOf(value) !== null)
    .sort((a, b) => timeOf(b[1]) - timeOf(a[1]))
    .slice(0, MAX_SEEN);
  return Object.fromEntries(entries);
};

/**
 * One side's chats with a new message (sdk.transactions.query sorted by the newest message,
 * then the newest message of each). It stops at the first chat whose newest message is too old
 * or that has no messages: every chat after it is older still.
 *
 * @param {Object} params
 * @param {Object} params.sdk
 * @param {'order'|'sale'} params.only
 * @param {string} params.currentUserId
 * @param {Object} params.seen
 * @param {number} params.now
 * @param {Array<string>?} params.lastTransitions only orders whose last step is one of these
 *   (fix round 2, fix 1: Sales leaves out checkouts that were never paid)
 * @returns {Promise<Array<{id: string, at: string}>>} the orders, with their newest message's
 *   time (ISO)
 */
export const unreadChatsFor = async ({ sdk, only, currentUserId, seen, now, lastTransitions }) => {
  const response = await sdk.transactions.query({
    only,
    ...(Array.isArray(lastTransitions) ? { lastTransitions } : {}),
    sort: 'lastMessageAt,createdAt',
    page: 1,
    perPage: MAX_CHECKED_PER_SIDE,
    'fields.transaction': ['lastTransitionedAt'],
  });
  const orderIds = (response?.data?.data || []).map(tx => tx.id);
  const unread = [];
  for (const orderId of orderIds) {
    // eslint-disable-next-line no-await-in-loop
    const messages = await sdk.messages.query({
      transaction_id: orderId,
      include: ['sender'],
      'fields.message': ['createdAt'],
      'fields.user': ['profile.displayName'],
      page: 1,
      perPage: 1,
    });
    const newest = messages?.data?.data?.[0];
    const at = timeOf(newest?.attributes?.createdAt);
    if (at === null || at <= unreadAfter(null, now)) {
      break;
    }
    const id = orderId.uuid;
    if (isUnreadMessage({ message: newest, currentUserId, seenAt: seen[id], now })) {
      unread.push({ id, at: new Date(at).toISOString() });
    }
  }
  return unread;
};

/**
 * The orders from a finished check that are still new: one opened while the check ran is
 * already seen, and stays off the dot.
 *
 * @param {Array<{id: string, at: string}>} found from unreadChatsFor
 * @param {Object} seen the member's "last seen" times now
 * @returns {Array<string>} order IDs
 */
export const stillUnread = (found, seen) =>
  (found || []).filter(chat => !(timeOf(seen?.[chat.id]) >= timeOf(chat.at))).map(chat => chat.id);

/**
 * How many orders get the dot on one side: the ones that need the member to act, and the ones
 * with a new message, each order once.
 *
 * @param {Array<string>} needsActionIds
 * @param {Array<string>} unreadIds
 * @returns {number}
 */
export const countWithUnread = (needsActionIds, unreadIds) =>
  new Set([...(needsActionIds || []), ...(unreadIds || [])]).size;
