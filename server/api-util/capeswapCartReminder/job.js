/**
 * CapeSwap Cart reminder email (22 features, 11): the hourly look at the carts.
 *
 * One look reads every member through the Integration API (100 per call), and for each one
 * follows the rules in plan.js. For a buyer with items that are due it reads those listings
 * and the buyer's orders, leaves out what was sold or already bought, writes down that the
 * items were handled, and only then sends the one email. Writing first means a crash can
 * lose an email but can never send one twice.
 *
 * It runs only when the feature is on, the Integration API keys are set and an email
 * service is set (server/api-util/capeswapEmail/sender.js). With the practice sender
 * (CAPESWAP_EMAIL_PROVIDER=log) it sends nothing and marks nothing as reminded.
 *
 * Each look writes one log line, "[capeswap-cart-reminder] {...}", with counts only: never a
 * name, an email address or an item.
 */
const configFeatures22 = require('../../../src/config/configFeatures22');
const { isFeature22On } = require('../capeswapFeatures22/switches');
const { getIntegrationClient } = require('../capeswapIntegration');
const { getKeeper } = require('../capeswapSafety/keeper');
const { getRootURL } = require('../rootURL');
const { createSender, emailSettings } = require('../capeswapEmail/sender');
const { CART_KEY, planFor, notesAfter, notesWhenSeen } = require('./plan');
const { buildCartEmail } = require('./email');
const { isBuyingClosed } = require('../capeswapLaunchMode');
const { oneAtATime } = require('../capeswapMembership/members');
const { noteChanges } = require('../capeswapPrivate/memberNotes');

