import { webcrypto } from 'crypto';

import { getRouteConfiguration } from './testHelpers';
import {
  GUEST_PASSWORD_CHARS,
  GUEST_PASSWORD_LENGTH,
  MODE_GUEST,
  MODE_LOG_IN,
  MODE_SIGNUP,
  NOTICE_EMAIL_TAKEN,
  NOTICE_NOT_REACHED,
  NOTICE_SIGNUP_FAILED,
  NOTICE_TOO_MANY_TRIES,
  detailsModeOf,
  guestExtraFieldsOf,
  guestNoticeOf,
  makeGuestPassword,
  offersGuestChoice,
  requestSetPasswordEmail,
} from './capeswapGuestCheckoutCore';
import configNew12 from '../config/configNew12';

// The user types and fields as Console has them on Dev (Dec 15): one user type, "Fan", whose
// sign-up form requires a display name; "Seller status" (set by admins, metadata) and "Badge
// style" (not shown at sign-up).
const fan = {
  userType: 'fan',
  label: 'Fan',
  roles: { provider: true, customer: true },
  defaultUserFields: { displayName: true, phoneNumber: true },
  displayNameSettings: { displayInSignUp: true, required: true },
};
const devUserFields = [
  {
    key: 'sellerStatus',
    scope: 'metadata',
    schemaType: 'enum',
    enumOptions: [{ option: 'trusted-seller', label: 'Trusted Seller' }],
    userTypeConfig: { limitToUserTypeIds: false },
    saveConfig: { displayInSignUp: true, isRequired: true, label: 'Seller status' },
  },
  {
    key: 'badgeStyle',
    scope: 'public',
    schemaType: 'enum',
    enumOptions: [{ option: 'keeper', label: 'Keeper' }],
    userTypeConfig: {},
    saveConfig: { displayInSignUp: false, isRequired: false, label: 'Badge style' },
  },
];

const emailTaken = () => ({
  status: 409,
  apiErrors: [{ status: 409, code: 'email-taken' }],
});

describe('guest checkout (New 12, 2): the switch', () => {
  it('starts off', () => {
    const feature = configNew12.features.find(f => f.id === 'guestCheckout');
    expect(feature).toMatchObject({ number: 2, id: 'guestCheckout', enabled: false });
  });
});

describe('guest checkout (New 12, 2): where the guest choice shows', () => {
  const routes = getRouteConfiguration();
  const route = name => routes.find(r => r.name === name);

  it('is offered on the way into checkout: Buy now on an item page and in the cart both open the checkout page, whose signed-out visitors go to "Your details"', () => {
    expect(offersGuestChoice({ isOn: true, route: route('CheckoutPage') })).toBe(true);
  });

  it('is not offered anywhere else that asks a visitor to sign in', () => {
    [
      'MakeOfferPage',
      'RequestQuotePage',
      'ListingPageVariant',
      'EditListingPage',
      'InboxPage',
      'CheckoutRedirectReturnPage',
    ].forEach(name => {
      expect(route(name)).toBeTruthy();
      expect(offersGuestChoice({ isOn: true, route: route(name) })).toBe(false);
    });
    // Pages open to everyone don't ask at all
    expect(offersGuestChoice({ isOn: true, route: route('CartPage') })).toBe(false);
    expect(offersGuestChoice({ isOn: true, route: route('ListingPage') })).toBe(false);
  });

  it('is offered nowhere with the switch off', () => {
    routes.forEach(r => {
      expect(offersGuestChoice({ isOn: false, route: r })).toBe(false);
    });
  });

  it('shows the guest form only with the switch on', () => {
    expect(detailsModeOf('?mode=guest', true)).toBe(MODE_GUEST);
    expect(detailsModeOf('?mode=guest', false)).toBe(MODE_SIGNUP);
    expect(detailsModeOf('?mode=login', true)).toBe(MODE_LOG_IN);
    expect(detailsModeOf('?mode=login', false)).toBe(MODE_LOG_IN);
    expect(detailsModeOf('', true)).toBe(MODE_SIGNUP);
    expect(detailsModeOf(undefined, false)).toBe(MODE_SIGNUP);
    expect(detailsModeOf('?mode=other', true)).toBe(MODE_SIGNUP);
  });
});

