/**
 * CapeSwap Photo proof codes on the server: where each code comes from and how long it is
 * good. The rules shared with the website are in src/util/capeswapProofCodeCore.js.
 *
 * Listing codes are kept with the listing, in its metadata (only this server can write it):
 *
 *   photoProofCodes: [{ n: '<random>', at: '<when it was made>' }]   newest first, at most 2
 *
 * The code itself is not saved, only a random seed: the code is made from the seed and a
 * server secret, so the listing's public data never shows it. Because nothing lives in the
 * server's memory, a restart or a second server does not lose a code.
 *
 * - A code is good for CODE_GOOD_HOURS (48) after it is made.
 * - A code is shown only while it has at least CODE_SHOWN_HOURS (24) left; after that the
 *   seller is shown a new one, and the older one still works until it runs out. So a code a
 *   seller sees always works for at least 24 hours.
 *
 * Order codes (the photo taken before shipping) are made from the order's ID and the same
 * secret: the same code every time for the same order, while it waits to be shipped.
 */
const crypto = require('crypto');
const { CODE_LETTERS, CODE_LENGTH } = require('../../../src/util/capeswapProofCodeCore');
const { paperCodeOf } = require('../../../src/util/capeswapProtectionCore');
const { isProtectionOn } = require('../capeswapProtection/settings');

const CODE_GOOD_HOURS = 48;
const CODE_SHOWN_HOURS = 24;
const CODES_KEY = 'photoProofCodes';
const KEEP_CODES = 2;
const HOUR_MS = 60 * 60 * 1000;

// Only when neither setting below is there (the feature needs the Integration API keys, so on
// Render it never is): then codes last until the server restarts.
const FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

/**
 * The secret codes and signed results are made with. PHOTO_PROOF_SECRET when it is set,
 * otherwise the Integration API secret, which every server of the site already has.
 */
const proofSecret = (env = process.env) =>
  env.PHOTO_PROOF_SECRET || env.SHARETRIBE_INTEGRATION_CLIENT_SECRET || FALLBACK_SECRET;

// Each byte below 250 picks one of the 25 characters evenly
const codeFromSeed = (seed, env) => {
  const bytes = crypto
    .createHmac('sha256', proofSecret(env))
    .update(seed)
    .digest();
  let code = '';
  for (let i = 0; i < bytes.length && code.length < CODE_LENGTH; i += 1) {
    if (bytes[i] < 250) {
      code += CODE_LETTERS[bytes[i] % CODE_LETTERS.length];
    }
  }
  return code;
};

/**
 * The code for one seed of one listing, as the seller sees it: "K7QXM", or "CS-K7QX" while the
 * protection suite's handwritten code is on (PROTECT_PROOF_CODE).
 */
const listingCode = (listingId, seed, env = process.env) => {
  const code = codeFromSeed(`photo-proof:${`${listingId}`.toLowerCase()}:${seed}`, env);
  return isProtectionOn('proofCode', env) ? paperCodeOf(code) : code;
};

/**
 * The code for an order's photo before shipping, e.g. "K7QXM".
 */
const orderCode = (transactionId, env = process.env) =>
  codeFromSeed(`ship-photo:${`${transactionId}`.toLowerCase()}`, env);

const entriesOf = metadata =>
  (Array.isArray(metadata?.[CODES_KEY]) ? metadata[CODES_KEY] : []).filter(
    e =>
      e &&
      typeof e.n === 'string' &&
      /^[0-9a-f]{16,64}$/.test(e.n) &&
      typeof e.at === 'string' &&
      Number.isFinite(Date.parse(e.at))
  );

/**
 * The listing's codes that are still good, newest first.
 *
 * @returns {Array<{ code: string, expiresAt: number, seed: string, at: string }>}
 */
const goodCodes = ({ listingId, metadata, now = Date.now(), env = process.env }) =>
  entriesOf(metadata)
    .map(e => ({
      code: listingCode(listingId, e.n, env),
      seed: e.n,
      at: e.at,
      expiresAt: Date.parse(e.at) + CODE_GOOD_HOURS * HOUR_MS,
    }))
    .filter(c => c.expiresAt > now)
    .sort((a, b) => b.expiresAt - a.expiresAt);

/**
 * The code to show the seller now, or null when a new one is needed (none yet, or the newest
 * has less than 24 hours left).
 */
const codeToShow = ({ listingId, metadata, now = Date.now(), env = process.env }) => {
  const newest = goodCodes({ listingId, metadata, now, env })[0];
  return newest && newest.expiresAt - now >= CODE_SHOWN_HOURS * HOUR_MS ? newest : null;
};

/**
 * A new code for the listing, and the metadata to save for it (the new seed first, and the
 * previous one while it is still good).
 *
 * @returns {{ shown: { code, expiresAt }, metadata: Object }}
 */
const newListingCode = ({ listingId, metadata, now = Date.now(), env = process.env }) => {
  const entry = { n: crypto.randomBytes(12).toString('hex'), at: new Date(now).toISOString() };
  const kept = goodCodes({ listingId, metadata, now, env })
    .slice(0, KEEP_CODES - 1)
    .map(c => ({ n: c.seed, at: c.at }));
  return {
    shown: {
      code: listingCode(listingId, entry.n, env),
      expiresAt: now + CODE_GOOD_HOURS * HOUR_MS,
    },
    metadata: { [CODES_KEY]: [entry, ...kept] },
  };
};

module.exports = {
  CODE_GOOD_HOURS,
  CODE_SHOWN_HOURS,
  CODES_KEY,
  proofSecret,
  listingCode,
  orderCode,
  goodCodes,
  codeToShow,
  newListingCode,
};
