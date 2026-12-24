/**
 * CapeSwap memberships: where the billing record of a member is kept, and how it is read back.
 *
 * Sharetribe shows a user's metadata to everyone, signed in or not, so nothing about a payment
 * may be there. The record (Stripe's customer and subscription, price, status, dates) is in the
 * user's privateData, which only the member and this server can read:
 *
 *   privateData.capeswapMembershipRecord  { customer, premium: {...}, gold: {...} } (core.js)
 *
 * privateData can also be written by the member themself, and metadata can't. So metadata holds
 * two kinds of check codes, made with a server secret. They say nothing about the payment and
 * can't be turned back into it:
 *
 *   metadata.capeswapMembershipCheck
 *     .record     the code of the whole record. A record that was changed, deleted or put back
 *                 from an earlier day doesn't match, and is not used.
 *     .customers  the code of each Stripe customer the member paid as. The webhook finds the
 *                 account by it, also when the record is gone and the email was changed (else a
 *                 member could keep the perks after cancelling).
 *
 * Until December 2026 the record was in metadata.capeswapMembership. A record still there is
 * used (only this server could write it) and is taken away at the next save; privateMove.js
 * moves the ones no notice comes for.
 *
 * If SHARETRIBE_INTEGRATION_CLIENT_SECRET is changed, no code matches any more: members are then
 * found by their email, and their next notice from Stripe makes a new record and new codes.
 */
const crypto = require('crypto');
const { idOf } = require('../capeswapFirsts/integration');
const { PLANS } = require('./core');

const RECORD_KEY = 'capeswapMembershipRecord';
const CHECK_KEY = 'capeswapMembershipCheck';
// The public place it was in before
const OLD_PUBLIC_KEY = 'capeswapMembership';
// Most members have one Stripe customer; a few joined again as a new one
const MAX_CUSTOMERS = 10;

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

// The same text for the same record, whatever order Sharetribe gives the keys back in. Empty
// values are left out.
const stableText = value => {
  if (Array.isArray(value)) {
    return `[${value.map(stableText).join(',')}]`;
  }
  if (isObject(value)) {
    const parts = Object.keys(value)
      .filter(key => value[key] !== null && value[key] !== undefined)
      .sort()
      .map(key => `${JSON.stringify(key)}:${stableText(value[key])}`);
    return `{${parts.join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
};

const codeOf = (env, text) => {
  const secret = env?.SHARETRIBE_INTEGRATION_CLIENT_SECRET;
  if (!secret) {
    // Never save a record that can't be checked later. The webhook answers 503.
    const error = new Error('setup-needed');
    error.status = 503;
    throw error;
  }
  return crypto
    .createHmac('sha256', secret)
    .update(text)
    .digest('hex');
};

const recordCode = (env, userId, membership) =>
  codeOf(env, `capeswap-membership-record:${`${userId}`.toLowerCase()}:${stableText(membership)}`);

const customerCode = (env, customer) => codeOf(env, `capeswap-membership-customer:${customer}`);

const isSameCode = (a, b) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  a.length === b.length &&
  crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Every Stripe customer in a record. The two plans can have different ones.
const customersIn = membership => [
  ...new Set(
    [membership?.customer, ...PLANS.map(plan => membership?.[plan]?.customer)].filter(Boolean)
  ),
];

const profileOf = user => user?.attributes?.profile || {};

/** Is the old public copy still on the account? */
const hasPublicCopy = user => {
  const old = profileOf(user).metadata?.[OLD_PUBLIC_KEY];
  return old !== undefined && old !== null;
};

const timeOf = record => Date.parse(record?.updatedAt || '') || 0;

// Both places have a record only when older code ran again after the move: the newer one counts
const newerOf = (a, b) => {
  const plans = PLANS.reduce((all, plan) => {
    const newer = timeOf(a[plan]) > timeOf(b[plan]) ? a[plan] : b[plan] || a[plan];
    return newer ? { ...all, [plan]: newer } : all;
  }, {});
  const latest = Object.values(plans).sort((x, y) => timeOf(y) - timeOf(x))[0];
  const customer = latest?.customer || b.customer || a.customer;
  return { ...(customer ? { customer } : {}), ...plans };
};

/**
 * The member's billing record.
 *
 * @param {Object} env
 * @param {Object} user as the Integration API's users/show answers
 * @returns {{ membership: Object, isBroken: boolean }} isBroken: this server saved a record, and
 *   it is gone or was changed. membership is then empty.
 */
const readMembership = (env, user) => {
  const { metadata, privateData } = profileOf(user);
  const old = isObject(metadata?.[OLD_PUBLIC_KEY]) ? metadata[OLD_PUBLIC_KEY] : null;
  const code = metadata?.[CHECK_KEY]?.record;
  const saved = isObject(privateData?.[RECORD_KEY]) ? privateData[RECORD_KEY] : null;
  const checked =
    code && saved && isSameCode(code, recordCode(env, idOf(user?.id), saved)) ? saved : null;
  if (old) {
    return { membership: checked ? newerOf(old, checked) : old, isBroken: false };
  }
  return { membership: checked || {}, isBroken: !!code && !checked };
};

/**
 * The codes of the Stripe customers this account paid as, to find it by.
 */
const customerCodesOf = (env, user) => {
  const { metadata } = profileOf(user);
  const saved = metadata?.[CHECK_KEY]?.customers;
  return [
    ...(Array.isArray(saved) ? saved : []),
    ...customersIn(metadata?.[OLD_PUBLIC_KEY]).map(customer => customerCode(env, customer)),
  ];
};

/**
 * What to save on the account for this record: the record itself in privateData, its codes in
 * metadata, and no old public copy.
 *
 * @param {Object} env
 * @param {Object} user the account now
 * @param {Object} membership its new record
 * @returns {{ privateData: Object, metadata: Object }}
 */
const changesFor = (env, user, membership) => {
  const codes = customersIn(membership).map(customer => customerCode(env, customer));
  return {
    privateData: { [RECORD_KEY]: membership },
    metadata: {
      [OLD_PUBLIC_KEY]: null,
      [CHECK_KEY]: {
        record: recordCode(env, idOf(user?.id), membership),
        customers: [...new Set([...codes, ...customerCodesOf(env, user)])].slice(0, MAX_CUSTOMERS),
      },
    },
  };
};

module.exports = {
  RECORD_KEY,
  CHECK_KEY,
  OLD_PUBLIC_KEY,
  changesFor,
  customerCode,
  customerCodesOf,
  hasPublicCopy,
  readMembership,
};