const RUN_KEY = 'capeswapCartReminderRun';
// (CapeSwap offers, Build 6: an accepted offer's payment is a paid step too)
const PAID_TRANSITIONS = require('../../../src/util/capeswapOffersCore').PAID_STEPS;
const PER_PAGE = 100;
const MAX_PAGES = 100;
const FIRST_RUN_MS = 5 * 60 * 1000;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const log = entry => {
  console.log(`[capeswap-cart-reminder] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const saveNotes = (client, user, notes, env) => {
  const id = idOf(user.id);
  return oneAtATime(id, () =>
    client.post('users/update_profile', {
      id,
      ...noteChanges(user, { [CART_KEY]: notes }, env),
    })
  );
};

/**
 * The due listings a buyer can still buy: published, in stock and not their own.
 */
const buyableListings = async (client, ids, userId) => {
  const response = await client.get('listings/query', {
    ids: ids.join(','),
    include: 'currentStock,author',
    perPage: PER_PAGE,
  });
  const included = response?.included || [];
  const stockOf = listing => {
    const stockId = idOf(listing?.relationships?.currentStock?.data?.id);
    const stock = included.find(i => i?.type === 'stock' && idOf(i.id) === stockId);
    return stock?.attributes?.quantity;
  };
  return (response?.data || []).filter(listing => {
    const { state, deleted } = listing?.attributes || {};
    const stock = stockOf(listing);
    return (
      !deleted &&
      state === 'published' &&
      Number.isInteger(stock) &&
      stock >= 1 &&
      idOf(listing?.relationships?.author?.data?.id) !== userId
    );
  });
};

/**
 * The listings this buyer has paid for already (their last 100 orders).
 */
const boughtListingIds = async (client, userId) => {
  const response = await client.get('transactions/query', {
    customerId: userId,
    include: 'listing',
    perPage: PER_PAGE,
  });
  return (response?.data || [])
    .filter(tx =>
      (tx?.attributes?.transitions || []).some(t => PAID_TRANSITIONS.includes(t?.transition))
    )
    .map(tx => idOf(tx?.relationships?.listing?.data?.id))
    .filter(Boolean);
};

/**
 * Handle one buyer whose items are due. Answers 'emailed', 'skipped' (nothing left to remind
 * about), 'would-email' (practice run), 'send-failed', or { halted } when the email service
 * said no to this email and would say no to the next ones too (its sending limit, or its
 * set-up): 'quota' | 'rate' | 'setup'.
 */
const remindBuyer = async ({ client, sender, user, plan, now, rootUrl, postalAddress, env }) => {
  const userId = idOf(user.id);
  const open = await buyableListings(client, plan.due, userId);
  const bought = open.length > 0 ? await boughtListingIds(client, userId) : [];
  const listings = open.filter(l => !bought.includes(idOf(l.id)));
  if (sender.dryRun) {
    // A practice run marks nothing, so the real reminder can still go out later
    if (plan.stamp) {
      await saveNotes(client, user, notesWhenSeen(plan), env);
    }
    if (listings.length > 0) {
      await sender.send(
        buildCartEmail({
          rootUrl,
          userId,
          firstName: user.attributes?.profile?.firstName,
          listings,
          postalAddress,
          env,
        })
      );
    }
    return listings.length > 0 ? 'would-email' : 'skipped';
  }
  const emailed = listings.length > 0;
  // The note first: an item that is written down is never emailed about again
  await saveNotes(client, user, notesAfter(plan, plan.due, emailed, now), env);
  if (!emailed) {
    return 'skipped';
  }
  const email = buildCartEmail({
    rootUrl,
    userId,
    firstName: user.attributes?.profile?.firstName,
    listings,
    postalAddress,
    env,
  });
  let result = null;
  try {
    result = await sender.send({
      to: user.attributes.email,
      ...email,
      // The same look never sends the same buyer's email twice, even when it has to ask again
      idempotencyKey: `capeswap-cart-${userId}-${now.getTime()}`,
    });
  } catch (e) {
    return 'send-failed';
  }
  if (result?.ok) {
    return 'emailed';
  }
  if (result?.notSent && result.stop) {
    // The service took nothing, and not because of this email. The note is taken back, so
    // this buyer is reminded once the service sends again.
    await saveNotes(client, user, notesWhenSeen(plan), env);
    return { halted: result.stop };
  }
  // Refused for good, or nobody knows whether it went out: the note stays, so there is never
  // a second email
  return 'send-failed';
};

/**
 * One look at every cart.
 *
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {Object} options.sender from createSender
 * @param {Date?} options.now
 * @param {string?} options.rootUrl
 * @param {string?} options.postalAddress
 * @param {Object?} options.env
 * @param {Object?} options.settings
 * @returns {Promise<Object>} counts, with halted: 'quota' | 'rate' | 'setup' | null (why the
 *   email service stopped taking emails during this look)
 */
const runOnce = async options => {
  const {
    client,
    sender,
    now = new Date(),
    rootUrl = getRootURL(),
    postalAddress = '',
    env = process.env,
    settings = configFeatures22,
  } = options;
  const counts = {
    members: 0,
    carts: 0,
    seen: 0,
    emailed: 0,
    wouldEmail: 0,
    skipped: 0,
    waiting: 0,
    failed: 0,
    heldForNextLook: 0,
  };
  // Set when the email service stops taking emails during this look
  let halted = null;
  let page = 1;
  let totalPages = 1;
  while (page <= totalPages && page <= MAX_PAGES) {
    const response = await client.get('users/query', { page, perPage: PER_PAGE });
    totalPages = response?.meta?.totalPages || 1;
    for (const user of response?.data || []) {
      counts.members += 1;
      const plan = planFor(user, now, settings, env);
      if (plan.skip) {
        continue;
      }
      counts.carts += 1;
      if (plan.waiting) {
        counts.waiting += 1;
      }
      try {
        if (plan.due.length === 0) {
          if (plan.stamp) {
            await saveNotes(client, user, notesWhenSeen(plan), env);
            counts.seen += 1;
          }
          continue;
        }
        if (halted || counts.emailed + counts.wouldEmail >= settings.cartReminderMaxPerRun) {
          // Enough for one look, or the email service stopped taking emails: these buyers
          // are next in line an hour from now
          counts.heldForNextLook += 1;
          continue;
        }
        const outcome = await remindBuyer({
          client,
          sender,
          user,
          plan,
          now,
          rootUrl,
          postalAddress,
          env,
        });
        if (outcome?.halted) {
          halted = outcome.halted;
          counts.heldForNextLook += 1;
        } else if (outcome === 'emailed') {
          counts.emailed += 1;
        } else if (outcome === 'would-email') {
          counts.wouldEmail += 1;
        } else if (outcome === 'send-failed') {
          counts.failed += 1;
        } else {
          counts.skipped += 1;
        }
      } catch (e) {
        counts.failed += 1;
      }
    }
    page += 1;
  }
  return { ...counts, capped: totalPages > MAX_PAGES, halted };
};

/**
 * Why the job is not running, or null when it can run.
 */
const notReadyReason = (env = process.env) => {
  if (!isFeature22On('cartReminder', env)) {
    return 'off';
  }
  if (!getIntegrationClient()) {
    return 'no-integration-keys';
  }
  return createSender(env) ? null : 'no-email-service';
};

/**
 * Start the hourly look. Called once from server/index.js.
 *
 * @returns {{ stop: Function, runNow: Function }|null} null when it can't run
 */
const startCartReminder = (env = process.env) => {
  const reason = notReadyReason(env);
  if (reason) {
    if (reason !== 'off') {
      log({ event: 'not-started', reason });
    }
    return null;
  }
  const client = getIntegrationClient();
  const sender = createSender(env);
  const keeper = getKeeper(env);
  const { postalAddress } = emailSettings(env);
  let running = false;
  const runNow = async () => {
    if (running) {
      return null;
    }
    // CapeSwap launch switch (LAUNCH_MODE): no "your cart is waiting" email while buying is
    // closed, since nobody can check out. The look starts again by itself once buying opens.
    if (isBuyingClosed(env)) {
      log({ event: 'skipped', reason: 'buying-closed' });
      return null;
    }
    running = true;
    const startedAt = new Date();
    try {
      const counts = await runOnce({ client, sender, now: startedAt, postalAddress, env });
      const entry = { event: 'look', sender: sender.name, ...counts };
      log(entry);
      if (keeper) {
        await keeper
          .update(RUN_KEY, () => ({ at: startedAt.toISOString(), sender: sender.name, ...counts }))
          .catch(() => null);
      }
      return counts;
    } catch (e) {
      log({ event: 'look-failed', status: e?.status || null });
      return null;
    } finally {
      running = false;
    }
  };
  const everyMs = configFeatures22.cartReminderEveryMinutes * 60 * 1000;
  const first = setTimeout(runNow, FIRST_RUN_MS);
  const interval = setInterval(runNow, everyMs);
  // Never keep the process alive just for this
  first.unref && first.unref();
  interval.unref && interval.unref();
  log({ event: 'started', sender: sender.name, practiceRun: !!sender.dryRun });
  return {
    runNow,
    stop: () => {
      clearTimeout(first);
      clearInterval(interval);
    },
  };
};

module.exports = {
  RUN_KEY,
  buyableListings,
  boughtListingIds,
  remindBuyer,
  runOnce,
  notReadyReason,
  startCartReminder,
};
