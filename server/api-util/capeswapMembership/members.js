/**
 * CapeSwap memberships: finds the CapeSwap account a Stripe payment belongs to, and writes the
 * membership on it (Integration API): the perk switch in metadata, the billing record in
 * privateData (record.js says why).
 *
 * How a payment is matched to an account, in this order:
 *  1. the user ID the Join button put on the payment link (Stripe: client_reference_id)
 *  2. the Stripe customer the account already has on file (from an earlier payment), by its code
 *  3. the email: the Join button fills in the account's email and locks it on Stripe's page,
 *     so the payment carries the same email as the account
 * Customers and emails are read from the member list (Integration API), kept for 10 minutes and
 * read again when a new one isn't in it yet (at most every 2 minutes).
 */
const { idOf } = require('../capeswapFirsts/integration');
const { changesFor, customerCode, customerCodesOf, readMembership } = require('./record');
const premiumSettings = require('../../../src/config/configHeroDropPremium');
const goldSettings = require('../../../src/config/configHeroDropGold');

const USER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CACHE_MS = 10 * 60 * 1000;
const RESCAN_MS = 2 * 60 * 1000;
const PER_PAGE = 100;
const MAX_PAGES = 50;

// The metadata value the site reads for each plan ("premium", "gold")
const PERK_KEYS = {
  premium: premiumSettings.memberMetadataKey || 'premium',
  gold: goldSettings.memberMetadataKey || 'gold',
};

const emailKey = value => (typeof value === 'string' ? value.trim().toLowerCase() : '');

let list = { byCustomer: new Map(), byEmail: new Map(), at: 0 };

/**
 * Reads every account, a page at a time.
 *
 * @param {Object} client Integration API client
 * @param {Function} visit (user) => void
 */
const eachUser = async (client, visit) => {
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('users/query', { perPage: PER_PAGE, page });
    (res?.data || []).forEach(visit);
    if (page >= (res?.meta?.totalPages || 1)) {
      break;
    }
  }
};

const readList = async (client, env) => {
  const byCustomer = new Map();
  const byEmail = new Map();
  await eachUser(client, user => {
    const id = idOf(user?.id);
    const attributes = user?.attributes || {};
    if (!id || attributes.banned || attributes.deleted) {
      return;
    }
    const email = emailKey(attributes.email);
    if (email) {
      byEmail.set(email, id);
    }
    customerCodesOf(env, user).forEach(code => byCustomer.set(code, id));
  });
  return { byCustomer, byEmail };
};

const fromList = async (client, pick, now, env) => {
  const fresh = now - list.at < CACHE_MS;
  const found = fresh ? pick(list) : null;
  if (found) {
    return found;
  }
  if (!fresh || now - list.at > RESCAN_MS) {
    list = { ...(await readList(client, env)), at: now };
  }
  return pick(list) || null;
};

const showUser = async (client, id) => {
  const user = (await client.get('users/show', { id }))?.data || null;
  const attributes = user?.attributes || {};
  return user && !attributes.banned && !attributes.deleted ? user : null;
};

/**
 * The account a payment belongs to, or null.
 *
 * @param {Object} client Integration API client
 * @param {Object} params { userId?, customer?, email?, now?, env? }
 * @returns {Promise<Object|null>} the user, as users/show answers
 */
const findMember = async (
  client,
  { userId, customer, email, now = Date.now(), env = process.env }
) => {
  if (USER_ID_PATTERN.test(`${userId || ''}`)) {
    try {
      const user = await showUser(client, userId);
      if (user) {
        return user;
      }
    } catch (e) {
      // 404: an old or wrong ID; go on with the other ways. Anything else: try again later.
      if (e?.status !== 404) {
        throw e;
      }
    }
  }
  const code = customer ? customerCode(env, customer) : null;
  const id =
    (code && (await fromList(client, l => l.byCustomer.get(code), now, env))) ||
    (emailKey(email) && (await fromList(client, l => l.byEmail.get(emailKey(email)), now, env)));
  return id ? showUser(client, id) : null;
};

/**
 * Writes a plan's record and its perk switch on the account. Records of the other plan stay.
 *
 * @param {Object} client Integration API client
 * @param {Object} user the user, as users/show answers
 * @param {string} plan 'premium' | 'gold'
 * @param {Object} record from core.nextRecord
 * @param {Object?} env
 * @returns {Promise<void>}
 */
const saveMembership = async (client, user, plan, record, env = process.env) => {
  const id = idOf(user?.id);
  const current = readMembership(env, user).membership;
  const membership = { ...current, customer: record.customer || current.customer, [plan]: record };
  const changes = changesFor(env, user, membership);
  await client.post('users/update_profile', {
    id,
    privateData: changes.privateData,
    metadata: { ...changes.metadata, [PERK_KEYS[plan]]: record.perks === true },
  });
  if (record.customer) {
    list.byCustomer.set(customerCode(env, record.customer), id);
  }
};

// One change at a time per account, so two notices that arrive together can't undo each other
const queues = new Map();
const oneAtATime = (key, task) => {
  const before = queues.get(key) || Promise.resolve();
  const run = before.then(task, task);
  const done = run.catch(() => null);
  queues.set(key, done);
  done.then(() => {
    if (queues.get(key) === done) {
      queues.delete(key);
    }
  });
  return run;
};

// Tests only
const forgetListForTests = () => {
  list = { byCustomer: new Map(), byEmail: new Map(), at: 0 };
  queues.clear();
};

module.exports = {
  PERK_KEYS,
  eachUser,
  findMember,
  saveMembership,
  oneAtATime,
  forgetListForTests,
};
