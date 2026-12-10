/**
 * CapeSwap creator codes (22 features, 28): where the codes are kept.
 *
 * The list of codes is in the admin notebook (the keeper account's private data, which only
 * the server reads and writes): { codes: { CODE: { u: creator's user ID, c: store credit per
 * completed order in cents, n: creator's name, at: when it was made } }, totals: { creator's
 * user ID: { uses, creditCents, pending } } }. The totals are a copy for the admin page: the
 * order watcher writes them from the creator's own numbers each time those change.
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
const codesIn = saved => {
  const codes = saved && typeof saved.codes === 'object' && saved.codes ? saved.codes : {};
  return Object.keys(codes).reduce(
    (all, code) => (isUuid(codes[code]?.u) ? { ...all, [code]: codes[code] } : all),
    {}
  );
};

const readCodes = async (keeper, options = {}) =>
  keeper ? codesIn(await keeper.read(CODES_KEY, options)) : {};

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

// Changes to a creator's numbers run one at a time on this server, so the order watcher and
// the admin page never write over each other
let queue = Promise.resolve();
const oneAtATime = work => {
  const result = queue.then(work, work);
  queue = result.catch(() => undefined);
  return result;
};

/**
 * Change what is saved on a creator: change(saved, totals) answers the keys to change, or
 * null to leave it alone. Answers { changed, totals } with the numbers as they are now.
 *
 * @param {Object} client the Integration API client
 * @param {string} creatorId
 * @param {Function} change
 * @returns {Promise<{ changed: boolean, totals: Object }>}
 */
const saveCreator = (client, creatorId, change) =>
  oneAtATime(async () => {
    const res = await client.get('users/show', { id: creatorId });
    const metadata = res?.data?.attributes?.profile?.metadata || {};
    const saved =
      metadata[CREATOR_KEY] && typeof metadata[CREATOR_KEY] === 'object'
        ? metadata[CREATOR_KEY]
        : {};
    const lists = {
      pendingIds: Array.isArray(saved.pendingIds) ? saved.pendingIds : [],
      creditedIds: Array.isArray(saved.creditedIds) ? saved.creditedIds : [],
    };
    const next = change({ ...creatorTotals(metadata), ...lists });
    if (!next) {
      return { changed: false, totals: creatorTotals(metadata) };
    }
    const value = { ...saved, ...next };
    value.pending = Array.isArray(value.pendingIds) ? value.pendingIds.length : 0;
    await client.post('users/update_profile', {
      id: creatorId,
      metadata: { [CREATOR_KEY]: value },
    });
    return { changed: true, totals: creatorTotals({ [CREATOR_KEY]: value }) };
  });

/**
 * Copy a creator's numbers to the admin notebook, when they differ from the copy there.
 */
const copyTotals = async (keeper, creatorId, totals) => {
  if (!keeper || !isUuid(creatorId)) {
    return;
  }
  const mine = { uses: totals.uses, creditCents: totals.creditCents, pending: totals.pending };
  await keeper.update(CODES_KEY, saved => {
    const before = saved?.totals?.[creatorId];
    const same =
      before &&
      before.uses === mine.uses &&
      before.creditCents === mine.creditCents &&
      before.pending === mine.pending;
    return same
      ? undefined
      : { ...(saved || {}), totals: { ...(saved?.totals || {}), [creatorId]: mine } };
  });
};

/**
 * Every code with its creator's numbers, newest first, for the admin page.
 *
 * @returns {Promise<Array<Object>>} [{ code, creatorId, name, creditCents, at, uses,
 *   earnedCents, pending }]. uses, earnedCents and pending are the creator's totals: a creator
 *   with two codes shows the same totals on both.
 */
const listCodes = async keeper => {
  if (!keeper) {
    return [];
  }
  const saved = await keeper.read(CODES_KEY, { fresh: true });
  const codes = codesIn(saved);
  const count = (creatorId, name) => {
    const value = saved?.totals?.[creatorId]?.[name];
    return isCents(value) ? value : 0;
  };
  return Object.keys(codes)
    .map(code => ({
      code,
      creatorId: codes[code].u,
      name: typeof codes[code].n === 'string' ? codes[code].n : '',
      creditCents: isCents(codes[code].c) ? codes[code].c : configFeatures22.creatorCreditCents,
      at: typeof codes[code].at === 'string' ? codes[code].at : null,
      uses: count(codes[code].u, 'uses'),
      earnedCents: count(codes[code].u, 'creditCents'),
      pending: count(codes[code].u, 'pending'),
    }))
    .sort((a, b) => (`${a.at}` < `${b.at}` ? 1 : -1));
};

