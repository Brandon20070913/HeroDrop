/**
 * CapeSwap private notes: what this server writes down about a member that is nobody else's
 * business (what is in their cart, who invited them, what a creator earned, which emails they
 * switched off).
 *
 * Sharetribe shows a user's metadata to everyone, signed in or not. So each note is in the
 * member's privateData, which only the member and this server can read. The member can also write
 * it, and metadata can't be written by them. So a note the server must be able to trust (it
 * decides about money, or about how many emails go out) has a check code in metadata:
 *
 *   privateData.capeswapInvite           { by, at, rewardedAt }
 *   metadata.capeswapCheck<16 letters>   the code of that note
 *
 * The 16 letters are different for every member and every note, so the name of a code doesn't say
 * what kind of note the member has.
 *
 * Until December 2026 the notes were in metadata under the same names. A note still there counts
 * (only this server could write it) and is taken away at the next save; move.js moves the others.
 *
 * If SHARETRIBE_INTEGRATION_CLIENT_SECRET is changed, no code matches any more. A cart's 24 hours
 * then start again, a creator's numbers are read from the admin notebook, and an invite that was
 * not rewarded yet doesn't count any more.
 */
const { codeOf, isObject, isSameCode, stableText } = require('./codes');

// Every note, and whether it has a check code
const NOTES = {
  capeswapCart: { checked: true },
  capeswapInvite: { checked: true },
  capeswapInvited: { checked: true },
  capeswapCreator: { checked: true },
  // The member's own business: changing these only changes something for themself
  capeswapShopCodeUses: { checked: false },
  capeswapShopCodeSeen: { checked: false },
  capeswapEmailOff: { checked: false },
};
const CHECK_PREFIX = 'capeswapCheck';

const idTextOf = user => {
  const id = user?.id;
  return `${(id && typeof id === 'object' ? id.uuid || id.id : id) || ''}`.toLowerCase();
};

const profileOf = user => user?.attributes?.profile || {};

const isSaved = value => value !== null && value !== undefined;

const checkKeyOf = (env, user, key) =>
  `${CHECK_PREFIX}${codeOf(env, `capeswap-note-name:${idTextOf(user)}:${key}`).slice(0, 16)}`;

const noteCode = (env, user, key, value) =>
  codeOf(env, `capeswap-note:${idTextOf(user)}:${key}:${stableText(value)}`);

const ruleOf = key => {
  const rule = NOTES[key];
  if (!rule) {
    throw new Error(`Unknown private note: ${key}`);
  }
  return rule;
};

/**
 * Both places have a note only when an older version of the site ran again after the move. It
 * then started from nothing, so the two belong together: counts are added up, lists are joined,
 * a yes stays a yes (an email that is switched off stays off), and of two times the later counts.
 */
const joined = (a, b) => {
  if (!isSaved(a) || !isSaved(b)) {
    return isSaved(a) ? a : b;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return [...new Set([...a, ...b])];
  }
  if (isObject(a) && isObject(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].reduce(
      (all, key) => ({ ...all, [key]: joined(a[key], b[key]) }),
      {}
    );
  }
  if (typeof a === 'number' && typeof b === 'number') {
    return a + b;
  }
  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return a || b;
  }
  return `${a}` > `${b}` ? a : b;
};

/**
 * One note of a member.
 *
 * @param {Object} user with metadata and privateData: as the Integration API's users/show
 *   answers, or the SDK's currentUser.show
 * @param {string} key one of NOTES
 * @param {Object?} env
 * @returns {{ value: *, isBroken: boolean }} value is undefined when there is none. isBroken:
 *   this server saved a note, and it is gone or was changed. value is then undefined too.
 */
const readNote = (user, key, env = process.env) => {
  const { checked } = ruleOf(key);
  const { metadata, privateData } = profileOf(user);
  const old = isSaved(metadata?.[key]) ? metadata[key] : undefined;
  const saved = isSaved(privateData?.[key]) ? privateData[key] : undefined;
  if (!checked) {
    return { value: joined(old, saved), isBroken: false };
  }
  const code = metadata?.[checkKeyOf(env, user, key)];
  const isGood = isSaved(saved) && isSameCode(code, noteCode(env, user, key, saved));
  if (isSaved(old)) {
    return { value: isGood ? joined(old, saved) : old, isBroken: false };
  }
  return { value: isGood ? saved : undefined, isBroken: isSaved(code) && !isGood };
};

/**
 * Did this server ever save this note? Also true when the member changed it or took it away.
 */
const wasSaved = (user, key, env = process.env) => {
  ruleOf(key);
  const { metadata } = profileOf(user);
  return isSaved(metadata?.[key]) || isSaved(metadata?.[checkKeyOf(env, user, key)]);
};

/**
 * What to save on the member's account for these notes. Never put a note in metadata yourself.
 *
 * @param {Object} user the member
 * @param {Object} notes { [key]: its new value }
 * @param {Object?} env
 * @returns {{ privateData: Object, metadata: Object }} for users/update_profile
 */
const noteChanges = (user, notes, env = process.env) =>
  Object.keys(notes).reduce(
    ({ privateData, metadata }, key) => ({
      privateData: { ...privateData, [key]: notes[key] },
      metadata: {
        ...metadata,
        // The old public copy
        [key]: null,
        ...(ruleOf(key).checked
          ? { [checkKeyOf(env, user, key)]: noteCode(env, user, key, notes[key]) }
          : {}),
      },
    }),
    { privateData: {}, metadata: {} }
  );

/**
 * What to save to take the notes that are still in metadata out of it, or null when none is.
 */
const publicNotesMove = (user, env = process.env) => {
  const { metadata } = profileOf(user);
  const left = Object.keys(NOTES).filter(key => isSaved(metadata?.[key]));
  return left.length === 0
    ? null
    : noteChanges(
        user,
        left.reduce((all, key) => ({ ...all, [key]: readNote(user, key, env).value }), {}),
        env
      );
};

module.exports = {
  CHECK_PREFIX,
  NOTES,
  checkKeyOf,
  noteChanges,
  publicNotesMove,
  readNote,
  wasSaved,
};
