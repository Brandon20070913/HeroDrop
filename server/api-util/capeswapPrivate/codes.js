/**
 * CapeSwap private notes: check codes made with a server secret.
 *
 * A code goes in metadata, which only this server can write, and belongs to something kept where
 * a member could change it. It says nothing about what it belongs to and can't be turned back.
 */
const crypto = require('crypto');

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

// The same text for the same value, whatever order Sharetribe gives the keys back in. Empty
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
    // Never save something that can't be checked later. The addresses answer 503.
    const error = new Error('setup-needed');
    error.status = 503;
    throw error;
  }
  return crypto
    .createHmac('sha256', secret)
    .update(text)
    .digest('hex');
};

const isSameCode = (a, b) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  a.length === b.length &&
  crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

module.exports = { codeOf, isObject, isSameCode, stableText };
