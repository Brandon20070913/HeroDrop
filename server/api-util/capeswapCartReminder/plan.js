/**
 * CapeSwap Cart reminder email (22 features, 11): the rules, with no call to anything.
 *
 * The server looks at every member's cart about once an hour. It keeps three notes on the
 * member's account, in private data with a check code (capeswapPrivate/memberNotes.js), because
 * everyone can read metadata:
 *
 *   capeswapCart = {
 *     seen:   { listingId: when the server first saw the item in the cart },
 *     sent:   { listingId: when the item was handled },   // never again for this item
 *     lastAt: when the last reminder email went out
 *   }
 *
 *   - An item is due once it has been seen in the cart for 24 hours.
 *   - An item gets one email at most, ever: once handled it stays in "sent", whether an email
 *     went out or the item was skipped (sold, or already bought).
 *   - A buyer gets one cart email in 24 hours at most.
 *   - A buyer who switched cart emails off gets none.
 *   - An item taken out of the cart and put back starts its 24 hours again.
 */
const configFeatures22 = require('../../../src/config/configFeatures22');
const { isOff } = require('../capeswapEmail/unsubscribe');
const { readNote } = require('../capeswapPrivate/memberNotes');

const CART_KEY = 'capeswapCart';
const ID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HOUR_MS = 60 * 60 * 1000;
// The most cart items looked at per buyer (the cart itself holds fewer)
const MAX_IDS = 100;

const cartIdsOf = user => {
  const list = user?.attributes?.profile?.privateData?.cart;
  const ids = [];
  (Array.isArray(list) ? list : []).forEach(item => {
    const id = typeof item === 'string' ? item.toLowerCase() : null;
    if (id && ID_SHAPE.test(id) && !ids.includes(id)) {
      ids.push(id);
    }
  });
  return ids.slice(-MAX_IDS);
};

// { id: ISO time } with only well-formed entries
const timesOf = value => {
  const times = {};
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    Object.keys(value).forEach(id => {
      if (
        ID_SHAPE.test(id) &&
        typeof value[id] === 'string' &&
        !Number.isNaN(Date.parse(value[id]))
      ) {
        times[id] = value[id];
      }
    });
  }
  return times;
};

// Notes that were changed or taken away are not used: the 24 hours start again
const savedOf = (user, env) => {
  const saved = readNote(user, CART_KEY, env).value;
  const notes = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  const lastAt =
    typeof notes.lastAt === 'string' && !Number.isNaN(Date.parse(notes.lastAt))
      ? notes.lastAt
      : null;
  return { seen: timesOf(notes.seen), sent: timesOf(notes.sent), lastAt };
};

/**
 * What to do for one member right now.
 *
 * @param {Object} user as the Integration API returns it
 * @param {Date} now
 * @param {Object?} settings defaults to src/config/configFeatures22.js
 * @param {Object?} env
 * @returns {Object} { skip: 'account'|'unsubscribed'|'empty' } or
 *   { stamp, seen, sent, lastAt, due, waiting }: "stamp" is true when new items were seen
 *   (the notes need saving), "due" are the items that have waited long enough, "waiting" is
 *   true when items are due but the buyer had a cart email less than 24 hours ago
 */
const planFor = (user, now = new Date(), settings = configFeatures22, env = process.env) => {
  const { banned, deleted, email, emailVerified } = user?.attributes || {};
  if (banned || deleted || typeof email !== 'string' || !email || emailVerified !== true) {
    return { skip: 'account' };
  }
  if (isOff(user, 'cart')) {
    return { skip: 'unsubscribed' };
  }
  const cartIds = cartIdsOf(user);
  if (cartIds.length === 0) {
    return { skip: 'empty' };
  }
  const saved = savedOf(user, env);
  const nowMs = now.getTime();
  const waitMs = settings.cartReminderHours * HOUR_MS;
  const seen = {};
  let stamp = false;
  cartIds.forEach(id => {
    if (saved.sent[id]) {
      return;
    }
    if (saved.seen[id]) {
      seen[id] = saved.seen[id];
    } else {
      seen[id] = now.toISOString();
      stamp = true;
    }
  });
  const ripe = cartIds.filter(id => seen[id] && Date.parse(seen[id]) <= nowMs - waitMs);
  const waiting = ripe.length > 0 && !!saved.lastAt && Date.parse(saved.lastAt) > nowMs - waitMs;
  return {
    stamp,
    seen,
    sent: saved.sent,
    lastAt: saved.lastAt,
    due: waiting ? [] : ripe,
    waiting,
  };
};

/**
 * The notes to save after the due items were handled.
 *
 * @param {Object} plan from planFor
 * @param {Array<string>} handledIds the due items, emailed or skipped
 * @param {boolean} emailed did an email go out?
 * @param {Date} now
 * @param {Object?} settings
 * @returns {Object} the member's new notes (CART_KEY)
 */
const notesAfter = (plan, handledIds, emailed, now = new Date(), settings = configFeatures22) => {
  const at = now.toISOString();
  const seen = { ...plan.seen };
  const sent = { ...plan.sent };
  (handledIds || []).forEach(id => {
    delete seen[id];
    sent[id] = at;
  });
  // The newest ones are kept when the list grows too long
  const keptIds = Object.keys(sent)
    .sort((a, b) => Date.parse(sent[a]) - Date.parse(sent[b]))
    .slice(-settings.cartReminderKeepSent);
  const keptSent = {};
  keptIds.forEach(id => {
    keptSent[id] = sent[id];
  });
  const lastAt = emailed ? at : plan.lastAt;
  return { seen, sent: keptSent, ...(lastAt ? { lastAt } : {}) };
};

/**
 * The notes to save when new items were seen and nothing is due.
 */
const notesWhenSeen = plan => ({
  seen: plan.seen,
  sent: plan.sent,
  ...(plan.lastAt ? { lastAt: plan.lastAt } : {}),
});

module.exports = { CART_KEY, cartIdsOf, planFor, notesAfter, notesWhenSeen };