/**
 * Make a code and attach it to a creator's account.
 *
 * @param {Object} params
 * @param {Object|null} params.client the Integration API client
 * @param {Object|null} params.keeper the admin notebook
 * @param {string} params.code the code's text
 * @param {string} params.creatorId the creator's user ID
 * @param {number} params.creditCents store credit per completed order, in cents
 * @param {string?} params.reservedCode a code CapeSwap uses itself (the grand opening's)
 * @param {Date?} params.now
 * @param {Object?} params.settings
 * @returns {Promise<{ ok: boolean, error?: string, code?: string, name?: string }>} error is
 *   'setup-needed', 'text', 'reserved', 'creator' (no such member), 'credit', 'taken' or 'max'
 */
const createCode = async ({
  client,
  keeper,
  code,
  creatorId,
  creditCents,
  reservedCode,
  now = new Date(),
  settings = configFeatures22,
}) => {
  if (!client || !keeper) {
    return { ok: false, error: 'setup-needed' };
  }
  const name = core.normalizeCode(code);
  if (core.codeTextProblem(name, settings)) {
    return { ok: false, error: 'text' };
  }
  if (reservedCode && name === core.normalizeCode(reservedCode)) {
    return { ok: false, error: 'reserved' };
  }
  if (!isUuid(creatorId)) {
    return { ok: false, error: 'creator' };
  }
  if (!isCents(creditCents) || creditCents > settings.creatorMaxCreditCents) {
    return { ok: false, error: 'credit' };
  }
  let creator = null;
  try {
    creator = (await client.get('users/show', { id: creatorId }))?.data || null;
  } catch (e) {
    if (e?.status !== 404) {
      throw e;
    }
  }
  if (!creator || creator.attributes?.banned || creator.attributes?.deleted) {
    return { ok: false, error: 'creator' };
  }
  const creatorName = `${creator.attributes?.profile?.displayName || ''}`.slice(0, 40);
  let problem = null;
  await keeper.update(CODES_KEY, saved => {
    const codes = codesIn(saved);
    problem = codes[name]
      ? 'taken'
      : Object.keys(codes).length >= settings.creatorMaxCodes
      ? 'max'
      : null;
    return problem
      ? undefined
      : {
          ...(saved || {}),
          codes: {
            ...codes,
            [name]: { u: creatorId, c: creditCents, n: creatorName, at: now.toISOString() },
          },
        };
  });
  if (problem) {
    return { ok: false, error: problem };
  }
  // The creator's own page lists their codes
  await saveCreator(client, creatorId, totals =>
    totals.codes.includes(name) ? null : { codes: [...totals.codes, name] }
  );
  return { ok: true, code: name, name: creatorName };
};

/**
 * Take a code away. Orders already paid with it keep their credit: the creator and the amount
 * were noted on each order when it was paid.
 *
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
const removeCode = async ({ client, keeper, code }) => {
  if (!client || !keeper) {
    return { ok: false, error: 'setup-needed' };
  }
  const name = core.normalizeCode(code);
  let creatorId = null;
  await keeper.update(CODES_KEY, saved => {
    const codes = codesIn(saved);
    if (!codes[name]) {
      return undefined;
    }
    creatorId = codes[name].u;
    const { [name]: gone, ...rest } = codes;
    return { ...(saved || {}), codes: rest };
  });
  if (creatorId) {
    await saveCreator(client, creatorId, totals =>
      totals.codes.includes(name) ? { codes: totals.codes.filter(c => c !== name) } : null
    );
  }
  return { ok: true };
};

module.exports = {
  CODES_KEY,
  CREATOR_KEY,
  isUuid,
  readCodes,
  findCode,
  creatorTotals,
  saveCreator,
  copyTotals,
  listCodes,
  createCode,
  removeCode,
};
