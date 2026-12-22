/**
 * CapeSwap anti-scam layer 3 (ANTI_SCAM_BURNER_BLOCK): a buyer banned for return fraud, or for
 * reaching the failed-deal limit, can't buy again from a new account with the same card, the
 * same shipping address or the same phone.
 *
 * What is kept: a keyed hash (HMAC-SHA256 with ANTI_SCAM_HASH_SECRET) of each identifier,
 * written one way only first (src/util/capeswapAntiScamCore.js). Never a card number (Stripe
 * gives only its card fingerprint, and that is hashed again), never an address or a phone in
 * plain text. Without the secret a hash can't be matched to anything.
 *
 * Where: one JSON file in private storage (R2), read and written by this server only.
 *   { v: 1, entries: [{ k: 'card'|'address'|'phone', h, b: banned buyer's id, t: day, w: why }],
 *     cleared: { <account id>: day } }
 * Checkouts stopped by a match are kept in a second file for admins to review.
 *
 * Protection suite 4.1 (PROTECT_BAN_GRAPH) uses the same list for accounts an admin banned
 * (capeswapProtection/bans.js): their entries say s: 'ban', can also be an email or a payout
 * bank, stay when a buyer's pause ends, and count only while that switch is on. "cleared" are
 * accounts an admin looked at and let through although something matches (a roommate, say).
 *
 * TODO: Check with lawyer (privacy policy and terms: keeping hashed identifiers of banned
 * buyers and sellers to stop repeat fraud).
 */
const crypto = require('crypto');
const config = require('../../../src/config/configAntiScam');
const core = require('../../../src/util/capeswapAntiScamCore');
const storage = require('../capeswapFirsts/privateStorage');
const { idOf } = require('../capeswapFirsts/integration');
const pauseCore = require('../../../src/util/capeswapBuyerPauseCore');
const { fetchBuyerOrders } = require('../capeswapNew12/buyerPause');
const { isLayerOn, hashSecretOf, paymentsKeyOf } = require('./switches');
const { isProtectionOn } = require('../capeswapProtection/settings');
const { withStandardAddresses } = require('../capeswapProtection/standardAddress');
const stripe = require('./stripe');

const B = config.burner;
const KINDS = B.kinds;
// Stripe calls for one banned buyer's cards (their newest orders)
const MAX_CARD_LOOKUPS = 10;
const CACHE_MS = 30 * 1000;
const BAN = 'ban';

const isBanGraphOn = env => isProtectionOn('banGraph', env);
// Is anything compared at all?
const isMatchingOn = env => isLayerOn('burnerBlock', env) || isBanGraphOn(env);
// The entries that count right now: each switch has its own
const counts = env => {
  const burner = isLayerOn('burnerBlock', env);
  const bans = isBanGraphOn(env);
  return e => (e.s === BAN ? bans : burner);
};

