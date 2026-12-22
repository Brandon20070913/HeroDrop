/**
 * CapeSwap protection suite, Phase 2.1: the order vault (PROTECT_ORDER_VAULT).
 *
 * One record per paid order that can only grow. Each entry is its own small file in private
 * storage, written once (privateStorage.putVaultFile refuses a name that is taken) and tied to
 * the one before by its fingerprint, so a missing or changed entry shows:
 *
 *   { v: 1, tx, n: 3, prev: '<SHA-256 of entry 2>', at, kind, data }
 *
 *   start      the listing as it was when the buyer started paying (title, description, price,
 *              condition, edition and certificate numbers, photos, public questions), with the
 *              buyer's connection for a bank dispute
 *   payment    who paid what, where it ships, when the Terms were accepted
 *   photos     copies of the listing's photos, with their fingerprints
 *   steps      every step of the order with its time
 *   evidence   each part of the order's record when it changes: box, lot code and packing
 *              photos (copied), labels, tracking, weights, the claim and its video link, the
 *              return and the seller's inspection photos, a bank dispute
 *   message    every message about the order, before and after the purchase
 *
 * The order keeps only where the record stands (metadata "capeswapVault"):
 *   { n: 7, head: '<SHA-256 of entry 7>', seen: { <key>: <mark> }, steps: 4, msgAt: '...', ... }
 *
 * The first entry is written when the order starts (noteOrderStart). The rest follow from
 * Sharetribe's events, once a minute (createVaultHandler). Everything is safe to run twice.
 */
const suite = require('../../../src/config/configProtectionSuite');
const { PAID_STEPS } = require('../../../src/util/capeswapOffersCore');
const storage = require('../capeswapFirsts/privateStorage');
const { idOf } = require('../capeswapFirsts/integration');
const orders = require('../capeswapClaims/orders');
const { isProtectionOn } = require('./settings');
const snapshot = require('./orderSnapshot');
const { readStampCheck } = require('./stampChecks');

const KEY = suite.vault.key;
const MAX_ENTRIES = 9999;
const MAX_TAKEN = 25;
const PHOTO_MAX_BYTES = 12 * 1024 * 1024;
const PHOTO_TIMEOUT_MS = 15 * 1000;
const READ_AT_ONCE = 8;
const TEXT_MAX = 5000;

