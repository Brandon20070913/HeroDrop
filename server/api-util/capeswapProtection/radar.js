/**
 * CapeSwap protection suite, Phase 4.1: Stripe Radar's block lists, and the fingerprint of a
 * seller's payout bank. Plain HTTPS with a restricted key (PROTECT_RADAR_STRIPE_KEY: "write" on
 * Radar value lists, "read" on Connect accounts). The key is only put in the request header.
 *
 * Stripe then refuses the card, email address or connection itself, before CapeSwap sees the
 * payment. A list is looked up by its name, or else by what it holds, and is never made here:
 * an account without block lists (they come with Radar's paid plans) answers 'no-list'.
 */
const suite = require('../../../src/config/configProtectionSuite');

const STRIPE_API = 'https://api.stripe.com/v1/';
const STRIPE_VERSION = '2024-06-20';
const ACCOUNT_ID = /^acct_[A-Za-z0-9]{8,64}$/;
const ITEM_ID = /^rsli_[A-Za-z0-9]{6,64}$/;

// What CapeSwap can put on a list: the list's usual name, and what it holds
const LISTS = {
  card: { alias: 'card_fingerprint_blocklist', type: 'card_fingerprint' },
  email: { alias: 'email_blocklist', type: 'email' },
  ip: { alias: 'client_ip_address_blocklist', type: 'ip_address' },
};

const keyOf = (env = process.env) => {
  const key = `${env[suite.bans.radarKeySetting] || ''}`.trim();
  return /^(rk|sk)_(test|live)_/.test(key) ? key : null;
};

const defaultTransport = (url, options) => fetch(url, options);

const call = async ({ key, method = 'GET', path, form = null, transport = defaultTransport }) => {
  const res = await transport(`${STRIPE_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      'Stripe-Version': STRIPE_VERSION,
      ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    ...(form ? { body: new URLSearchParams(form).toString() } : {}),
  });
  if (!res.ok) {
    throw Object.assign(new Error(`Stripe answered ${res.status}`), { status: res.status });
  }
  return res.json();
};

const blockListsOf = async ({ key, transport }) => {
  const answer = await call({ key, path: 'radar/value_lists?limit=100', transport });
  const lists = Array.isArray(answer?.data) ? answer.data : [];
  return Object.keys(LISTS).reduce((all, kind) => {
    const { alias, type } = LISTS[kind];
    const found =
      lists.find(l => l.alias === alias) ||
      lists.find(l => l.item_type === type && /block/i.test(`${l.alias} ${l.name}`));
    return found ? { ...all, [kind]: found.id } : all;
  }, {});
};

const addItem = async ({ key, listId, value, transport }) => {
  try {
    const item = await call({
      key,
      method: 'POST',
      path: 'radar/value_list_items',
      form: { value_list: listId, value },
      transport,
    });
    return item?.id || null;
  } catch (e) {
    if (e.status !== 400) {
      throw e;
    }
    // On the list already: nothing to add, and not CapeSwap's to take off later
    const query = new URLSearchParams({ value_list: listId, value });
    const answer = await call({ key, path: `radar/value_list_items?${query}`, transport });
    if (answer?.data?.length) {
      return null;
    }
    throw e;
  }
};

/**
 * Puts values on Stripe's block lists.
 *
 * @param {Object} params { values: { card: [], email: [], ip: [] }, env, transport }
 * @returns {Promise<{ done: boolean, reason: string|null, counts: Object, items: string[],
 *   failed: number }>} items: the ids to take off again when the ban is lifted. Never throws.
 */
const block = async ({ values, env = process.env, transport }) => {
  const key = keyOf(env);
  const result = { done: false, reason: null, counts: {}, items: [], failed: 0 };
  if (!key) {
    return { ...result, reason: 'no-key' };
  }
  try {
    const lists = await blockListsOf({ key, transport });
    if (!Object.keys(lists).length) {
      return { ...result, reason: 'no-list' };
    }
    for (const kind of Object.keys(LISTS)) {
      for (const value of [...new Set(values[kind] || [])].filter(Boolean)) {
        if (!lists[kind]) {
          result.failed += 1;
          result.reason = 'no-list';
        } else {
          try {
            const id = await addItem({ key, listId: lists[kind], value, transport });
            result.counts[kind] = (result.counts[kind] || 0) + 1;
            if (id) {
              result.items.push(id);
            }
          } catch (e) {
            result.failed += 1;
            result.reason = e.status === 403 ? 'not-allowed' : 'failed';
          }
        }
      }
    }
    return { ...result, done: result.failed === 0 };
  } catch (e) {
    return { ...result, reason: e.status === 401 || e.status === 403 ? 'not-allowed' : 'failed' };
  }
};

/**
 * Takes items off again. Answers the ids that are still there. Never throws.
 */
const unblock = async ({ items = [], env = process.env, transport }) => {
  const key = keyOf(env);
  const left = [];
  for (const id of items.filter(i => ITEM_ID.test(i))) {
    try {
      if (!key) {
        throw new Error('no-key');
      }
      await call({ key, method: 'DELETE', path: `radar/value_list_items/${id}`, transport });
    } catch (e) {
      if (e.status !== 404) {
        left.push(id);
      }
    }
  }
  return left;
};

/**
 * The fingerprints of a seller's payout bank accounts: the same bank account always has the same
 * one. [] without the key. Never throws.
 */
const bankFingerprintsOf = async ({ stripeAccountId, env = process.env, transport }) => {
  const key = keyOf(env);
  if (!key || !ACCOUNT_ID.test(`${stripeAccountId}`)) {
    return [];
  }
  try {
    const answer = await call({
      key,
      path: `accounts/${stripeAccountId}/external_accounts?object=bank_account&limit=10`,
      transport,
    });
    return (answer?.data || []).map(b => b?.fingerprint).filter(f => typeof f === 'string');
  } catch (e) {
    return [];
  }
};

module.exports = { keyOf, block, unblock, bankFingerprintsOf };
