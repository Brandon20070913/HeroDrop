/**
 * CapeSwap creator codes (22 features, 28): where the codes are kept.
 *
 * The list of codes is in the admin notebook (the keeper account's private data, which only
 * the server reads and writes): { codes: { CODE: { u: creator's user ID, c: store credit per
 * completed order in cents, n: creator's name, at: when it was made } } }.
 *
 * What a creator has earned is in that creator's own metadata, which only the server can
 * write and the creator's page reads: { codes: [CODE], pending, uses, creditCents }.
 */
const configFeatures22 = require('../../../src/config/configFeatures22');
const core = require('../../../src/util/capeswapDealsCore');

const CODES_KEY = 'capeswapCreatorCodes';
// On the creator's own metadata
const CREATOR_KEY = 'capeswapCreator';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = value => typeof value === 'string' && UUID_PATTERN.test(value);
const isCents = value => Number.isInteger(value) && value >= 0;

/**
 * Every creator code: { CODE: { u, c, n, at } }.
 *
 * @param {Object|null} keeper the admin notebook
 * @param {Object?} options { fresh: true to skip the notebook's short memory }
 * @returns {Promise<Object>}
 */
const readCodes = async (keeper, options = {}) => {
  if (!keeper) {
    return {};
  }
  const saved = await keeper.read(CODES_KEY, options);
  const codes = saved && typeof saved.codes === 'object' && saved.codes ? saved.codes : {};
  return Object.keys(codes).reduce(
    (all, code) => (isUuid(codes[code]?.u) ? { ...all, [code]: codes[code] } : all),
    {}
  );
};

/**
 * Look a typed code up: { code, creatorId, creditCents }, or null when there is none.
 *
 * @param {Object|null} keeper
 * @param {string} typed what the buyer typed
 * @param {Object?} settings defaults to src/config/configFeatures22.js
 * @returns {Promise<Object|null>}
 */
const findCode = async (keeper, typed, settings = configFeatures22) => {
  const code = core.normalizeCode(typed);
  if (!code) {
    return null;
  }
  const entry = (await readCodes(keeper))[code];
  return entry
    ? {
        code,
        creatorId: entry.u,
        creditCents: isCents(entry.c) ? entry.c : settings.creatorCreditCents,
      }
    : null;
};

/**
 * What a creator has earned, read from their metadata.
 *
 * @param {Object?} metadata the creator's profile metadata
 * @returns {{ codes: Array<string>, pending: number, uses: number, creditCents: number }}
 */
const creatorTotals = metadata => {
  const saved = metadata && typeof metadata[CREATOR_KEY] === 'object' ? metadata[CREATOR_KEY] : {};
  return {
    codes: Array.isArray(saved?.codes) ? saved.codes.filter(c => typeof c === 'string') : [],
    pending: isCents(saved?.pending) ? saved.pending : 0,
    uses: isCents(saved?.uses) ? saved.uses : 0,
    creditCents: isCents(saved?.creditCents) ? saved.creditCents : 0,
  };
};

module.exports = { CODES_KEY, CREATOR_KEY, isUuid, readCodes, findCode, creatorTotals };
