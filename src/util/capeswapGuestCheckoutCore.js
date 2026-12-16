/**
 * CapeSwap "the new 12 features", 2: guest checkout, the "quiet account" (Brandon's choice,
 * Dec 15). The rules only; the form is in src/containers/CheckoutDetailsPage/.
 *
 * Sharetribe lets only a signed-in member start an order. So "Continue as a guest" makes a
 * normal account for the buyer behind the scenes:
 * - with the same sign-up request the create account page sends (email, first and last name,
 *   the terms box and any field Console marks as required at sign-up), and a long random
 *   password made in the browser that nobody sees or keeps;
 * - Sharetribe signs them in, and sends its own "confirm your email" email as with any sign-up;
 * - the site then asks Sharetribe to email its own "reset password" link, so the buyer can set a
 *   password later and come back to their order;
 * - and checkout goes straight on to payment for the same item.
 * An email that already has an account makes nothing: the buyer is offered "Log in".
 */
import { authFailureKind, isSignupEmailTakenError } from './errors';
import { parse } from './urlHelpers';
import { getPropsForCustomUserFieldInputs } from './userHelpers';

// ================ Where the guest choice shows ================ //

// The "Your details" step's three forms, from its address (?mode=login, ?mode=guest)
export const MODE_SIGNUP = 'signup';
export const MODE_LOG_IN = 'login';
export const MODE_GUEST = 'guest';

// The pages that offer "Continue as a guest". Every signed-out way into checkout (Buy now on an
// item page, Buy now in the cart, a checkout address opened directly) is sent to the checkout
// page, and the router sends a signed-out visitor there to its authPage, "Your details".
export const GUEST_CHOICE_PAGES = ['CheckoutDetailsPage'];

/**
 * Does a signed-out visit to this route end on a page that offers "Continue as a guest"?
 * Only checkout does: making an offer, asking for a quote, writing to a seller and the
 * members' pages keep the usual log in / sign up.
 *
 * @param {Object} options
 * @param {boolean} options.isOn the guestCheckout switch
 * @param {Object?} options.route a route from src/routing/routeConfiguration.js
 * @returns {boolean}
 */
export const offersGuestChoice = ({ isOn, route }) =>
  isOn === true &&
  route?.auth === true &&
  GUEST_CHOICE_PAGES.includes(route?.authPage || 'SignupPage');

/**
 * Which form the "Your details" step shows. With the switch off, ?mode=guest is ignored and
 * the page is exactly as before (the create account form).
 *
 * @param {string?} search the address's search part, e.g. "?mode=guest"
 * @param {boolean} isOn the guestCheckout switch
 * @returns {'signup'|'login'|'guest'}
 */
export const detailsModeOf = (search, isOn) => {
  const mode = parse(search).mode;
  return mode === MODE_LOG_IN
    ? MODE_LOG_IN
    : mode === MODE_GUEST && isOn === true
    ? MODE_GUEST
    : MODE_SIGNUP;
};

// ================ The password nobody sees ================ //

// 40 letters and digits: about 238 bits, far more than anyone could guess. Sharetribe takes
// 8 to 256 characters.
export const GUEST_PASSWORD_LENGTH = 40;
export const GUEST_PASSWORD_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const browserCrypto = () =>
  typeof window !== 'undefined' && window.crypto ? window.crypto : undefined;

/**
 * A long random password from the browser's secure random numbers (crypto.getRandomValues).
 * Never falls back to anything weaker: without them it throws, and no account is made.
 *
 * @param {Object?} cryptoLike something with getRandomValues (defaults to window.crypto)
 * @param {number?} length
 * @returns {string}
 */
export const makeGuestPassword = (cryptoLike = browserCrypto(), length = GUEST_PASSWORD_LENGTH) => {
  if (!cryptoLike || typeof cryptoLike.getRandomValues !== 'function') {
    throw new Error('guest-checkout-no-secure-random');
  }
  const chars = GUEST_PASSWORD_CHARS;
  // Bytes from 248 up are thrown away, so every character is equally likely
  const limit = 256 - (256 % chars.length);
  let password = '';
  while (password.length < length) {
    const bytes = cryptoLike.getRandomValues(new Uint8Array(length * 2));
    for (let i = 0; i < bytes.length && password.length < length; i++) {
      if (bytes[i] < limit) {
        password += chars[bytes[i] % chars.length];
      }
    }
  }
  return password;
};

// ================ What the guest form asks ================ //

/**
 * The fields the guest form asks besides email, first and last name and the terms box: those
 * the create account form shows AND requires for this user type, as set in Console. Optional
 * sign-up fields are left out.
 *
 * @param {Object} options
 * @param {Object?} options.userTypeConfig the buyer's user type, from Console
 * @param {Array?} options.userFields the user fields, from Console
 * @param {string?} options.userType the buyer's user type id
 * @returns {{ displayName: boolean, phoneNumber: boolean, userFieldProps: Array }}
 */
export const guestExtraFieldsOf = ({ userTypeConfig, userFields, userType }) => {
  const required = (settings, defaultField) =>
    userTypeConfig?.defaultUserFields?.[defaultField] !== false &&
    settings?.displayInSignUp === true &&
    settings?.required === true;
  const userFieldProps = getPropsForCustomUserFieldInputs(
    userFields || [],
    userType || null
  ).filter(p => p.fieldConfig?.saveConfig?.isRequired === true);
  return {
    displayName: required(userTypeConfig?.displayNameSettings, 'displayName'),
    phoneNumber: required(userTypeConfig?.phoneNumberSettings, 'phoneNumber'),
    userFieldProps,
  };
};

// ================ Answers ================ //

export const NOTICE_EMAIL_TAKEN = 'email-taken';
export const NOTICE_SIGNUP_FAILED = 'signup-failed';
export const NOTICE_TOO_MANY_TRIES = 'too-many-tries';
export const NOTICE_NOT_REACHED = 'not-reached';

/**
 * What to tell the guest when the account could not be made. "email-taken": the email already
 * has an account (nothing was made); they are offered "Log in" and "Forgot password".
 *
 * @param {Object?} error the sign-up error
 * @returns {string} one of the NOTICE_ values
 */
export const guestNoticeOf = error => {
  if (isSignupEmailTakenError(error)) {
    return NOTICE_EMAIL_TAKEN;
  }
  // The same reading as the create account form: a dropped connection or too many tries isn't
  // a problem with the details (user friction #34)
  const kind = authFailureKind(error);
  return kind === 'tooManyTries'
    ? NOTICE_TOO_MANY_TRIES
    : kind === 'notReached'
    ? NOTICE_NOT_REACHED
    : NOTICE_SIGNUP_FAILED;
};

/**
 * Asks Sharetribe to email its own "reset password" link to the new account, so the guest can
 * set a password later. A thunk: dispatch(requestSetPasswordEmail(email)).
 *
 * @param {string} email
 * @returns {Function}
 */
export const requestSetPasswordEmail = email => (dispatch, getState, sdk) =>
  sdk.passwordReset.request({ email });
