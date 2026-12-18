/**
 * CapeSwap "the new 12 features", 12: CapeSwap Rewards, the server's side of a member's
 * balance and of a checkout. The rules and the math are in src/util/capeswapRewardsCore.js.
 *
 * MONEY RULE: everything here does nothing while Rewards is switched off
 * (NEW12_REWARDS_ENABLED; configNew12.js). Then no extra question goes to Sharetribe, no line
 * is made, and nothing is written.
 *
 * - The balance is worked out from the member's own orders, read with their own session
 *   (Marketplace API): earned (written on completed orders by the job, rewardsJob.js) minus
 *   used (the rewards lines of orders not cancelled, refunded or run out).
 * - At checkout the browser only asks "use my rewards" (orderData.useRewards). The server
 *   reads the balance itself and makes the line (rewardsLines.js). One member's real payment
 *   requests that use rewards run one after another on this server, so two open checkouts
 *   can't spend the same balance: the second one sees the first order's line.
 * - When an order is placed, the server notes on it (metadata, through the Integration API)
 *   whether the buyer is a Premium or Gold member right then, so the order earns by what the
 *   buyer was when they paid.
 */
const configMoney = require('../../../src/config/configMoney');
const configPremium = require('../../../src/config/configHeroDropPremium');
const configGold = require('../../../src/config/configHeroDropGold');
const promoSettings = require('../../../src/config/heroDropPromo');
const core = require('../../../src/util/capeswapRewardsCore');
const { isNew12On } = require('./switches');

// The two purchase steps in which a buyer asks to pay (heroDropPromo.js has the same list)
const REQUEST_PAYMENT_TRANSITIONS = [
  'transition/request-payment',
  'transition/request-payment-after-inquiry',
  // CapeSwap offers (Build 6): paying an accepted offer
  'transition/request-payment-for-offer',
  // Klarna at checkout (CHECKOUT_KLARNA): the buyer asks to pay with Klarna
  'transition/request-klarna-payment',
];
// A member's orders are read 100 at a time, at most this many pages. More orders than that and
// the balance can't be worked out safely: it counts as 0 (nothing is spent by mistake).
const ORDERS_PER_PAGE = 100;
const MAX_ORDER_PAGES = 20;
// A checkout that never answers must not block the member's next one for ever
const MAX_HOLD_MS = 60 * 1000;

