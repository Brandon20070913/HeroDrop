/**
 * CapeSwap memberships: finds the CapeSwap account a Stripe payment belongs to, and writes the
 * membership on it (Integration API, user metadata).
 *
 * How a payment is matched to an account, in this order:
 *  1. the user ID the Join button put on the payment link (Stripe: client_reference_id)
 *  2. the Stripe customer the account already has on file (from an earlier payment)
 *  3. the email: the Join button fills in the account's email and locks it on Stripe's page,
 *     so the payment carries the same email as the account
 * Customers and emails are read from the member list (Integration API), kept for 10 minutes and
 * read again when a new one isn't in it yet (at most every 2 minutes).
 */
const { idOf } = require('../capeswapFirsts/integration');
const { METADATA_KEY, PLANS } = require('./core');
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

const readList = async client => {
  const byCustomer = new Map();
  const byEmail = new Map();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('users/query', { perPage: PER_PAGE, page });
    (res?.data || []).forEach(user => {
      const id = idOf(user?.id);
      const attributes = user?.attributes || {};
      if (!id || attributes.banned || attributes.deleted) {
        return;
      }
      const email = emailKey(attributes.email);
      if (email) {
        byEmail.set(email, id);
      }
      const membership = attributes.profile?.metadata?.[METADATA_KEY] || {};
      [membership.customer, ...PLANS.map(plan => membership[plan]?.customer)]
        .filter(Boolean)
        .forEach(customer => byCustomer.set(customer, id));
    });
    if (page >= (res?.meta?.totalPages || 1)) {
      break;
    }
  }
  return { byCustomer, byEmail };
};

const fromList = async (client, pick, now) => {
  const fresh = now - list.at < CACHE_MS;
  const found = fresh ? pick(list) : null;
  if (found) {
    return found;
  }
  if (!fresh || now - list.at > RESCAN_MS) {
    list = { ...(await readList(client)), at: now };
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
 * @param {Object} params { userId?, customer?, email?, now? }
 * @returns {Promise<Object|null>} the user, as users/show answers
 */
const findMember = async (client, { userId, customer, email, now = Date.now() }) => {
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
  const id =
    (customer && (await fromList(client, l => l.byCustomer.get(customer), now))) ||
    (emailKey(email) && (await fromList(client, l => l.byEmail.get(emailKey(email)), now)));
  return id ? showUser(client, id) : null;
};

/**
 * Writes a plan's record and its perk switch on the account. Records of the other plan stay.
 *
 * @param {Object} client Integration API client
 * @param {Object} user the user, as users/show answers
 * @param {string} plan 'premium' | 'gold'
 * @param {Object} record from core.nextRecord
 * @returns {Promise<void>}
 */
const saveMembership = async (client, user, plan, record) => {
  const id = idOf(user?.id);
  const current = user?.attributes?.profile?.metadata?.[METADATA_KEY] || {};
  const membership = { ...current, customer: record.customer || current.customer, [plan]: record };
  await client.post('users/update_profile', {
    id,
    metadata: { [PERK_KEYS[plan]]: record.perks === true, [METADATA_KEY]: membership },
  });
  if (record.customer) {
    list.byCustomer.set(record.customer, id);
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

module.exports = { PERK_KEYS, findMember, saveMembership, oneAtATime, forgetListForTests };
