/**
 * User friction #28 and #48: after signing in or up, people go back to the page they were on,
 * not to the home page.
 */

// Pages that are part of signing in themselves, or the home page: no point coming back to them
const NO_RETURN = [
  /^\/$/,
  /^\/login\b/,
  /^\/signup\b/,
  /^\/confirm\b/,
  /^\/recover-password\b/,
  /^\/reset-password\b/,
  /^\/verify-email\b/,
];

// The phone menu and phone search are open through the address; coming back closes them
const MODAL_PARAMS = ['mobilemenu', 'mobilesearch'];

/**
 * The page to come back to after signing in, from a router location, or null.
 *
 * @param {Object} location { pathname, search, hash }
 * @returns {string|null}
 */
export const returnPathOf = location => {
  const pathname = location?.pathname || '';
  if (!pathname.startsWith('/') || NO_RETURN.some(re => re.test(pathname))) {
    return null;
  }
  const params = new URLSearchParams(location.search || '');
  MODAL_PARAMS.forEach(p => params.delete(p));
  const search = params.toString();
  return `${pathname}${search ? `?${search}` : ''}${location.hash || ''}`;
};

/**
 * The `to` of a Log in or Sign up link, so the sign-in page sends people back here after.
 *
 * @param {Object} location the current router location
 * @returns {Object} {} or { state: { from } }
 */
export const authLinkTo = location => {
  // On the sign-in pages themselves, keep the page the person is already going back to
  const kept = location?.state?.from;
  const from = returnPathOf(location) || (typeof kept === 'string' ? kept : null);
  return from ? { state: { from } } : {};
};

// After an email link (confirming the address, or a new password): the page the person was on
const AFTER_CONFIRM_KEY = 'capeswap.afterEmailConfirm';
const AFTER_RESET_KEY = 'capeswap.afterPasswordReset';
const KEEP_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const storage = () => {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch (e) {
    return null;
  }
};

const remember = key => (from, now = Date.now()) => {
  const s = storage();
  if (!s) {
    return;
  }
  try {
    const path = typeof from === 'string' ? from : null;
    const safe = path && path.startsWith('/') && !path.startsWith('//') ? path : null;
    if (safe && returnPathOf(new URL(safe, 'http://x'))) {
      s.setItem(key, JSON.stringify({ from: safe, at: now }));
    } else {
      s.removeItem(key);
    }
  } catch (e) {
    // ignore
  }
};

const peek = key => (now = Date.now()) => {
  const s = storage();
  if (!s) {
    return null;
  }
  try {
    const kept = JSON.parse(s.getItem(key));
    const fresh = kept && typeof kept.from === 'string' && now - kept.at < KEEP_DAYS * DAY_MS;
    return fresh ? kept.from : null;
  } catch (e) {
    return null;
  }
};

const forget = key => () => {
  const s = storage();
  try {
    if (s) {
      s.removeItem(key);
    }
  } catch (e) {
    // ignore
  }
};

/**
 * Remember where someone signing up was going, for after they confirm their email address
 * (kept 7 days, in this browser). Only pages on this site.
 *
 * @param {string|null} from a path on this site
 * @param {number} [now]
 */
export const rememberAfterEmailConfirm = remember(AFTER_CONFIRM_KEY);

/**
 * Where to go after the email address is confirmed, or null for the home page.
 *
 * @param {number} [now]
 * @returns {string|null}
 */
export const peekAfterEmailConfirm = peek(AFTER_CONFIRM_KEY);

/** Forget it, once the email address is confirmed. */
export const forgetAfterEmailConfirm = forget(AFTER_CONFIRM_KEY);

/**
 * User friction #48: remember where someone who forgot their password was going, for after they
 * choose a new one through the emailed link.
 *
 * @param {string|null} from a path on this site
 * @param {number} [now]
 */
export const rememberAfterPasswordReset = remember(AFTER_RESET_KEY);

/**
 * Where to go after signing in with the new password, or null.
 *
 * @param {number} [now]
 * @returns {string|null}
 */
export const peekAfterPasswordReset = peek(AFTER_RESET_KEY);

/** Forget it, once it has been used. */
export const forgetAfterPasswordReset = forget(AFTER_RESET_KEY);
