/**
 * CapeSwap admin inbox: the things waiting for the owner on /admin that can't be kept on the
 * person or the order they are about (those people could read them there):
 *
 *   - 'report':  a member reported a person or a chat (Block and report, 5)
 *   - 'message': a chat message with signs of an off-site deal (Off-site deal blocker, 1), or
 *                a message sent to someone who blocked the sender
 *   - 'link':    a seller asked for a verified link (Verified collector links, 2)
 *   - 'shot':    a buyer added photos to their review (Shelf shot reviews, 22). The line
 *                holds IDs and public names; the photos themselves stay with Sharetribe.
 *
 * It lives in the server's private notebook (keeper.js), as one short list. Sharetribe gives
 * an account about 50 KB of private data, so there is room for the newest 50 reports, 20
 * messages, 20 link requests and 15 sets of review photos; when a kind is full, its oldest
 * entry makes room and "dropped" counts it. An entry leaves the list when the owner decides.
 *
 * What an entry holds: IDs, the reason picked, the public display name of the person it is
 * about (what everyone sees on their profile), and for a message a short piece of its text.
 * Never an email, a full name or an address, and never who made a report.
 */
const crypto = require('crypto');

const INBOX_KEY = 'capeswapAdminInbox';
const KINDS = ['report', 'message', 'link', 'shot'];
const CAPS = { report: 50, message: 20, link: 20, shot: 15 };

const MAX_NAME = 40;

const nameOf = user =>
  `${user?.attributes?.profile?.displayName || ''}`
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME);

const entryId = (...parts) =>
  crypto
    .createHash('sha256')
    .update(parts.join('|'))
    .digest('hex')
    .slice(0, 16);

const inboxOf = value => ({
  items: Array.isArray(value?.items)
    ? value.items.filter(i => i && typeof i.id === 'string' && KINDS.includes(i.k))
    : [],
  dropped: Number.isFinite(value?.dropped) ? value.dropped : 0,
});

/**
 * Adds an entry. An entry with the same id is already there: nothing changes.
 *
 * @param {Object} keeper from keeper.js
 * @param {Object} entry { id, k: 'report'|'message'|'link'|'shot', at, ... }
 * @returns {Promise<{ ok: true, already?: true }>}
 */
const addEntry = async (keeper, entry) => {
  if (!KINDS.includes(entry?.k) || typeof entry.id !== 'string') {
    throw new Error('Unknown inbox entry');
  }
  let already = false;
  await keeper.update(INBOX_KEY, current => {
    const inbox = inboxOf(current);
    if (inbox.items.some(i => i.id === entry.id)) {
      already = true;
      return undefined;
    }
    const sameKind = inbox.items.filter(i => i.k === entry.k);
    const overflow = sameKind.length >= CAPS[entry.k] ? sameKind[0] : null;
    return {
      items: [...inbox.items.filter(i => i !== overflow), entry],
      dropped: inbox.dropped + (overflow ? 1 : 0),
    };
  });
  return already ? { ok: true, already: true } : { ok: true };
};

/**
 * Takes entries out (the owner decided).
 *
 * @param {Object} keeper
 * @param {Function} matches entry => boolean
 * @returns {Promise<Array>} the entries taken out
 */
const removeEntries = async (keeper, matches) => {
  let removed = [];
  await keeper.update(INBOX_KEY, current => {
    const inbox = inboxOf(current);
    removed = inbox.items.filter(matches);
    if (removed.length === 0) {
      return undefined;
    }
    return { items: inbox.items.filter(i => !removed.includes(i)), dropped: inbox.dropped };
  });
  return removed;
};

/**
 * Everything waiting, oldest first.
 *
 * @returns {Promise<{ items: Array, dropped: number }>}
 */
const readInbox = async (keeper, { fresh = false } = {}) =>
  inboxOf(await keeper.read(INBOX_KEY, { fresh }));

module.exports = {
  INBOX_KEY,
  CAPS,
  addEntry,
  removeEntries,
  readInbox,
  entryId,
  inboxOf,
  nameOf,
};
