/**
 * CapeSwap emails: the unsubscribe link, and who has switched which emails off.
 *
 * Every marketing email carries a link that works without signing in. The link holds the
 * member's ID, the kind of email and a check code that only this server can make, so nobody
 * can switch off someone else's emails by guessing. No email address is ever in a link.
 *
 * What is switched off is saved in the member's private data: capeswapEmailOff = { cart: true }.
 * Everyone can read metadata, where it was until December 2026. While a copy is still there, an
 * email is off when either of the two says so (capeswapPrivate/memberNotes.js).
 */
const crypto = require('crypto');
const { noteChanges, readNote } = require('../capeswapPrivate/memberNotes');

const OFF_KEY = 'capeswapEmailOff';
// The kinds of email a member can switch off
const LISTS = ['cart', 'alerts'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const fallbackSecret = crypto.randomBytes(32).toString('hex');
const secret = (env = process.env) => env.SHARETRIBE_INTEGRATION_CLIENT_SECRET || fallbackSecret;

const isList = list => LISTS.includes(list);

/**
 * The check code for one member and one kind of email.
 */
const tokenFor = (userId, list, env = process.env) =>
  crypto
    .createHmac('sha256', secret(env))
    .update(`email-off:${`${userId}`.toLowerCase()}:${list}`)
    .digest('hex')
    .slice(0, 32);

const isValidToken = (userId, list, token, env = process.env) => {
  if (typeof userId !== 'string' || !UUID.test(userId) || !isList(list)) {
    return false;
  }
  const expected = tokenFor(userId, list, env);
  return (
    typeof token === 'string' &&
    token.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected))
  );
};

const query = (userId, list, env) =>
  `u=${encodeURIComponent(userId)}&l=${encodeURIComponent(list)}&t=${tokenFor(userId, list, env)}`;

/**
 * The page a reader lands on from the email's link: it asks once, then switches the emails off.
 */
const settingsUrl = (rootUrl, userId, list, env = process.env) =>
  `${rootUrl}/email-settings?${query(userId, list, env)}`;

/**
 * The address an email program calls for its own "Unsubscribe" button (one click, no page).
 */
const oneClickUrl = (rootUrl, userId, list, env = process.env) =>
  `${rootUrl}/api/capeswap/email/unsubscribe?${query(userId, list, env)}`;

/**
 * The two headers that give email programs their own "Unsubscribe" button.
 */
const unsubscribeHeaders = (rootUrl, userId, list, env = process.env) => ({
  'List-Unsubscribe': `<${oneClickUrl(rootUrl, userId, list, env)}>`,
  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
});

/**
 * Has this member switched this kind of email off?
 *
 * @param {Object?} user the member, with metadata and private data
 */
const isOff = (user, list) => readNote(user, OFF_KEY).value?.[list] === true;

/**
 * What to save on the member's account when they switch a kind of email off or back on.
 */
const offUpdate = (user, list, off) => {
  const saved = readNote(user, OFF_KEY).value;
  const kept = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  return noteChanges(user, { [OFF_KEY]: { ...kept, [list]: off === true } });
};

module.exports = {
  OFF_KEY,
  LISTS,
  isList,
  tokenFor,
  isValidToken,
  settingsUrl,
  oneClickUrl,
  unsubscribeHeaders,
  isOff,
  offUpdate,
};
