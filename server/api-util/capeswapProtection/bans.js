/**
 * CapeSwap protection suite, Phase 4.1: bans that follow the person (PROTECT_BAN_GRAPH).
 *
 * An admin bans an account for a swapped return, a counterfeit or false bank disputes (a claim
 * decided "swapped or damaged: deny and ban" does it by itself). Then:
 *
 *   - keyed hashes of its shipping, ship-from and saved addresses (as typed and as USPS writes
 *     them), phones, email, cards and payout bank go on the list of the anti-scam layer
 *     (capeswapAntiScam/identifiers.js), which every checkout, payment, shipment and new
 *     listing is compared with. Nothing is kept in plain text.
 *   - its cards, email and connections go on Stripe Radar's block lists (radar.js)
 *   - its live listings are closed, and wait in the listing review
 *   - who was banned, why and by whom is kept in private storage, for the admin page
 *
 * A match never says why to the person: "this account is under review", and an admin sees it. An
 * admin can lift a ban, or let one account through that only shares something with a banned one.
 *
 * Sharetribe has no way for a server to ban an account: that button is in Console. New accounts
 * are made between the browser and Sharetribe, so a match at signup can't be stopped either; it
 * is noted for the admins, and the account is stopped at its first listing or checkout.
 *
 * TODO: Check with lawyer (privacy policy and terms).
 */
const suite = require('../../../src/config/configProtectionSuite');
const labelsCore = require('../../../src/util/capeswapLabelsCore');
const { addressBookOf, shippingDetailsOf } = require('../../../src/util/capeswapAddressBookCore');
const { protectionHoldOf } = require('../../../src/util/capeswapProtectionCore');
const storage = require('../capeswapFirsts/privateStorage');
const { idOf } = require('../capeswapFirsts/integration');
const { fetchBuyerOrders } = require('../capeswapNew12/buyerPause');
const reviewStore = require('../capeswapReview/reviewStore');
const { hashSecretOf } = require('../capeswapAntiScam/switches');
const identifiers = require('../capeswapAntiScam/identifiers');
const { withStandardAddresses } = require('./standardAddress');
const { isProtectionOn } = require('./settings');
const radar = require('./radar');

const B = suite.bans;
const BY_CLAIM = 'claim';
const SELLER_CACHE_MS = 10 * 60 * 1000;

const isOn = (env = process.env) => isProtectionOn('banGraph', env);