const log = entry => {
  // Counts and kinds only. Never an order's content or a person.
  console.log(`[capeswap-vault] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const entryKey = (transactionId, n) =>
  `order-vault/${transactionId}/${`${n}`.padStart(4, '0')}.json`;
const fileKey = (transactionId, sha, extension) =>
  `order-vault/${transactionId}/files/${sha}.${extension}`;
const paymentKey = paymentIntentId => `order-vault/payments/${paymentIntentId}.json`;

const headOf = metadata => {
  const saved = metadata?.[KEY];
  const whole = v => (Number.isInteger(v) && v >= 0 ? v : 0);
  return {
    n: whole(saved?.n),
    head: typeof saved?.head === 'string' ? saved.head : null,
    seen: saved?.seen && typeof saved.seen === 'object' ? { ...saved.seen } : {},
    steps: whole(saved?.steps),
    // The newest message in the vault
    msgAt: typeof saved?.msgAt === 'string' ? saved.msgAt : '',
    started: saved?.started === true,
    paid: saved?.paid === true,
  };
};

const EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
const TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' };

/**
 * Downloads one listing photo, or answers null.
 */
const downloadPhoto = async (url, { fetchPhoto = fetch } = {}) => {
  if (typeof url !== 'string' || !url.startsWith('https://')) {
    return null;
  }
  const res = await fetchPhoto(url, { signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
  if (!res.ok) {
    return null;
  }
  const type = `${res.headers?.get?.('content-type') || ''}`.split(';')[0].trim();
  const bytes = Buffer.from(await res.arrayBuffer());
  return EXTENSIONS[type] && bytes.length <= PHOTO_MAX_BYTES
    ? { bytes, extension: EXTENSIONS[type] }
    : null;
};

/**
 * One order's open vault. Entries are added in order; save() writes the head on the order.
 */
const openVault = ({ transactionId, metadata, env, transport, now }) => {
  const head = headOf(metadata);
  const before = JSON.stringify(head);
  const options = { env, transport };

  const add = async (kind, data, { mark = null, at } = {}) => {
    for (let tries = 0; tries <= MAX_TAKEN; tries += 1) {
      const n = head.n + 1;
      if (n > MAX_ENTRIES) {
        throw new Error('vault-full');
      }
      const body = JSON.stringify({
        v: 1,
        tx: transactionId,
        n,
        prev: head.head,
        at: at || new Date(now()).toISOString(),
        kind,
        ...(mark ? { mark } : {}),
        data,
      });
      const result = await storage.putVaultFile(entryKey(transactionId, n), body, options);
      if (result === 'created') {
        head.n = n;
        head.head = snapshot.sha256(body);
        return true;
      }
      // Written before (a crash before the head was saved): carry on after it
      const taken = await storage.readStoredBytes(entryKey(transactionId, n), options);
      if (!taken) {
        throw new Error('vault-busy');
      }
      head.n = n;
      head.head = snapshot.sha256(taken);
      const saved = JSON.parse(taken.toString('utf8'));
      if (saved.kind === kind && mark && saved.mark === mark) {
        return false;
      }
    }
    throw new Error('vault-busy');
  };

  /** Keeps a copy of a file under its own fingerprint. */
  const keepFile = async (bytes, extension) => {
    const sha = snapshot.sha256(bytes);
    const key = fileKey(transactionId, sha, extension);
    await storage.putVaultFile(key, bytes, { ...options, contentType: TYPES[extension] });
    return { sha256: sha, file: key, bytes: bytes.length };
  };

  const changed = () => JSON.stringify(head) !== before;
  return { head, add, keepFile, changed };
};

// One change at a time for each order (this site runs one server)
const queues = new Map();
const oneAtATime = (transactionId, work) => {
  const last = queues.get(transactionId) || Promise.resolve();
  const next = last.then(work, work);
  const settled = next
    .catch(() => null)
    .then(() => {
      if (queues.get(transactionId) === settled) {
        queues.delete(transactionId);
      }
    });
  queues.set(transactionId, settled);
  return next;
};

/**
 * Opens an order's vault, runs `work(vault, order)`, and saves the head, also when the work
 * failed halfway (what was written stays written).
 */
const withVault = (
  { client, transactionId, env = process.env, transport, now = () => Date.now() },
  work
) =>
  oneAtATime(transactionId, async () => {
    const order = await orders.loadOrder(client, transactionId);
    if (!order) {
      return null;
    }
    const metadata = orders.metadataOf(order.tx);
    const vault = openVault({ transactionId, metadata, env, transport, now });
    try {
      return await work(vault, order);
    } finally {
      if (vault.changed()) {
        await orders.writeMetadata(client, transactionId, { [KEY]: vault.head });
      }
    }
  });

const readListing = async (client, listingId) => {
  const shown = await client.get('listings/show', {
    id: listingId,
    include: 'images',
    'fields.image': `variants.${snapshot.PHOTO_VARIANT}`,
  });
  return shown?.data ? { listing: shown.data, included: shown.included || [] } : null;
};

const addStart = async ({ vault, order, client, connection = null, late = false, now }) => {
  const listingId = idOf(order.tx?.relationships?.listing?.data?.id);
  const found = listingId ? await readListing(client, listingId) : null;
  await vault.add(
    'start',
    {
      // late: read after the payment, because nothing was noted when the order started
      ...(late ? { late: true } : {}),
      readAt: new Date(now()).toISOString(),
      listing: found ? snapshot.listingSnapshotOf(found.listing, found.included) : null,
      ...(connection ? { connection } : {}),
    },
    { mark: 'start' }
  );
  vault.head.started = true;
  return found;
};

/**
 * The buyer's connection, for a bank dispute ("customer_purchase_ip"). Kept in the vault only.
 */
const connectionOf = req => {
  const ip = `${req?.ip || ''}`.replace(/^::ffff:/, '').slice(0, 45);
  const agent = `${req?.get?.('user-agent') || ''}`.slice(0, 300);
  return ip ? { ip, userAgent: agent } : null;
};

/**
 * When an order starts: the listing as the buyer sees it now. Called after the checkout got its
 * answer; never throws.
 *
 * @param {Object} params { client, transactionId, req }
 */
const noteOrderStart = async ({
  client,
  transactionId,
  req,
  env = process.env,
  transport,
  now = () => Date.now(),
}) => {
  if (!isProtectionOn('orderVault', env) || !client || !transactionId) {
    return false;
  }
  try {
    await withVault({ client, transactionId, env, transport, now }, async (vault, order) => {
      if (!vault.head.started) {
        await addStart({ vault, order, client, connection: connectionOf(req), now });
      }
    });
    log({ event: 'order-started' });
    return true;
  } catch (e) {
    // The payment step's event writes it a minute later
    log({
      event: 'start-failed',
      status: e?.status || null,
      message: `${e?.message}`.slice(0, 40),
    });
    return false;
  }
};

const addPayment = async ({ vault, order, client, env, transport, fetchPhoto, paidAt }) => {
  const record = snapshot.paymentRecordOf(order, paidAt);
  await vault.add('payment', record, { mark: 'payment' });
  // Which order a payment belongs to, for a bank dispute's notice
  if (record.paymentIntentId) {
    await storage.putVaultFile(
      paymentKey(record.paymentIntentId),
      JSON.stringify({ tx: idOf(order.tx.id) }),
      { env, transport }
    );
  }
  // Copies of the listing's photos. A photo that can't be read is noted, not retried forever.
  const listingId = idOf(order.tx?.relationships?.listing?.data?.id);
  const found = listingId ? await readListing(client, listingId) : null;
  const photos = found ? snapshot.listingSnapshotOf(found.listing, found.included).photos : [];
  const kept = [];
  for (const photo of photos) {
    let copy = null;
    try {
      const got = await downloadPhoto(photo.url, { fetchPhoto });
      copy = got ? await vault.keepFile(got.bytes, got.extension) : null;
    } catch (e) {
      if (`${e?.message}`.startsWith('storage-')) {
        throw e;
      }
    }
    kept.push({ ...photo, ...(copy || { missing: true }) });
  }
  await vault.add('photos', { listingId, photos: kept }, { mark: 'photos' });
  vault.head.paid = true;
};

const messageOf = message => ({
  id: idOf(message?.id),
  from: idOf(message?.relationships?.sender?.data?.id),
  text: `${message?.attributes?.content || ''}`.slice(0, TEXT_MAX),
  at: message?.attributes?.createdAt || '',
});

/**
 * This order's messages so far: also what was asked about the item before it was bought.
 */
const messagesOf = async (client, transactionId) => {
  const shown = await client.get('transactions/show', {
    id: transactionId,
    include: 'messages,messages.sender',
  });
  return (shown?.included || []).filter(r => r.type === 'message').map(messageOf);
};

/**
 * Brings one paid order's vault up to date. Safe to run any time.
 *
 * @param {Object} params { client, transactionId, messages: [{ id, from, text, at }] }
 * @returns {Promise<{ added: number }|null>} null: not an order the vault keeps
 */
const syncOrder = ({
  client,
  transactionId,
  messages: newMessages = [],
  env = process.env,
  transport,
  fetchPhoto,
  now = () => Date.now(),
}) =>
  withVault({ client, transactionId, env, transport, now }, async (vault, order) => {
    const { tx } = order;
    const messages = [...newMessages];
    const steps = Array.isArray(tx.attributes?.transitions) ? tx.attributes.transitions : [];
    const paidStep = steps.find(s => PAID_STEPS.includes(s?.transition));
    if (!paidStep) {
      return null;
    }
    const first = vault.head.n;
    if (!vault.head.started) {
      await addStart({ vault, order, client, late: true, now });
    }
    if (!vault.head.paid) {
      const paidAt = paidStep.createdAt || null;
      await addPayment({ vault, order, client, env, transport, fetchPhoto, paidAt });
      messages.push(...(await messagesOf(client, transactionId)));
    }
    if (steps.length > vault.head.steps) {
      const fresh = steps
        .slice(vault.head.steps)
        .map(s => ({ step: s.transition, at: s.createdAt || null, by: s.by || null }));
      await vault.add(
        'steps',
        { from: vault.head.steps + 1, steps: fresh },
        {
          mark: `steps-${steps.length}`,
        }
      );
      vault.head.steps = steps.length;
    }
    const metadata = orders.metadataOf(tx);
    const stampCheck = await readStampCheck({ transactionId, metadata, env, transport });
    const changed = snapshot.changedEvidenceOf(
      { ...metadata, ...(stampCheck ? { [snapshot.STAMP_CHECK]: stampCheck } : {}) },
      vault.head.seen
    );
    for (const { key, value, mark } of changed) {
      const files = [];
      for (const from of snapshot.storedFilesOf(value)) {
        const bytes = await storage.readStoredBytes(from, { env, transport });
        files.push({
          from,
          ...(bytes ? await vault.keepFile(bytes, from.split('.').pop()) : { missing: true }),
        });
      }
      await vault.add('evidence', { key, value, files }, { mark: `${key}-${mark}` });
      vault.head.seen[key] = mark;
    }
    for (const message of [...messages].sort((a, b) => a.at.localeCompare(b.at))) {
      if (message.id && message.at > vault.head.msgAt) {
        const { from, ...rest } = message;
        const by =
          from === order.customerId ? 'buyer' : from === order.providerId ? 'seller' : 'other';
        await vault.add('message', { ...rest, by }, { mark: `message-${message.id}` });
        vault.head.msgAt = message.at;
      }
    }
    return { added: vault.head.n - first };
  });

/**
 * The order vault's part of the event watcher (capeswapEvents/index.js).
 */
const createVaultHandler = ({ client, env = process.env, transport, fetchPhoto, now }) => ({
  name: 'order-vault',
  eventTypes: ['transaction/transitioned', 'transaction/updated', 'message/created'],
  handle: async events => {
    const work = new Map();
    const want = id => {
      if (!work.has(id)) {
        work.set(id, []);
      }
      return work.get(id);
    };
    events.forEach(event => {
      const { eventType, resource, resourceId } = event?.attributes || {};
      if (eventType === 'message/created') {
        const transactionId = idOf(resource?.relationships?.transaction?.data?.id);
        if (transactionId) {
          want(transactionId).push(messageOf(resource));
        }
        return;
      }
      const transactionId = idOf(resource?.id) || idOf(resourceId);
      const a = resource?.attributes || {};
      const steps = Array.isArray(a.transitions) ? a.transitions : [];
      const isPaid = steps.some(s => PAID_STEPS.includes(s?.transition));
      if (!transactionId || !isPaid) {
        return;
      }
      // The vault's own note on the order comes back as an event too: nothing new, no work
      const head = headOf(a.metadata);
      const upToDate =
        head.paid &&
        steps.length <= head.steps &&
        snapshot.changedEvidenceOf(a.metadata, head.seen).length === 0;
      if (!upToDate) {
        want(transactionId);
      }
    });
    let added = 0;
    let failed = 0;
    for (const [transactionId, messages] of work) {
      try {
        const done = await syncOrder({
          client,
          transactionId,
          messages,
          env,
          transport,
          fetchPhoto,
          ...(now ? { now } : {}),
        });
        added += done?.added || 0;
      } catch (e) {
        failed += 1;
        log({
          event: 'sync-failed',
          status: e?.status || null,
          message: `${e?.message}`.slice(0, 40),
        });
      }
    }
    if (added > 0) {
      log({ event: 'entries-added', added });
    }
    return failed > 0 ? { failed } : {};
  },
});

/**
 * Reads an order's whole vault and checks it: every entry there, in order, each one holding the
 * fingerprint of the one before, and the last one matching the order's own note.
 *
 * @returns {Promise<{ entries: Array<Object>, intact: boolean, problem: string|null }>}
 */
const readVault = async ({ transactionId, metadata, env = process.env, transport }) => {
  const head = headOf(metadata);
  const bodies = [];
  for (let from = 1; from <= head.n; from += READ_AT_ONCE) {
    const numbers = [];
    for (let n = from; n < from + READ_AT_ONCE && n <= head.n; n += 1) {
      numbers.push(n);
    }
    const some = await Promise.all(
      numbers.map(n => storage.readStoredBytes(entryKey(transactionId, n), { env, transport }))
    );
    bodies.push(...some);
  }
  let problem = null;
  let last = null;
  const entries = [];
  bodies.forEach((body, i) => {
    let entry = null;
    try {
      entry = body ? JSON.parse(body.toString('utf8')) : null;
    } catch (e) {
      entry = null;
    }
    if (!entry) {
      problem = problem || `missing-${i + 1}`;
    } else if (entry.n !== i + 1 || entry.tx !== transactionId || entry.prev !== last) {
      problem = problem || `changed-${i + 1}`;
    }
    last = body ? snapshot.sha256(body) : null;
    if (entry) {
      entries.push(entry);
    }
  });
  if (!problem && head.n > 0 && last !== head.head) {
    problem = `changed-${head.n}`;
  }
  return { entries, intact: head.n > 0 && !problem, problem };
};

/**
 * Which order paid with this Stripe payment, from the vault's own index. Null when unknown.
 */
const orderOfPayment = async (paymentIntentId, { env = process.env, transport } = {}) => {
  const key = paymentKey(paymentIntentId);
  if (!storage.isVaultKey(key)) {
    return null;
  }
  const bytes = await storage.readStoredBytes(key, { env, transport });
  const tx = bytes ? JSON.parse(bytes.toString('utf8')).tx : null;
  return typeof tx === 'string' ? tx : null;
};

const vaultWanted = (env = process.env) => isProtectionOn('orderVault', env);

module.exports = {
  KEY,
  entryKey,
  paymentKey,
  headOf,
  connectionOf,
  noteOrderStart,
  syncOrder,
  messagesOf,
  createVaultHandler,
  readVault,
  orderOfPayment,
  vaultWanted,
};
