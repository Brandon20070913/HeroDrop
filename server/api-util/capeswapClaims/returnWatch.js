/**
 * CapeSwap sealed item protection: the hourly look at returns.
 *
 *   1. Returns on their way back (last step mark-return-shipped) with a USPS, UPS, FedEx or DHL
 *      Express number: CapeSwap's server asks Shippo, and on DELIVERED runs
 *      operator-mark-return-delivered. The seller then has 2 days to check it (a timer in the
 *      process).
 *   2. Claims that closed because the buyer never shipped the return (expire-return-shipping)
 *      and claims a timer refunded are written down on the order (lost or won), so the buyer's
 *      record and the failed-deals count follow them. A lost claim is a failed deal.
 *
 * It uses the same Shippo key as the delivery watch (SHIPPO_API_KEY). Without a key, part 1 does
 * nothing and the seller presses "It arrived" instead. Off while the claims process version is
 * not set (CLAIMS_FROM_PROCESS_VERSION).
 */
const settings = require('../../../src/config/configSealedProtection');
const claimsCore = require('../../../src/util/capeswapClaimsCore');
const trackingCore = require('../../../src/util/capeswapPayoutAfterDeliveryCore');
const pauseCore = require('../../../src/util/capeswapBuyerPauseCore');
const afterDelivery = require('../../../src/config/configPayoutAfterDelivery');
const { getIntegrationClient, hasIntegrationKeys } = require('../capeswapIntegration');
const { createShippo } = require('../capeswapLaunchBasics/shippo');
const { fromVersion } = require('./switches');
const orders = require('./orders');
const guards = require('../capeswapProtection/orderGuards');
const { saveCarrierWeight } = require('../capeswapProtection/carrierWeights');

const K = settings.keys;
const MINUTE_MS = 60 * 1000;
const PER_PAGE = 100;
const MAX_PAGES = 10;
const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const ordersWithLastStep = async (client, steps) => {
  const found = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('transactions/query', {
      lastTransitions: steps.join(','),
      processNames: 'default-purchase',
      // (the buyer, for the anti-scam banned list after a lost claim)
      include: 'customer',
      perPage: PER_PAGE,
      page,
    });
    found.push(...(res?.data || []));
    if (page >= (res?.meta?.totalPages || 1)) {
      break;
    }
  }
  return found;
};

/**
 * One look. Answers counts only.
 *
 * @param {Object} params { client, getTrack (null without Shippo), fromVersion, log?, env?,
 *   transport? (tests) }
 */
const lookOnce = async ({
  client,
  getTrack,
  fromVersion: from,
  log = orders.log,
  env = process.env,
  transport,
}) => {
  const counts = { checked: 0, delivered: 0, lost: 0, won: 0, failed: 0 };

  // 1. Returns on their way back
  if (getTrack) {
    const shipped = await ordersWithLastStep(client, ['transition/mark-return-shipped']);
    for (const tx of shipped) {
      const attributes = tx?.attributes || {};
      const tracking = attributes.metadata?.[K.returnTracking];
      const carrier = tracking && trackingCore.shippoCarrierOf(tracking.carrier);
      if (!claimsCore.isClaimsOrder(attributes, from) || !carrier || !tracking.number) {
        continue;
      }
      // Protection suite 2.3: "delivered" starts a timer that refunds the buyer
      if (guards.isFrozen(tx)) {
        counts.frozen = (counts.frozen || 0) + 1;
        continue;
      }
      counts.checked += 1;
      try {
        const track = await getTrack({ carrier, number: tracking.number });
        if (track.status === 'DELIVERED') {
          // Protection suite 3.3: the weight first. A return that weighs something else isn't
          // marked "arrived": the timer that refunds the buyer waits until an admin looked.
          const weighed = await saveCarrierWeight({ client, tx, side: 'return', env, transport });
          if (guards.isWeightHeld(weighed, env)) {
            counts.held = (counts.held || 0) + 1;
            continue;
          }
          await client.post('transactions/transition', {
            id: idOf(tx.id),
            transition: 'transition/operator-mark-return-delivered',
            params: {},
          });
          await orders.writeMetadata(client, idOf(tx.id), {
            [K.returnTracking]: { ...tracking, deliveredAt: new Date().toISOString() },
          });
          counts.delivered += 1;
        }
      } catch (e) {
        counts.failed += 1;
        log({ event: 'return-track-failed', status: e?.status || null });
      }
    }
  }

  // 2. Claims a timer closed: write the outcome once
  const timed = await ordersWithLastStep(client, [
    'transition/expire-return-shipping',
    'transition/auto-refund-after-return-check',
    'transition/auto-refund-from-return-review',
    // The order completes right after a payout step; its claim may still need writing down
    'transition/auto-complete',
  ]);
  for (const tx of timed) {
    const attributes = tx?.attributes || {};
    if (!claimsCore.isClaimsOrder(attributes, from)) {
      continue;
    }
    const steps = (attributes.transitions || []).map(s => s?.transition);
    const claim = attributes.metadata?.[K.claim] || {};
    if (claim.outcome) {
      continue;
    }
    try {
      if (steps.includes('transition/expire-return-shipping')) {
        const hasMark = !!pauseCore.faultNoteOf(attributes.metadata).markedAt;
        if (!hasMark) {
          await orders.markLostClaim(client, tx, { why: 'return-not-shipped' });
          counts.lost += 1;
        }
      } else if (claimsCore.REFUND_STEPS.some(n => steps.includes(n))) {
        await orders.markWonClaim(client, tx, { why: 'timer' });
        counts.won += 1;
      }
    } catch (e) {
      counts.failed += 1;
      log({ event: 'outcome-failed', status: e?.status || null });
    }
  }
  log({ event: 'return-look', ...counts });
  return counts;
};

// The running watch, so an admin can ask for a look now (staging tests)
let current = null;

/**
 * Starts the hourly look, or answers null when it is off.
 */
const startReturnWatch = (env = process.env) => {
  const from = fromVersion(env);
  if (!from || !hasIntegrationKeys(env)) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    return null;
  }
  const shippo = createShippo({ env });
  let running = false;
  const lookNow = async () => {
    if (running) {
      return null;
    }
    running = true;
    try {
      return await lookOnce({
        client,
        getTrack: shippo ? shippo.getTrack : null,
        fromVersion: from,
      });
    } catch (e) {
      orders.log({ event: 'return-look-failed', status: e?.status || null });
      return null;
    } finally {
      running = false;
    }
  };
  const first = setTimeout(lookNow, afterDelivery.firstCheckAfterMinutes * MINUTE_MS);
  const interval = setInterval(lookNow, afterDelivery.checkEveryMinutes * MINUTE_MS);
  orders.log({ event: 'return-watch-started', everyMinutes: afterDelivery.checkEveryMinutes });
  current = {
    lookNow,
    stop: () => {
      clearTimeout(first);
      clearInterval(interval);
      current = null;
    },
  };
  return current;
};

const lookNowIfRunning = () => (current ? current.lookNow() : Promise.resolve(null));

module.exports = { lookOnce, startReturnWatch, lookNowIfRunning };
