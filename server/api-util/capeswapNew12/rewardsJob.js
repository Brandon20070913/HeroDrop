/**
 * CapeSwap "the new 12 features", 12: the Rewards job. Every few minutes it reads Sharetribe's
 * order events, finds the orders that just completed (the buyer can no longer report a
 * problem: in the purchase process that is the automatic "completed" step right after
 * "received", which comes 3 days after the carrier delivered it, when the buyer says it
 * arrived, or by the old 14-day timer), and writes on each one what it earned, once.
 *
 * MONEY RULE: it runs only while Rewards is switched on (NEW12_REWARDS_ENABLED, with the
 * Integration API keys). It never changes an order's price, its payout or its steps: it only
 * writes the order's metadata (key "capeswapRewards"), which only CapeSwap's server can write.
 *
 * - What the order earns (src/util/capeswapRewardsCore.js, earningFor): the rewards percent of
 *   the item price, for a buyer who was a Premium member when they paid (noted on the order by
 *   the checkout; when that note is missing, what they are when the order completes), nothing
 *   for a Gold member, and at most what is left of the monthly cap. The month is the one the
 *   order completed in, on the US Pacific clock.
 * - Where it starts: like the seller numbers job, the first look after a start reads back the
 *   seller numbers' look-back (a week by default, CAPESWAP_SELLER_STATS_LOOKBACK_HOURS), then it
 *   carries on from the last event it saw, every CAPESWAP_SELLER_STATS_POLL_MINUTES (5 by
 *   default). An order that already has its earning is skipped, so reading an event twice is
 *   safe. An order that failed is tried again on the next two looks.
 *
 * Each look writes one log line with counts only, never a person or an amount.
 */
const statsSettings = require('../capeswapSellerStats/settings');
const { getIntegrationClient } = require('../capeswapIntegration');
const core = require('../../../src/util/capeswapRewardsCore');
const { COMPLETED_TRANSITIONS } = require('../../../src/util/capeswapSellerStatsCore');
const { isNew12On } = require('./switches');
const { rewardsSettings } = require('./rewards');