const log = entry => {
  // What happened only. Never a person, an address, a phone or a card.
  console.log(`[capeswap-anti-scam] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const hashOf = (kind, value, secret) =>
  crypto
    .createHmac('sha256', secret)
    .update(`${kind}:${value}`)
    .digest('hex')
    .slice(0, 40);

/**
 * The hashes of some identifiers, written one way first. Unusable values are skipped.
 *
 * @param {{ fingerprints?: string[], addresses?: Object[], phones?: string[], emails?: string[],
 *   banks?: string[] }} raw banks: Stripe's fingerprints of payout bank accounts
 * @param {string} secret
 * @returns {Array<{ kind: string, hash: string }>} no two the same
 */
const hashedIdentifiers = (
  { fingerprints = [], addresses = [], phones = [], emails = [], banks = [] },
  secret
) => {
  const found = [
    ...fingerprints.map(f => ['card', core.cleanFingerprint(f)]),
    ...addresses.map(a => ['address', core.normalizedAddressOf(a)]),
    ...phones.map(p => ['phone', core.normalizedPhoneOf(p)]),
    ...emails.map(e => ['email', core.normalizedEmailOf(e)]),
    ...banks.map(b => ['bank', core.cleanFingerprint(b)]),
  ].filter(([, value]) => !!value);
  const seen = new Set();
  return found
    .map(([kind, value]) => ({ kind, hash: hashOf(kind, value, secret) }))
    .filter(({ kind, hash }) => {
      const key = `${kind}:${hash}`;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
};

// ------------------------------------------------------------------ the list

// Each site keeps its own files, named after its own hash secret: staging and production never
// read each other's list, even if they share a storage bucket (a list is useless with another
// site's secret anyway).
const fileOf = (name, env) =>
  `${name}-${crypto
    .createHash('sha256')
    .update(`capeswap-anti-scam-file:${hashSecretOf(env) || ''}`)
    .digest('hex')
    .slice(0, 12)}`;

const cleanList = saved => ({
  v: 1,
  entries: (Array.isArray(saved?.entries) ? saved.entries : []).filter(
    e => e && KINDS.includes(e.k) && typeof e.h === 'string' && e.h.length >= 16
  ),
  cleared: saved?.cleared && typeof saved.cleared === 'object' ? saved.cleared : {},
});

let cache = null; // { at, list }
let queue = Promise.resolve();

const readList = async ({ env = process.env, fresh = false, transport } = {}) => {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) {
    return cache.list;
  }
  const list = cleanList(await storage.getPrivateJson(fileOf(B.listName, env), { env, transport }));
  cache = { at: Date.now(), list };
  return list;
};

/**
 * Changes the list, one change at a time (this site runs one server).
 */
const updateList = (change, { env = process.env, transport } = {}) => {
  const run = async () => {
    const current = await readList({ env, fresh: true, transport });
    const next = change(current);
    if (!next) {
      return current;
    }
    const kept = {
      v: 1,
      entries: next.entries.slice(-B.maxEntries),
      cleared: next.cleared || current.cleared,
    };
    await storage.putPrivateJson(fileOf(B.listName, env), kept, { env, transport });
    cache = { at: Date.now(), list: kept };
    return kept;
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
};

// ------------------------------------------------------------------ what an order says

const paymentIntentIdOf = tx =>
  tx?.attributes?.protectedData?.stripePaymentIntents?.default?.stripePaymentIntentId || null;

const shippingOf = tx => tx?.attributes?.protectedData?.shippingDetails || null;

/**
 * The raw identifiers on some orders: shipping addresses and phones, and (with the payments
 * key) the fingerprints of the cards that paid. Kept in memory only, to be hashed.
 */
const rawIdentifiersOfOrders = async (txs, { env = process.env, transport } = {}) => {
  const addresses = [];
  const phones = [];
  const fingerprints = [];
  txs.forEach(tx => {
    const details = shippingOf(tx);
    if (details?.address) {
      addresses.push(details.address);
    }
    if (details?.phoneNumber) {
      phones.push(details.phoneNumber);
    }
  });
  const key = paymentsKeyOf(env);
  if (key) {
    const ids = [...new Set(txs.map(paymentIntentIdOf).filter(Boolean))].slice(0, MAX_CARD_LOOKUPS);
    for (const paymentIntentId of ids) {
      try {
        const { fingerprint } = await stripe.cardFingerprintOfPaymentIntent({
          key,
          paymentIntentId,
          transport,
        });
        if (fingerprint) {
          fingerprints.push(fingerprint);
        }
      } catch (e) {
        log({ event: 'card-read-failed', status: e?.status || null });
      }
    }
  }
  return { addresses, phones, fingerprints };
};

// ------------------------------------------------------------------ when a buyer is banned

/**
 * Remembers a banned buyer's identifiers: the addresses and phones of their orders, their
 * account phone, and the cards they paid with. Never throws (a ban must not fail because of
 * this); answers how many new hashes were added.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {string} params.buyerId
 * @param {string} params.why 'deny-swap' (return fraud) or 'failed-deal-limit'
 * @returns {Promise<number>}
 */
const recordBannedBuyer = async ({ client, buyerId, why, env = process.env, transport }) => {
  if (!isLayerOn('burnerBlock', env) || !client || !buyerId) {
    return 0;
  }
  try {
    const secret = hashSecretOf(env);
    const { txs } = await fetchBuyerOrders(client, buyerId);
    // Newest first, so the card lookups read the newest payments
    const sorted = [...txs].sort((a, b) =>
      `${b?.attributes?.createdAt || ''}`.localeCompare(`${a?.attributes?.createdAt || ''}`)
    );
    const raw = await rawIdentifiersOfOrders(sorted, { env, transport });
    try {
      const user = await client.get('users/show', { id: buyerId });
      const accountPhone = user?.data?.attributes?.profile?.protectedData?.phoneNumber;
      if (accountPhone) {
        raw.phones.push(accountPhone);
      }
    } catch (e) {
      log({ event: 'account-read-failed', status: e?.status || null });
    }
    const hashed = hashedIdentifiers(raw, secret);
    const day = new Date().toISOString().slice(0, 10);
    let added = 0;
    await updateList(
      list => {
        const have = new Set(
          list.entries.filter(e => e.s !== BAN).map(e => `${e.k}:${e.h}:${e.b}`)
        );
        const fresh = hashed
          .filter(({ kind, hash }) => !have.has(`${kind}:${hash}:${buyerId}`))
          .map(({ kind, hash }) => ({ k: kind, h: hash, b: buyerId, t: day, w: why }));
        added = fresh.length;
        return fresh.length ? { entries: [...list.entries, ...fresh] } : null;
      },
      { env, transport }
    );
    log({
      event: 'banned-buyer-recorded',
      why,
      added,
      kinds: [...new Set(hashed.map(h => h.kind))],
    });
    return added;
  } catch (e) {
    log({
      event: 'record-failed',
      why,
      status: e?.status || null,
      message: `${e?.message || ''}`.slice(0, 40),
    });
    return 0;
  }
};

/**
 * Forgets one buyer's identifiers (an admin lifted their ban). Never throws.
 *
 * @returns {Promise<number>} how many were removed
 */
const forgetBuyer = async ({ buyerId, env = process.env, transport }) => {
  if (!isLayerOn('burnerBlock', env) || !buyerId) {
    return 0;
  }
  try {
    let removed = 0;
    await updateList(
      list => {
        // (what an admin's ban remembered stays until an admin lifts the ban)
        const kept = list.entries.filter(e => e.b !== buyerId || e.s === BAN);
        removed = list.entries.length - kept.length;
        return removed ? { entries: kept } : null;
      },
      { env, transport }
    );
    log({ event: 'buyer-forgotten', removed });
    return removed;
  } catch (e) {
    log({ event: 'forget-failed', status: e?.status || null });
    return 0;
  }
};

/**
 * Keeps the list in step with one buyer's pause, after a mark, an undo or a lift: a buyer
 * banned (a swapped return) or at the failed-deal limit (until they contact CapeSwap) is on the
 * list; anyone else is taken off it. Never throws.
 *
 * @param {Object} params
 * @param {Object} params.client
 * @param {string} params.buyerId
 * @param {Object?} params.written { [transactionId]: note } just written (the read that follows
 *   a write may not show it yet)
 * @returns {Promise<'recorded'|'forgotten'|'none'>}
 */
const syncBuyer = async ({ client, buyerId, written = {}, env = process.env, transport }) => {
  if (!isLayerOn('burnerBlock', env) || !client || !buyerId) {
    return 'none';
  }
  try {
    const { txs } = await fetchBuyerOrders(client, buyerId);
    const notes = pauseCore.notesOfOrders(
      txs.map(tx => {
        const id = idOf(tx?.id);
        return written[id]
          ? {
              ...tx,
              attributes: {
                ...tx.attributes,
                metadata: {
                  ...(tx.attributes?.metadata || {}),
                  [pauseCore.FAULT_KEY]: written[id],
                },
              },
            }
          : tx;
      })
    );
    const state = pauseCore.pauseStateOf(notes);
    if (state.state === pauseCore.STATE_UNTIL_CONTACT) {
      await recordBannedBuyer({
        client,
        buyerId,
        why: state.banned ? 'return-fraud' : 'failed-deal-limit',
        env,
        transport,
      });
      return 'recorded';
    }
    const removed = await forgetBuyer({ buyerId, env, transport });
    return removed ? 'forgotten' : 'none';
  } catch (e) {
    log({ event: 'sync-failed', status: e?.status || null });
    return 'none';
  }
};

// ------------------------------------------------------------------ checks

/**
 * Which kinds of identifier match the list: e.g. ['address', 'card'], or 'account' when the
 * person's own account was banned by an admin. [] when none, and when the layer is off or the
 * list can't be read (a checkout is never stopped because storage is down; that is logged).
 *
 * @param {Object} raw as hashedIdentifiers, and userId: whose they are
 */
const matchingKinds = async (raw, { env = process.env, transport, labels } = {}) => {
  if (!isMatchingOn(env)) {
    return [];
  }
  try {
    const list = await readList({ env, transport });
    const entries = list.entries.filter(counts(env));
    const { userId } = raw;
    if (userId && entries.some(e => e.s === BAN && e.b === userId)) {
      return ['account'];
    }
    // Nobody to compare with, or an admin let this account through
    if (!entries.length || (userId && list.cleared[userId])) {
      return [];
    }
    const listed = new Set(entries.map(e => `${e.k}:${e.h}`));
    const kindsOf = some => [
      ...new Set(
        hashedIdentifiers(some, hashSecretOf(env))
          .filter(h => listed.has(`${h.kind}:${h.hash}`))
          .map(h => h.kind)
      ),
    ];
    const found = kindsOf(raw);
    // Protection suite 4.1: the address once more, as USPS writes it
    if (!found.length && isBanGraphOn(env) && entries.some(e => e.k === 'address')) {
      const addresses = await withStandardAddresses(raw.addresses, { env, transport: labels });
      return kindsOf({ addresses });
    }
    return found;
  } catch (e) {
    log({
      event: 'check-failed',
      status: e?.status || null,
      message: `${e?.message || ''}`.slice(0, 40),
    });
    return [];
  }
};

/**
 * The fingerprint of a saved card the buyer picked (pm_...), or null.
 */
const fingerprintOfPaymentMethod = async (
  paymentMethodId,
  { env = process.env, transport } = {}
) => {
  const key = paymentsKeyOf(env);
  if (!key || !paymentMethodId) {
    return null;
  }
  try {
    return await stripe.cardFingerprintOfPaymentMethod({ key, paymentMethodId, transport });
  } catch (e) {
    log({ event: 'card-read-failed', status: e?.status || null });
    return null;
  }
};

/**
 * Does one order's address, phone or card match a banned buyer's? For the payment check before
 * the order is confirmed, and before a seller ships.
 *
 * @returns {Promise<string[]>} the kinds that match
 */
const orderMatches = async (tx, { env = process.env, transport } = {}) => {
  if (!isMatchingOn(env) || !tx) {
    return [];
  }
  const raw = await rawIdentifiersOfOrders([tx], { env, transport });
  const userId = idOf(tx.relationships?.customer?.data?.id);
  return matchingKinds({ ...raw, userId }, { env, transport });
};

// ------------------------------------------------------------------ the review list

/**
 * Keeps a stopped checkout (or a stopped shipment) for admins to review. Never throws.
 *
 * @param {{ buyerId, transactionId?, listingId?, kinds: string[], stage: 'checkout'|'payment'|
 *   'ship'|'signup'|'autopay' }} entry
 */
const flagForReview = async (entry, { env = process.env, transport } = {}) => {
  try {
    const run = async () => {
      const saved = await storage.getPrivateJson(fileOf(B.reviewName, env), { env, transport });
      const reviews = Array.isArray(saved?.reviews) ? saved.reviews : [];
      const next = [
        ...reviews,
        {
          at: new Date().toISOString(),
          buyerId: entry.buyerId || null,
          transactionId: entry.transactionId || null,
          listingId: entry.listingId || null,
          kinds: entry.kinds || [],
          stage: entry.stage,
        },
      ].slice(-B.maxReviews);
      await storage.putPrivateJson(
        fileOf(B.reviewName, env),
        { v: 1, reviews: next },
        {
          env,
          transport,
        }
      );
    };
    const result = queue.then(run, run);
    queue = result.catch(() => undefined);
    await result;
    log({ event: 'flagged-for-review', stage: entry.stage, kinds: entry.kinds });
  } catch (e) {
    log({ event: 'flag-failed', status: e?.status || null });
  }
};

/**
 * The stopped checkouts, newest first (admins).
 */
const readReviews = async ({ env = process.env, transport } = {}) => {
  const saved = await storage.getPrivateJson(fileOf(B.reviewName, env), { env, transport });
  const reviews = Array.isArray(saved?.reviews) ? saved.reviews : [];
  return [...reviews].reverse();
};

/**
 * How many hashes the list holds, by kind (admins; no hash is ever sent out).
 */
const listCounts = async ({ env = process.env, transport } = {}) => {
  const list = await readList({ env, fresh: true, transport });
  return {
    total: list.entries.length,
    buyers: new Set(list.entries.map(e => e.b)).size,
    ...KINDS.reduce((all, k) => ({ ...all, [k]: list.entries.filter(e => e.k === k).length }), {}),
  };
};

// Tests only
const clearForTests = () => {
  cache = null;
  queue = Promise.resolve();
};

module.exports = {
  BAN,
  isMatchingOn,
  fileOf,
  readList,
  updateList,
  rawIdentifiersOfOrders,
  hashOf,
  hashedIdentifiers,
  recordBannedBuyer,
  forgetBuyer,
  syncBuyer,
  matchingKinds,
  fingerprintOfPaymentMethod,
  orderMatches,
  flagForReview,
  readReviews,
  listCounts,
  paymentIntentIdOf,
  idOf,
  clearForTests,
  log,
};
