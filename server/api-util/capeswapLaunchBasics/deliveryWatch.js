/**
 * CapeSwap launch basics, Build 5 (MONEY RULE): once an hour, asks the carriers (through Shippo)
 * about the orders on their way, and moves an order to the "carrier delivered" step when its
 * tracking says DELIVERED (transition/operator-mark-carrier-delivered, with the Integration
 * API). From that step the order process counts the buyer's 3 days to report a problem, then
 * sends the payout (ext/launch-basics/default-purchase/process.edn).
 *
 * It looks only at orders that:
 * - are on their way (last step "marked shipped"),
 * - are on the new process version (LAUNCH_PAYOUT_FROM_PROCESS_VERSION or later),
 * - are shipped, with a tracking number from a carrier Shippo follows (configPayoutAfterDelivery.js).
 * Every other order keeps today's 14-day timer, and so does an order whose tracking never says
 * DELIVERED. Running twice is safe: an order that moved on is no longer on its way.
 *
 * A DELIVERED answer only counts when the carrier delivered it after the order was placed. A
 * number from an older parcel (delivered before this order) would otherwise start the 3 days
 * and the payout without the buyer getting anything: such an order is counted as "reused" and
 * keeps the 14-day timer. (Shippo's pretend numbers, saved only with a test key, have fixed
 * old dates, so they skip this check.)
 *
 * Off unless Build 5 is on, SHIPPO_API_KEY and the Integration API keys are set. Logs counts
 * only, never a person or a tracking number.
 */
const { PAID_STEPS } = require('../../../src/util/capeswapOffersCore');
const settings = require('../../../src/config/configPayoutAfterDelivery');
const core = require('../../../src/util/capeswapPayoutAfterDeliveryCore');
const { isFrozenByChargeback } = require('../../../src/util/capeswapOrderProtectionCore');
const { getIntegrationClient, hasIntegrationKeys } = require('../capeswapIntegration');
const { isLaunchBasicOn, payoutFromVersion } = require('./switches');
const { createShippo } = require('./shippo');

const MINUTE_MS = 60 * 1000;
const PER_PAGE = 100;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const timeOf = value => {
  const time =
    value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : null;
};

// When the order was placed: its payment step, or else when it was made (always earlier)
const placedAtOf = attributes => {
  // (CapeSwap offers, Build 6: an accepted offer's payment is a paid step too)
  const paid = (attributes?.transitions || []).find(t => PAID_STEPS.includes(t?.transition));
  return timeOf(paid?.createdAt) ?? timeOf(attributes?.createdAt);
};

/**
 * Did the carrier deliver this parcel after the order was placed? False when either date is
 * missing: without proof the order keeps the 14-day timer.
 */
const isDeliveredAfterOrder = (attributes, tracking, track) => {
  if (tracking?.carrier === core.TEST_CARRIER) {
    return true;
  }
  const deliveredAt = timeOf(track?.statusDate);
  const placedAt = placedAtOf(attributes);
  return deliveredAt !== null && placedAt !== null && deliveredAt >= placedAt;
};

const defaultLog = entry => {
  console.log(`[capeswap-delivery-watch] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * One look at every order on its way.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {Function} params.getTrack from shippo.js
 * @param {number} params.fromVersion
 * @param {number?} params.maxPages
 * @param {Function?} params.log
 * @returns {Promise<{ checked: number, delivered: number, reused: number, skipped: number,
 *   failed: number }>}
 */
const lookOnce = async ({
  client,
  getTrack,
  fromVersion,
  maxPages = settings.maxPages,
  log = defaultLog,
}) => {
  const counts = { checked: 0, delivered: 0, reused: 0, skipped: 0, failed: 0 };
  // Every page first: moving an order on takes it off this list, which would shift the later
  // pages and skip orders until the next look
  const orders = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const res = await client.get('transactions/query', {
      lastTransitions: core.SHIPPED.join(','),
      processNames: 'default-purchase',
      perPage: PER_PAGE,
      page,
    });
    orders.push(...(res?.data || []));
    if (page >= (res?.meta?.totalPages || 1)) {
      break;
    }
  }
  for (const tx of orders) {
    const attributes = tx?.attributes || {};
    const tracking = core.trackingOf(attributes.metadata);
    const follow =
      core.isNewFlowOrder(attributes, fromVersion) &&
      core.SHIPPED.includes(attributes.lastTransition) &&
      attributes.protectedData?.deliveryMethod === 'shipping' &&
      core.isFollowable(tracking) &&
      // Protection suite 2.3: "delivered" starts the payout, which waits for the buyer's bank
      !isFrozenByChargeback(attributes.metadata);
    if (!follow) {
      counts.skipped += 1;
      continue;
    }
    counts.checked += 1;
    try {
      const track = await getTrack({
        carrier: core.shippoCarrierOf(tracking.carrier),
        number: tracking.number,
      });
      if (track.status === 'DELIVERED' && !isDeliveredAfterOrder(attributes, tracking, track)) {
        counts.reused += 1;
      } else if (track.status === 'DELIVERED') {
        await client.post('transactions/transition', {
          id: idOf(tx.id),
          transition: core.TRANSITIONS.MARK_CARRIER_DELIVERED,
          params: {},
        });
        counts.delivered += 1;
      }
    } catch (e) {
      counts.failed += 1;
      log({ event: 'order-failed', status: e?.status || null });
    }
  }
  log({ event: 'look', ...counts });
  return counts;
};

/**
 * Starts the hourly look, or answers null when it is off.
 *
 * @param {Object?} env
 * @returns {{ stop: Function, lookNow: Function }|null}
 */
const startDeliveryWatch = (env = process.env) => {
  const fromVersion = payoutFromVersion(env);
  const shippo = createShippo({ env });
  if (!isLaunchBasicOn('payoutAfterDelivery', env) || !fromVersion || !shippo) {
    return null;
  }
  if (!hasIntegrationKeys(env)) {
    defaultLog({ event: 'off', reason: 'no-integration-keys' });
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    return null;
  }
  let running = false;
  const lookNow = async () => {
    if (running) {
      return null;
    }
    running = true;
    try {
      return await lookOnce({ client, getTrack: shippo.getTrack, fromVersion });
    } catch (e) {
      defaultLog({ event: 'look-failed', status: e?.status || null });
      return null;
    } finally {
      running = false;
    }
  };
  const first = setTimeout(lookNow, settings.firstCheckAfterMinutes * MINUTE_MS);
  const interval = setInterval(lookNow, settings.checkEveryMinutes * MINUTE_MS);
  defaultLog({ event: 'started', everyMinutes: settings.checkEveryMinutes, fromVersion });
  return {
    lookNow,
    stop: () => {
      clearTimeout(first);
      clearInterval(interval);
    },
  };
};

module.exports = { lookOnce, startDeliveryWatch, isDeliveredAfterOrder };