const log = entry => {
  // What happened only: never a person or an amount
  console.log(`[capeswap-rewards] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * Every setting Rewards reads, in one object (tests pass their own).
 */
const rewardsSettings = () => ({
  money: configMoney,
  premium: configPremium,
  gold: configGold,
  timeZone: promoSettings.timeZone || 'America/Los_Angeles',
});

const tooManyOrders = () => {
  const error = new Error('Too many orders to count the rewards.');
  error.status = 413;
  error.isRewardsTooMany = true;
  return error;
};

/**
 * The signed-in member's own orders (as the buyer), with what the balance needs.
 *
 * @param {Object} sdk the member's own SDK (getSdk)
 * @returns {Promise<Array<Object>>}
 */
const fetchOwnOrders = async sdk => {
  const orders = [];
  for (let page = 1; page <= MAX_ORDER_PAGES; page += 1) {
    const response = await sdk.transactions.query({
      only: 'order',
      perPage: ORDERS_PER_PAGE,
      page,
      'fields.transaction': ['lastTransition', 'transitions', 'lineItems', 'metadata'],
    });
    const found = response?.data?.data || [];
    orders.push(...found);
    const totalPages = response?.data?.meta?.totalPages || 1;
    if (page >= totalPages || found.length === 0) {
      return orders;
    }
  }
  throw tooManyOrders();
};

/**
 * The signed-in member's rewards.
 *
 * @param {Object} sdk the member's own SDK
 * @param {Object?} options { now: milliseconds, settings }
 * @returns {Promise<{ balanceCents, earnedCents, usedCents, earnedThisMonthCents,
 *   monthlyCapCents }>}
 */
const readBalance = async (sdk, options = {}) => {
  const settings = options.settings || rewardsSettings();
  const now = options.now == null ? Date.now() : options.now;
  const orders = await fetchOwnOrders(sdk);
  const month = core.monthOf(now, settings.timeZone);
  return {
    ...core.balanceOf(orders, { month }),
    monthlyCapCents: core.monthlyCapInCents(settings.premium),
  };
};

/**
 * One member's checkouts one after another: acquire(userId) waits for the member's earlier
 * checkout and answers a "release" function.
 */
const createMemberLocks = ({ maxHoldMs = MAX_HOLD_MS } = {}) => {
  const tails = new Map();
  const acquire = key => {
    const before = tails.get(key) || Promise.resolve();
    let open;
    const held = new Promise(resolve => {
      open = resolve;
    });
    const tail = before.then(() => held);
    tails.set(key, tail);
    return before.then(() => {
      let done = false;
      const release = () => {
        if (done) {
          return;
        }
        done = true;
        clearTimeout(timer);
        open();
        if (tails.get(key) === tail) {
          tails.delete(key);
        }
      };
      const timer = setTimeout(release, maxHoldMs);
      if (timer.unref) {
        timer.unref();
      }
      return release;
    });
  };
  return { acquire, size: () => tails.size };
};

const locks = createMemberLocks();
const noRelease = () => {};

/**
 * What a payment request needs to know about Rewards, or null while Rewards is off (or the
 * step is not a buyer's payment request). It reads the signed-in buyer (Premium, Gold) and,
 * when they asked to use their rewards, their balance.
 *
 * A real (not speculative) request that uses rewards holds the member's lock: call release()
 * once the order was made or failed.
 *
 * @param {Object} params
 * @param {Object} params.sdk the buyer's own SDK
 * @param {Object?} params.orderData from the browser: only useRewards === true is read
 * @param {string} params.transition
 * @param {boolean} params.isSpeculative
 * @param {Object?} params.env
 * @param {Object?} params.settings
 * @param {Object?} params.memberLocks for tests
 * @returns {Promise<{ userId, status, wantsRewards, availableInCents, release }|null>}
 */
const checkoutRewards = async ({
  sdk,
  orderData,
  transition,
  isSpeculative,
  env = process.env,
  settings = rewardsSettings(),
  memberLocks = locks,
}) => {
  if (!isNew12On('rewards', env) || !REQUEST_PAYMENT_TRANSITIONS.includes(transition)) {
    return null;
  }
  let user;
  try {
    user = (await sdk.currentUser.show())?.data?.data || null;
  } catch (e) {
    if (e && (e.status === 401 || e.status === 403)) {
      return null;
    }
    throw e;
  }
  const userId = user?.id?.uuid || null;
  if (!userId) {
    return null;
  }
  const status = core.memberStatusOf(user, settings);
  const wantsRewards = orderData?.useRewards === true;
  if (!wantsRewards) {
    return { userId, status, wantsRewards, availableInCents: null, release: noRelease };
  }
  const release = isSpeculative ? noRelease : await memberLocks.acquire(userId);
  let availableInCents = 0;
  try {
    availableInCents = (await readBalance(sdk, { settings })).balanceCents;
  } catch (e) {
    // No balance read, no rewards used. A real payment then stops at the total check
    // (expectedPayinTotal), so nobody pays a price the page didn't show.
    log({ event: 'balance-failed', status: e?.status || null });
  }
  return { userId, status, wantsRewards, availableInCents, release };
};

/**
 * The line items option for transactionLineItems(): the balance, only when the buyer asked.
 *
 * @param {Object|null} rewards from checkoutRewards()
 * @returns {Object} {} or { rewardsAvailableInCents }
 */
const lineItemsOption = rewards =>
  rewards?.wantsRewards && Number.isInteger(rewards.availableInCents)
    ? { rewardsAvailableInCents: rewards.availableInCents }
    : {};

/**
 * Notes on a new order whether the buyer was a Premium or Gold member when they placed it, so
 * the order earns by that (rewardsJob.js). Written with the Integration API (only CapeSwap's
 * server can write an order's metadata). Never throws: without the note the order earns by
 * what the buyer is when it completes.
 *
 * @param {Object} params
 * @param {Object|null} params.client the Integration API client
 * @param {string} params.transactionId
 * @param {{ premium: boolean, gold: boolean }} params.status
 * @param {number?} params.now
 * @returns {Promise<boolean>} true when written
 */
const notePayment = async ({ client, transactionId, status, now = Date.now() }) => {
  if (!client || !transactionId || !status) {
    return false;
  }
  try {
    await client.post('transactions/update_metadata', {
      id: transactionId,
      metadata: {
        [core.METADATA_KEY]: {
          premium: status.premium === true,
          gold: status.gold === true,
          notedAt: new Date(now).toISOString(),
        },
      },
    });
    return true;
  } catch (e) {
    log({ event: 'payment-note-failed', status: e?.status || null });
    return false;
  }
};

/**
 * The new order's ID from the SDK's answer to initiate or transition.
 */
const transactionIdOf = apiResponse => {
  const id = apiResponse?.data?.data?.id;
  return (id && typeof id === 'object' ? id.uuid : id) || null;
};

module.exports = {
  REQUEST_PAYMENT_TRANSITIONS,
  rewardsSettings,
  fetchOwnOrders,
  readBalance,
  createMemberLocks,
  checkoutRewards,
  lineItemsOption,
  notePayment,
  transactionIdOf,
};