describe('guest checkout (New 12, 2): the password nobody sees', () => {
  it('is 40 letters and digits from secure random numbers', () => {
    const password = makeGuestPassword(webcrypto);
    expect(GUEST_PASSWORD_LENGTH).toBe(40);
    expect(password).toHaveLength(GUEST_PASSWORD_LENGTH);
    expect(password).toMatch(/^[A-Za-z0-9]{40}$/);
    expect(GUEST_PASSWORD_CHARS).toHaveLength(62);
    expect(new Set(GUEST_PASSWORD_CHARS).size).toBe(62);
  });

  it('is different every time', () => {
    const many = new Set(Array.from({ length: 50 }, () => makeGuestPassword(webcrypto)));
    expect(many.size).toBe(50);
  });

  it('uses the browser crypto by default', () => {
    const spy = jest.spyOn(window.crypto, 'getRandomValues');
    expect(makeGuestPassword()).toMatch(/^[A-Za-z0-9]{40}$/);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('throws away bytes that would make some characters likelier', () => {
    // First fill: only bytes 248..255 (all thrown away); then bytes 0, 1, 61, 62 ...
    let call = 0;
    const fake = {
      getRandomValues: arr => {
        call += 1;
        for (let i = 0; i < arr.length; i++) {
          arr[i] = call === 1 ? 248 + (i % 8) : [0, 1, 61, 62][i % 4];
        }
        return arr;
      },
    };
    const password = makeGuestPassword(fake, 8);
    expect(call).toBe(2);
    // 0 -> A, 1 -> B, 61 -> 9, 62 -> A again
    expect(password).toBe('AB9AAB9A');
  });

  it('makes nothing without secure random numbers (never a weaker password)', () => {
    expect(() => makeGuestPassword(null)).toThrow('guest-checkout-no-secure-random');
    expect(() => makeGuestPassword({})).toThrow('guest-checkout-no-secure-random');
  });
});

describe('guest checkout (New 12, 2): what the guest form asks', () => {
  it('asks the display name on Dev today: the create account form requires it', () => {
    const fields = guestExtraFieldsOf({
      userTypeConfig: fan,
      userFields: devUserFields,
      userType: 'fan',
    });
    expect(fields.displayName).toBe(true);
    expect(fields.phoneNumber).toBe(false);
    // Seller status is the admins' (metadata), Badge style is not on the sign-up form
    expect(fields.userFieldProps).toEqual([]);
  });

  it('leaves out what the sign-up form shows but does not require', () => {
    const optional = {
      ...fan,
      displayNameSettings: { displayInSignUp: true, required: false },
      phoneNumberSettings: { displayInSignUp: true, required: false },
    };
    const fields = guestExtraFieldsOf({
      userTypeConfig: optional,
      userFields: [],
      userType: 'fan',
    });
    expect(fields.displayName).toBe(false);
    expect(fields.phoneNumber).toBe(false);
  });

  it('asks a required phone number, and nothing that is turned off for the user type', () => {
    const withPhone = {
      ...fan,
      defaultUserFields: { displayName: false, phoneNumber: true },
      phoneNumberSettings: { displayInSignUp: true, required: true },
    };
    const fields = guestExtraFieldsOf({
      userTypeConfig: withPhone,
      userFields: [],
      userType: 'fan',
    });
    expect(fields.displayName).toBe(false);
    expect(fields.phoneNumber).toBe(true);
  });

  it('asks a user field only when the sign-up form shows and requires it for this user type', () => {
    const field = (key, saveConfig, userTypeConfig = {}) => ({
      key,
      scope: 'public',
      schemaType: 'text',
      userTypeConfig,
      saveConfig: { label: key, ...saveConfig },
    });
    const fields = guestExtraFieldsOf({
      userTypeConfig: fan,
      userType: 'fan',
      userFields: [
        field('required', { displayInSignUp: true, isRequired: true }),
        field('optional', { displayInSignUp: true, isRequired: false }),
        field('notAtSignup', { displayInSignUp: false, isRequired: true }),
        field(
          'otherType',
          { displayInSignUp: true, isRequired: true },
          { limitToUserTypeIds: true, userTypeIds: ['shop'] }
        ),
      ],
    });
    expect(fields.userFieldProps.map(p => p.name)).toEqual(['pub_required']);
  });
});

describe('guest checkout (New 12, 2): answers', () => {
  it('reads "this email already has an account"', () => {
    expect(guestNoticeOf(emailTaken())).toBe(NOTICE_EMAIL_TAKEN);
  });

  it('tells a dropped connection or too many tries apart from other failures', () => {
    expect(guestNoticeOf({ status: 429 })).toBe(NOTICE_TOO_MANY_TRIES);
    expect(guestNoticeOf({ status: 503 })).toBe(NOTICE_NOT_REACHED);
    expect(guestNoticeOf({})).toBe(NOTICE_NOT_REACHED);
    expect(guestNoticeOf({ status: 400, apiErrors: [{ code: 'bad-request' }] })).toBe(
      NOTICE_SIGNUP_FAILED
    );
  });

  it('asks Sharetribe for its own reset password email, and nothing else', async () => {
    const sdk = { passwordReset: { request: jest.fn(() => Promise.resolve({})) } };
    await requestSetPasswordEmail('sam@example.com')(jest.fn(), jest.fn(), sdk);
    expect(sdk.passwordReset.request).toHaveBeenCalledTimes(1);
    expect(sdk.passwordReset.request).toHaveBeenCalledWith({ email: 'sam@example.com' });
  });
});