const log = entry => {
  // What happened only. Never a person, an address, a phone, a card or a bank.
  console.log(`[capeswap-bans] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

// ------------------------------------------------------------------ who is banned

let queue = Promise.resolve();
const readBans = async ({ env = process.env, transport } = {}) => {
  const saved = await storage.getPrivateJson(identifiers.fileOf(B.fileName, env), {
    env,
    transport,
  });
  return Array.isArray(saved?.bans) ? saved.bans : [];
};
const changeBans = (change, { env, transport }) => {
  const run = async () => {
    const next = change(await readBans({ env, transport }));
    await storage.putPrivateJson(
      identifiers.fileOf(B.fileName, env),
      { v: 1, bans: next.slice(-B.maxBans) },
      { env, transport }
    );
    return next;
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
};

const isOpen = ban => !!ban && !ban.liftedAt;

// ------------------------------------------------------------------ what an account has

const readUser = async (client, userId) => {
  const shown = await client.get('users/show', { id: userId, include: 'stripeAccount' });
  const user = shown?.data || null;
  const account = (shown?.included || []).find(i => i?.type === 'stripeAccount');
  return { user, stripeAccountId: account?.attributes?.stripeAccountId || null };
};

/**
 * What an account says about itself, in memory only: email, phones, ship-from and saved
 * addresses, payout bank.
 */
const accountIdentifiersOf = async ({ client, userId, env, stripe }) => {
  const { user, stripeAccountId } = await readUser(client, userId);
  const { email, profile = {} } = user?.attributes || {};
  const from = labelsCore.shipFromOf(profile.privateData);
  const book = addressBookOf(profile.privateData).map(shippingDetailsOf);
  return {
    emails: [email].filter(Boolean),
    phones: [
      profile.protectedData?.phoneNumber,
      from?.phone,
      ...book.map(d => d?.phoneNumber),
    ].filter(Boolean),
    addresses: [
      ...(from
        ? [
            {
              line1: from.street1,
              line2: from.street2,
              city: from.city,
              state: from.state,
              postalCode: from.zip,
            },
          ]
        : []),
      ...book.map(d => d?.address).filter(Boolean),
    ],
    banks: await radar.bankFingerprintsOf({ stripeAccountId, env, transport: stripe }),
  };
};

/**
 * The connections an account bought from, from the order vault (nothing without the vault).
 */
const connectionsOf = async (txs, { env, transport }) => {
  // Read here: the vault reads orders, which reads this file
  const { headOf, readVault } = require('./vault');
  const ips = [];
  for (const tx of txs) {
    try {
      if (headOf(tx.attributes?.metadata).n > 0) {
        const { entries } = await readVault({
          transactionId: idOf(tx.id),
          metadata: tx.attributes.metadata,
          env,
          transport,
        });
        ips.push(entries.find(e => e.kind === 'start')?.data?.connection?.ip);
      }
    } catch (e) {
      log({ event: 'connection-read-failed', status: e?.status || null });
    }
  }
  return ips.filter(Boolean);
};

const unique = (list, keyOf = v => v) => [...new Map(list.map(v => [keyOf(v), v])).values()];

// On a listing, where anyone could read it: nothing about a ban. What matched is noted in
// private storage and shown on the admin page.
const LISTING_FLAG = {
  kind: 'account-check',
  reason: "The seller's account needs a look. What was found is further down the admin page.",
};

/**
 * Closes a banned account's live listings. Answers how many. A listing that is closed only until
 * its seller adds something (listingGuard.js) counts too: it would open by itself.
 */
const closeListings = async ({ client, userId }) => {
  const found = await client.get('listings/query', {
    authorId: userId,
    states: 'published,pendingApproval,closed',
    perPage: 100,
  });
  const live = (found?.data || []).filter(
    l => l.attributes?.state !== 'closed' || !!protectionHoldOf(l.attributes?.metadata)?.closed
  );
  let closed = 0;
  for (const listing of live) {
    const listingId = idOf(listing.id);
    await reviewStore.flagListing({ client, listingId, flag: LISTING_FLAG, close: true });
    closed += 1;
  }
  return closed;
};

// ------------------------------------------------------------------ ban and lift

/**
 * Bans an account and remembers it. Safe to run again: what is new since is added.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {string} params.userId
 * @param {string} params.reason one of configProtectionSuite.bans.reasons
 * @param {string} params.by the admin's id, or 'claim'
 * @param {string?} params.note the admin's own words
 * @param {Object?} params.stripe, params.labels, params.transport (tests)
 * @returns {Promise<{ ban: Object }|{ problem: 'off'|'reason'|'not-found' }>}
 */
const banAccount = async ({
  client,
  userId,
  reason,
  by,
  note = '',
  env = process.env,
  transport,
  stripe,
  labels,
  now = new Date(),
}) => {
  if (!isOn(env)) {
    return { problem: 'off' };
  }
  if (!B.reasons.includes(reason)) {
    return { problem: 'reason' };
  }
  const own = await accountIdentifiersOf({ client, userId, env, stripe }).catch(e => {
    if (e?.status === 404) {
      return null;
    }
    throw e;
  });
  if (!own) {
    return { problem: 'not-found' };
  }
  const { txs } = await fetchBuyerOrders(client, userId);
  const newest = [...txs]
    .sort((a, b) =>
      `${b?.attributes?.createdAt || ''}`.localeCompare(`${a?.attributes?.createdAt || ''}`)
    )
    .slice(0, B.maxOrders);
  const paid = await identifiers.rawIdentifiersOfOrders(txs, { env, transport: stripe });
  const raw = {
    emails: own.emails,
    phones: [...own.phones, ...paid.phones],
    addresses: await withStandardAddresses(
      unique([...own.addresses, ...paid.addresses], a => JSON.stringify(a)).slice(0, B.maxOrders),
      { env, transport: labels }
    ),
    fingerprints: paid.fingerprints,
    banks: own.banks,
  };
  const day = now.toISOString().slice(0, 10);
  const hashed = identifiers.hashedIdentifiers(raw, hashSecretOf(env));
  const kinds = hashed.reduce((all, h) => ({ ...all, [h.kind]: (all[h.kind] || 0) + 1 }), {});

  await identifiers.updateList(
    list => {
      const { [userId]: dropped, ...cleared } = list.cleared;
      const others = list.entries.filter(e => !(e.s === identifiers.BAN && e.b === userId));
      const mine = hashed.map(({ kind, hash }) => ({
        k: kind,
        h: hash,
        b: userId,
        t: day,
        w: reason,
        s: identifiers.BAN,
      }));
      return { entries: [...others, ...mine], cleared };
    },
    { env, transport }
  );

  const pushed = await radar.block({
    values: {
      card: paid.fingerprints,
      email: own.emails,
      ip: await connectionsOf(newest, { env, transport }),
    },
    env,
    transport: stripe,
  });
  const listings = await closeListings({ client, userId });
  const at = now.toISOString();
  let ban = null;
  await changeBans(
    bans => {
      const before = bans.find(b => b.userId === userId && isOpen(b));
      ban = {
        userId,
        reason,
        by,
        note: `${note || ''}`.trim().slice(0, 500),
        at: before?.at || at,
        updatedAt: at,
        kinds,
        listings,
        radar: {
          done: pushed.done,
          reason: pushed.reason,
          counts: pushed.counts,
          items: unique([...(before?.radar?.items || []), ...pushed.items]),
        },
      };
      return [...bans.filter(b => b !== before), ban];
    },
    { env, transport }
  );
  sellerCache.clear();
  log({
    event: 'banned',
    reason,
    by: by === BY_CLAIM ? BY_CLAIM : 'admin',
    kinds,
    radar: pushed.done,
  });
  return { ban };
};

/**
 * Lifts a ban: its hashes are forgotten and Stripe's lists are cleaned.
 *
 * @returns {Promise<{ lifted: boolean, radarLeft: number }>} radarLeft: still on Stripe's lists
 */
const liftBan = async ({ userId, env = process.env, transport, stripe, now = new Date() }) => {
  const ban = (await readBans({ env, transport })).find(b => b.userId === userId && isOpen(b));
  if (!ban) {
    return { lifted: false, radarLeft: 0 };
  }
  await identifiers.updateList(
    list => ({ entries: list.entries.filter(e => !(e.s === identifiers.BAN && e.b === userId)) }),
    { env, transport }
  );
  const left = await radar.unblock({ items: ban.radar?.items, env, transport: stripe });
  await changeBans(
    bans =>
      bans.map(b =>
        b.userId === userId && isOpen(b)
          ? { ...b, liftedAt: now.toISOString(), radar: { ...b.radar, items: left } }
          : b
      ),
    { env, transport }
  );
  sellerCache.clear();
  log({ event: 'lifted', radarLeft: left.length });
  return { lifted: true, radarLeft: left.length };
};

/**
 * Lets one account through although something matches a banned one, or takes that back.
 */
const clearAccount = async ({ userId, clear, env = process.env, transport, now = new Date() }) => {
  await identifiers.updateList(
    list => {
      const { [userId]: dropped, ...rest } = list.cleared;
      return {
        entries: list.entries,
        cleared: clear ? { ...rest, [userId]: now.toISOString().slice(0, 10) } : rest,
      };
    },
    { env, transport }
  );
  sellerCache.clear();
  log({ event: clear ? 'let-through' : 'let-through-ended' });
};

// A claim decided "swapped or damaged: deny and ban". Never throws, never awaited.
const banAfterClaim = async ({ client, userId, env = process.env, ...rest }) => {
  if (!isOn(env)) {
    return null;
  }
  try {
    return await banAccount({
      client,
      userId,
      reason: 'swap-fraud',
      by: BY_CLAIM,
      env,
      ...rest,
    });
  } catch (e) {
    log({ event: 'ban-after-claim-failed', status: e?.status || null });
    return null;
  }
};

// The buyer's pause was lifted: so is the ban their claim made, but not one an admin made
const liftAfterClaim = async ({ userId, env = process.env, transport, stripe }) => {
  if (!isOn(env)) {
    return null;
  }
  try {
    const ban = (await readBans({ env, transport })).find(b => b.userId === userId && isOpen(b));
    return ban?.by === BY_CLAIM ? await liftBan({ userId, env, transport, stripe }) : null;
  } catch (e) {
    log({ event: 'lift-after-claim-failed', status: e?.status || null });
    return null;
  }
};

// ------------------------------------------------------------------ sellers and new accounts

const sellerCache = new Map(); // seller id => { at, kinds }

/**
 * Does the seller of a listing match a banned account? Never throws (a listing is never held
 * because storage or Stripe is down).
 *
 * @returns {Promise<{ sellerId: string, kinds: string[], flag: Object }|null>} flag: the listing's
 *   review flag
 */
const sellerMatchOf = async ({
  client,
  listingId,
  env = process.env,
  transport,
  stripe,
  labels,
  now = Date.now(),
}) => {
  if (!isOn(env)) {
    return null;
  }
  try {
    const shown = await client.get('listings/show', { id: listingId, include: 'author' });
    const sellerId = idOf(shown?.data?.relationships?.author?.data?.id);
    if (!sellerId) {
      return null;
    }
    const before = sellerCache.get(sellerId);
    let kinds = before && now - before.at < SELLER_CACHE_MS ? before.kinds : null;
    if (!kinds) {
      const raw = await accountIdentifiersOf({ client, userId: sellerId, env, stripe });
      kinds = await identifiers.matchingKinds(
        { ...raw, userId: sellerId },
        { env, transport, labels }
      );
      sellerCache.set(sellerId, { at: now, kinds });
    }
    if (!kinds.length) {
      return null;
    }
    await identifiers.flagForReview(
      { buyerId: sellerId, listingId, kinds, stage: 'listing' },
      { env, transport }
    );
    return { sellerId, kinds, flag: LISTING_FLAG };
  } catch (e) {
    log({ event: 'seller-check-failed', status: e?.status || null });
    return null;
  }
};

/**
 * New accounts, from Sharetribe's events: a match is noted for the admins.
 *
 * @returns {{ name, eventTypes, handle }} a handler for the event watcher
 */
const createSignupHandler = ({ env = process.env, transport, labels } = {}) => ({
  name: 'capeswap-bans',
  eventTypes: ['user/created'],
  handle: async events => {
    let matched = 0;
    for (const event of events) {
      const user = event?.attributes?.resource;
      const userId = idOf(user?.id) || idOf(event?.attributes?.resourceId);
      const { email, profile } = user?.attributes || {};
      const kinds = await identifiers.matchingKinds(
        { emails: [email], phones: [profile?.protectedData?.phoneNumber], userId },
        { env, transport, labels }
      );
      if (kinds.length) {
        matched += 1;
        await identifiers.flagForReview(
          { buyerId: userId, kinds, stage: 'signup' },
          { env, transport }
        );
      }
    }
    if (matched) {
      log({ event: 'signup-matched', matched });
    }
    return {};
  },
});

// Tests only
const clearForTests = () => {
  sellerCache.clear();
  queue = Promise.resolve();
};

module.exports = {
  isOn,
  banAccount,
  liftBan,
  clearAccount,
  banAfterClaim,
  liftAfterClaim,
  readBans,
  isOpen,
  sellerMatchOf,
  createSignupHandler,
  clearForTests,
};
