/**
 * CapeSwap seller reliability, Build 6: once a day, an email to the owner (CAPESWAP_OWNER_EMAIL)
 * with the paid orders still not marked shipped UNSHIPPED ALERT days (7 calendar days, New York
 * time) after payment: the order, the buyer, the seller and the days waiting.
 *
 * - An order is waiting to ship while its last step is the payment (transition/confirm-payment):
 *   it is the only step into "paid, waiting to ship" in the order process.
 * - It looks every hour and sends at most one email per New York day; the email service's
 *   idempotency key ("unshipped-alert-<day>") keeps it to one after a restart too. No email
 *   when no order is waiting that long.
 * - It only reads orders: nothing is cancelled, refunded or changed.
 *
 * Off unless Build 6 is on and the Integration API keys are set. Logs counts only.
 */
const settings = require('../../../src/config/configSellerReliability');
const { getIntegrationClient } = require('../capeswapIntegration');
const { isReliabilityOn } = require('./switches');
const emails = require('./emails');
const shipBy = require('../../../src/util/capeswapShipByCore');

const HOUR_MS = 60 * 60 * 1000;
const FIRST_LOOK_DELAY_MS = 4 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const PER_PAGE = 100;
const MAX_PAGES = 20;
// (CapeSwap offers, Build 6: an accepted offer's payment is a paid step too)
const WAITING_STEPS = require('../../../src/util/capeswapOffersCore').PAID_STEPS;

const rules = () => settings.unshippedAlert || {};
const afterDays = () => rules().afterDays || 7;
const timeZone = () => rules().timeZone || 'America/New_York';

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const log = entry => {
  console.log(`[capeswap-unshipped-alert] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const daysBetween = (fromDay, toDay) =>
  Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / DAY_MS);

const nameOf = (included, ref) => {
  const id = idOf(ref?.data?.id);
  const user = (included || []).find(r => r?.type === 'user' && idOf(r.id) === id);
  const name = user?.attributes?.profile?.displayName;
  return typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : null;
};

/**
 * The paid orders waiting to ship for afterDays or more, the longest wait first.
 *
 * @param {Object} params
 * @param {Object} params.client Integration API client
 * @param {number} params.now milliseconds
 * @returns {Promise<Array<{ id, days, buyer, seller, shipByDay, pickup }>>}
 */
const findUnshipped = async ({ client, now }) => {
  const zone = timeZone();
  const today = shipBy.dayIn(now, zone);
  const found = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const res = await client.get('transactions/query', {
      lastTransitions: WAITING_STEPS.join(','),
      include: 'customer,provider',
      perPage: PER_PAGE,
      page,
    });
    (res?.data || []).forEach(tx => {
      if (!WAITING_STEPS.includes(tx?.attributes?.lastTransition)) {
        return;
      }
      const paidAt = shipBy.paidAtOf(tx);
      if (!Number.isFinite(paidAt)) {
        return;
      }
      const days = daysBetween(shipBy.dayIn(paidAt, zone), today);
      if (days < afterDays()) {
        return;
      }
      found.push({
        id: idOf(tx.id),
        days,
        buyer: nameOf(res.included, tx.relationships?.customer),
        seller: nameOf(res.included, tx.relationships?.provider),
        shipByDay: shipBy.shipByDayOf(tx),
        pickup: tx.attributes?.protectedData?.deliveryMethod === 'pickup',
      });
    });
    if (page >= (res?.meta?.totalPages || 1)) {
      break;
    }
  }
  return found.sort((a, b) => b.days - a.days);
};

/**
 * The owner's email.
 */
const unshippedEmail = orders =>
  emails.plainEmail({
    subject: emails.text('unshipped.subject', { count: orders.length, days: afterDays() }),
    parts: [
      emails.text('unshipped.intro', { count: orders.length, days: afterDays() }),
      {
        list: orders.map(o =>
          emails.text(o.pickup ? 'unshipped.linePickup' : 'unshipped.line', {
            number: emails.orderNumberOf(o.id),
            days: o.days,
            buyer: o.buyer || emails.text('unshipped.someone'),
            seller: o.seller || emails.text('unshipped.someone'),
            shipBy: emails.dayLabel(o.shipByDay),
          })
        ),
      },
      emails.text('unshipped.nothingChanged'),
    ],
  });

/**
 * One look: sends today's email when it hasn't gone yet and an order waits long enough.
 *
 * @param {Object} params
 * @param {Set<string>} params.sentDays the New York days already sent (kept by the job)
 * @returns {Promise<{ orders?: number, sent?: boolean, skipped?: string }>}
 */
const lookOnce = async ({ client, now = Date.now(), env = process.env, sender, sentDays }) => {
  if (!isReliabilityOn('unshippedAlert', env)) {
    return { skipped: 'off' };
  }
  const day = shipBy.dayIn(now, timeZone());
  if (sentDays?.has(day)) {
    return { skipped: 'sent-today' };
  }
  const to = emails.ownerEmail(env);
  if (!to) {
    log({ event: 'no-owner-email' });
    return { skipped: 'no-owner-email' };
  }
  const orders = await findUnshipped({ client, now });
  if (orders.length === 0) {
    sentDays?.add(day);
    log({ event: 'look', orders: 0 });
    return { orders: 0, sent: false };
  }
  const result = await emails.sendEmail({
    to,
    email: unshippedEmail(orders),
    idempotencyKey: `unshipped-alert-${day}`,
    kind: 'unshipped-alert',
    sender,
    env,
  });
  if (result.sent) {
    sentDays?.add(day);
  }
  log({ event: 'look', orders: orders.length, sent: result.sent });
  return { orders: orders.length, sent: result.sent };
};

/**
 * Starts the hourly look, or answers null while Build 6 is off.
 */
const startUnshippedAlert = (env = process.env) => {
  if (!isReliabilityOn('unshippedAlert', env)) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    log({ event: 'off', reason: 'Integration API keys are not set' });
    return null;
  }
  const sentDays = new Set();
  let running = false;
  const look = async () => {
    if (running) {
      return;
    }
    running = true;
    try {
      await lookOnce({ client, env, sentDays });
    } catch (e) {
      log({ event: 'look-failed', status: e?.status || null });
    } finally {
      running = false;
    }
  };
  const first = setTimeout(look, FIRST_LOOK_DELAY_MS);
  const every = setInterval(look, HOUR_MS);
  first.unref?.();
  every.unref?.();
  log({ event: 'on', afterDays: afterDays() });
  return {
    stop: () => {
      clearTimeout(first);
      clearInterval(every);
    },
  };
};

module.exports = { findUnshipped, unshippedEmail, lookOnce, startUnshippedAlert };