const PURCHASE_PROCESS = 'default-purchase';
const PER_PAGE = 100;
// A safety stop for one look: 20 pages of 100 events
const MAX_PAGES_PER_POLL = 20;
// A member's orders are read 100 at a time, at most this many pages
const MAX_ORDER_PAGES = 20;
// An order that failed is tried this many times in all
const MAX_TRIES = 3;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const defaultLog = entry => {
  console.log(`[capeswap-rewards-job] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * Every order the member bought, read with the Integration API.
 */
const fetchBuyerOrders = async (client, customerId) => {
  const orders = [];
  for (let page = 1; page <= MAX_ORDER_PAGES; page += 1) {
    const res = await client.get('transactions/query', { customerId, perPage: PER_PAGE, page });
    orders.push(...(res?.data || []));
    if (page >= (res?.meta?.totalPages || 1)) {
      return orders;
    }
  }
  // More orders than that: the month's earnings can't be counted safely, so nothing is written
  const error = new Error('Too many orders to count this month.');
  error.status = 413;
  throw error;
};

/**
 * Write what one completed order earned, unless it was written already.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {string} params.transactionId
 * @param {number} params.now milliseconds
 * @param {Object?} params.settings
 * @returns {Promise<{ recorded: boolean, skipped?: string, earnedCents?: number }>}
 */
const recordEarning = async ({ client, transactionId, now, settings = rewardsSettings() }) => {
  const res = await client.get('transactions/show', { id: transactionId, include: 'customer' });
  const tx = res?.data;
  const attributes = tx?.attributes || {};
  if (!tx) {
    return { recorded: false, skipped: 'notFound' };
  }
  if (core.earningOf(attributes.metadata)) {
    return { recorded: false, skipped: 'already' };
  }
  if (attributes.processName && attributes.processName !== PURCHASE_PROCESS) {
    return { recorded: false, skipped: 'notPurchase' };
  }
  if (!core.isCompletedSale(tx)) {
    return { recorded: false, skipped: 'notCompleted' };
  }
  const customerId = idOf(tx.relationships?.customer?.data?.id);
  if (!customerId) {
    return { recorded: false, skipped: 'noBuyer' };
  }

  // Premium or Gold: as noted when the buyer paid, or else as they are now
  const noted = core.paymentNoteOf(attributes.metadata);
  let status = noted;
  if (!status) {
    const included = (res.included || []).find(
      r => r?.type === 'user' && idOf(r.id) === customerId
    );
    const customer = included || (await client.get('users/show', { id: customerId }))?.data;
    status = core.memberStatusOf(customer, settings);
  }

  const completedAt = core.completedAtOf(tx) || new Date(now).toISOString();
  const month = core.monthOf(completedAt, settings.timeZone);
  const orders = await fetchBuyerOrders(client, customerId);
  const { earnedCents, reason } = core.earningFor({
    lineItems: attributes.lineItems,
    status,
    earnedThisMonthInCents: core.earnedInMonth(orders, month, transactionId),
    settings,
  });

  const before = attributes.metadata?.[core.METADATA_KEY];
  await client.post('transactions/update_metadata', {
    id: transactionId,
    metadata: {
      [core.METADATA_KEY]: {
        ...(before && typeof before === 'object' ? before : {}),
        premium: status.premium === true,
        gold: status.gold === true,
        decidedAt: noted ? 'payment' : 'completion',
        earnedCents,
        month,
        completedAt,
        ...(reason ? { reason } : {}),
        recordedAt: new Date(now).toISOString(),
      },
    },
  });
  return { recorded: true, earnedCents };
};

/**
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {Object?} options.env
 * @param {Object?} options.settings
 * @param {Function?} options.now () => milliseconds
 * @param {Function?} options.log
 * @returns {{ pollOnce: Function, state: Function }}
 */
const createRewardsJob = options => {
  const {
    client,
    env = process.env,
    settings = rewardsSettings(),
    now = Date.now,
    log = defaultLog,
  } = options;
  let lastSequenceId = null;
  let running = false;
  // Orders that failed: id -> tries so far
  const retry = new Map();

  const readCompletedOrders = async () => {
    const ids = new Set();
    for (let page = 0; page < MAX_PAGES_PER_POLL; page += 1) {
      const where =
        lastSequenceId != null
          ? { startAfterSequenceId: lastSequenceId }
          : { createdAtStart: new Date(now() - statsSettings.lookbackMs(env)).toISOString() };
      const res = await client.get('events/query', {
        ...where,
        eventTypes: 'transaction/transitioned',
        perPage: PER_PAGE,
      });
      const events = res?.data || [];
      events.forEach(event => {
        const { sequenceId, resource, resourceId } = event?.attributes || {};
        if (Number.isFinite(sequenceId)) {
          lastSequenceId = Math.max(lastSequenceId ?? sequenceId, sequenceId);
        }
        if (COMPLETED_TRANSITIONS.includes(resource?.attributes?.lastTransition)) {
          const id = idOf(resourceId) || idOf(resource?.id);
          if (id) {
            ids.add(id);
          }
        }
      });
      if (events.length < PER_PAGE) {
        break;
      }
    }
    return ids;
  };

  /**
   * One look: read new events, then record each newly completed order, one at a time.
   *
   * @returns {Promise<Object>} counts, or { busy: true } / { off: true }
   */
  const pollOnce = async () => {
    if (!isNew12On('rewards', env)) {
      return { off: true };
    }
    if (running) {
      return { busy: true };
    }
    running = true;
    const counts = { completed: 0, recorded: 0, skipped: 0, failed: 0 };
    try {
      const found = await readCompletedOrders();
      const ids = [...new Set([...retry.keys(), ...found])];
      counts.completed = ids.length;
      for (const transactionId of ids) {
        try {
          const done = await recordEarning({ client, transactionId, now: now(), settings });
          counts[done.recorded ? 'recorded' : 'skipped'] += 1;
          retry.delete(transactionId);
        } catch (e) {
          counts.failed += 1;
          const tries = (retry.get(transactionId) || 0) + 1;
          if (tries < MAX_TRIES) {
            retry.set(transactionId, tries);
          } else {
            retry.delete(transactionId);
            log({ event: 'gave-up', status: e?.status || null });
          }
        }
      }
      if (counts.completed > 0 || counts.failed > 0) {
        log({ event: 'poll', ...counts });
      }
      return counts;
    } catch (e) {
      log({ event: 'poll-failed', status: e?.status || null });
      return { ...counts, failed: counts.failed + 1 };
    } finally {
      running = false;
    }
  };

  return { pollOnce, state: () => ({ lastSequenceId, retrying: retry.size }) };
};

/**
 * Starts the job, or answers null while Rewards is off (or the Integration API keys are not
 * set). Called once from server/index.js.
 *
 * @param {Object?} env
 * @returns {{ job: Object, stop: Function }|null}
 */
const startRewardsJob = (env = process.env) => {
  if (!isNew12On('rewards', env)) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    return null;
  }
  const job = createRewardsJob({ client, env });
  const first = setTimeout(() => job.pollOnce(), statsSettings.FIRST_POLL_DELAY_MS);
  const interval = setInterval(() => job.pollOnce(), statsSettings.pollMs(env));
  // Never keep the process alive just for this
  if (first.unref) {
    first.unref();
  }
  if (interval.unref) {
    interval.unref();
  }
  defaultLog({ event: 'started', everyMinutes: statsSettings.pollMs(env) / 60000 });
  return {
    job,
    stop: () => {
      clearTimeout(first);
      clearInterval(interval);
    },
  };
};

module.exports = {
  PURCHASE_PROCESS,
  fetchBuyerOrders,
  recordEarning,
  createRewardsJob,
  startRewardsJob,
};
