/**
 * CapeSwap alerts (Build 7, switch ALERTS): alerts for people who are waiting.
 *
 *   - "Tell me when one is listed" (a saved search) and "Tell me when another one is listed"
 *     (on a sold listing): a member saves up to 25 alerts
 *   - wishes: a new listing that fits a wish of the member's wishlist
 *   - hearts: a hearted listing's price goes down 5% or more, the seller sends a private price
 *     to the listing's hearts, or a hearted listing that was on hold can be bought again
 *   - sellers a member follows (only while FOLLOW_SELLERS is on too): a new listing from one of
 *     them. All followed sellers together get at most ONE email a day.
 *
 * How it finds things: the event watcher (capeswapEvents/) hands this file every listing that
 * was created or changed. The watcher remembers the last event it handled, and a find that is
 * already written down is not written again, so reading an event twice changes nothing.
 *
 * Where it is kept: in the private part of each member's own account
 * (privateData.capeswapAlerts, see src/util/capeswapAlertsCore.js). Only this server writes it.
 *
 * Emails: the first find for an alert goes out right away, then at most one email for each
 * alert in 24 hours and at most 3 alert emails for one member in 24 hours. Everything that is
 * due goes into one email. The note that an email went out is written BEFORE the email is
 * sent: a crash in between can lose one email, but can never send one twice. Without an email
 * service (capeswapEmail/sender.js) nothing is sent and the finds still show on the member's
 * Alerts page. CAPESWAP_EMAIL_PROVIDER=log is the practice run: it writes "would-send" lines
 * and sends nothing.
 *
 * This server's memory is used for two things: one member's changes run one after another,
 * and the list of what members wait for (members.js). Both assume ONE running server, which
 * is how staging runs.
 *
 * Every log line is "[capeswap-alerts] {...}" with counts only: never a name, an address or
 * what somebody is waiting for.
 */
const settings = require('../../../src/config/configCapeSwapBuying');
const core = require('../../../src/util/capeswapAlertsCore');
const followsCore = require('../../../src/util/capeswapFollowsCore');
const offersCore = require('../../../src/util/capeswapOffersCore');
const { getIntegrationClient } = require('../capeswapIntegration');
const { isBuyingOn } = require('../capeswapBuying/switches');
const { getRootURL } = require('../rootURL');
const { postable } = require('../capeswapDiscord/newListings');
const { createSender, emailSettings } = require('../capeswapEmail/sender');
const { isOff } = require('../capeswapEmail/unsubscribe');
const { createMembers, wishesOf } = require('./members');
const { buildAlertsEmail } = require('./email');

const MINUTE_MS = 60 * 1000;
const FIRST_SWEEP_MS = 3 * MINUTE_MS;
// After the email service said "no more for now", nothing is sent for this long
const HALT_MS = 30 * MINUTE_MS;
// What can come back as "listed": a new listing, an approved one, and one that was reopened
const BEFORE_LIVE = ['draft', 'pendingApproval', 'closed'];

const rules = () => settings.alerts || {};
const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;
const isText = value => typeof value === 'string' && value.trim().length > 0;
const lower = value => `${value}`.toLowerCase();
const has = (object, key) => !!object && Object.prototype.hasOwnProperty.call(object, key);

const log = entry => {
  console.log(`[capeswap-alerts] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const isAlertsOn = (env = process.env) => isBuyingOn('alerts', env);
// Follow a seller: its finds join the alerts only while its own switch is on too
const isFollowsOn = (env = process.env) => isBuyingOn('followSellers', env);

// ================ Reading listings ================ //

/**
 * One listing as it is now, with its stock and its seller's ID. null when it is gone.
 */
const readListing = async (client, id) => {
  let response = null;
  try {
    response = await client.get('listings/show', { id, include: 'currentStock,author' });
  } catch (e) {
    if (e?.status === 404) {
      return null;
    }
    throw e;
  }
  const data = response?.data;
  if (!data) {
    return null;
  }
  const stockId = idOf(data.relationships?.currentStock?.data?.id);
  const stock = (response.included || []).find(i => i?.type === 'stock' && idOf(i.id) === stockId);
  return {
    id: lower(idOf(data.id)),
    attributes: data.attributes || {},
    stock: stock?.attributes?.quantity,
    authorId: idOf(data.relationships?.author?.data?.id),
  };
};

/**
 * Can this listing be bought right now, and is it a mature one? (Mature listings are told
 * only to members who do not use Family Mode.) The checks are the Discord feed's: live, in
 * stock, with a price, and not held back by the team or a guard.
 *
 * @returns {{ ok: boolean, mature: boolean }}
 */
const buyableNow = (listing, now = Date.now()) => {
  if (!listing) {
    return { ok: false, mature: false };
  }
  const attributes = listing.attributes || {};
  // An accepted offer holds it for its buyer
  if (offersCore.holdOf(attributes.metadata, now)) {
    return { ok: false, mature: false };
  }
  const check = postable(listing);
  if (check.ok || check.why !== 'mature') {
    return { ok: check.ok, mature: false };
  }
  // A mature listing: the same checks without the mature part
  const plain = postable({
    ...listing,
    attributes: {
      ...attributes,
      publicData: { ...(attributes.publicData || {}), mature: false },
      metadata: { ...(attributes.metadata || {}), matureFlag: null },
    },
  });
  return { ok: plain.ok, mature: true };
};

// ================ What the events say ================ //

const priceCentsOf = price => (Number.isInteger(price?.amount) ? price.amount : null);

/**
 * What a batch of listing events means for alerts.
 *
 * @param {Array} events from events/query (listing/created, listing/updated)
 * @returns {{ live: Array<string>, changes: Array<{ id, reason, at, before? }> }}
 *   live: the listings that were listed (new, approved or reopened)
 *   changes: what happened to a listing that was already live (a price drop, a private price
 *   for its hearts, a hold that ended)
 */
const readEvents = events => {
  const live = new Set();
  const changes = [];
  (events || []).forEach(event => {
    const { eventType, resourceId, resource, previousValues, createdAt } = event?.attributes || {};
    const id = idOf(resourceId) || idOf(resource?.id);
    const now = resource?.attributes || {};
    const before = previousValues?.attributes || {};
    if (!id || now.state !== 'published' || now.deleted) {
      return;
    }
    const at = isText(createdAt) ? createdAt : new Date(createdAt || Date.now()).toISOString();
    if (
      eventType === 'listing/created' ||
      (eventType === 'listing/updated' && BEFORE_LIVE.includes(before.state))
    ) {
      live.add(lower(id));
      return;
    }
    if (eventType !== 'listing/updated' || before.state) {
      return;
    }
    const beforeCents = priceCentsOf(before.price);
    if (beforeCents != null && core.priceDropOf(beforeCents, priceCentsOf(now.price)) != null) {
      changes.push({ id: lower(id), reason: core.REASON_DROP, at, before: beforeCents });
    }
    const heartsKey = settings.offers?.hearts?.key || 'capeswapHeartsOffer';
    if (
      has(before.metadata, heartsKey) &&
      isText(now.metadata?.[heartsKey]?.sentAt) &&
      before.metadata[heartsKey]?.sentAt !== now.metadata[heartsKey].sentAt
    ) {
      changes.push({ id: lower(id), reason: core.REASON_OFFER, at });
    }
    const holdKey = settings.offers?.holdKey || 'capeswapOfferHold';
    if (
      has(before.metadata, holdKey) &&
      isText(before.metadata[holdKey]?.until) &&
      !now.metadata?.[holdKey]?.until
    ) {
      changes.push({ id: lower(id), reason: core.REASON_BACK, at });
    }
  });
  return { live: Array.from(live), changes };
};

/**
 * Who is told about a listing that was just listed, and for which of their alerts and wishes.
 *
 * @param {Object} listing from readListing
 * @param {Map} members from members.js
 * @param {Object} options { mature, at, follows: true while FOLLOW_SELLERS is on: a member who
 *   follows the listing's seller is told too }
 * @returns {Map<string, Array<Object>>} member ID -> finds
 */
const findsForNew = (listing, members, { mature = false, at, follows = false }) => {
  const found = new Map();
  const sellerId = listing.authorId ? lower(listing.authorId) : null;
  members.forEach(member => {
    if (member.id === listing.authorId || (mature && member.familyMode)) {
      return;
    }
    const finds = [
      ...(follows && sellerId && member.following?.has(sellerId)
        ? [core.sourceKeyOf.follow(sellerId)]
        : []),
      ...member.saved
        .filter(alert =>
          alert.kind === core.KIND_SEARCH
            ? core.searchFits(alert.query, listing)
            : alert.from !== listing.id && core.itemFits(alert, listing)
        )
        .map(alert => core.sourceKeyOf.alert(alert.id)),
      ...member.wishes
        .filter(wish => core.wishFits(wish, listing))
        .map(wish => core.sourceKeyOf.wish(wish.id)),
    ].map(k => ({ k, l: listing.id, r: core.REASON_NEW, t: at }));
    if (finds.length > 0) {
      found.set(member.id, finds);
    }
  });
  return found;
};

/**
 * Who is told about a change of a listing they hearted.
 */
const findsForHearts = (listing, members, change, { mature = false, priceCents = null }) => {
  const found = new Map();
  members.forEach(member => {
    if (
      member.id === listing.authorId ||
      !member.hearts.has(listing.id) ||
      (mature && member.familyMode)
    ) {
      return;
    }
    found.set(member.id, [
      {
        k: core.sourceKeyOf.heart(listing.id),
        l: listing.id,
        r: change.reason,
        t: change.at,
        ...(change.reason === core.REASON_DROP && priceCents != null ? { p: priceCents } : {}),
      },
    ]);
  });
  return found;
};

// ================ The service ================ //

/**
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {Object|null} options.sender from createSender; null: no emails
 * @param {Object?} options.env
 * @param {Function?} options.now () => milliseconds
 * @param {string?} options.rootUrl
 * @param {string?} options.postalAddress
 * @param {Function?} options.log
 */
const createAlerts = options => {
  const {
    client,
    sender = null,
    env = process.env,
    now = () => Date.now(),
    rootUrl = getRootURL(),
    postalAddress = '',
    log: write = log,
  } = options;
  const members = createMembers({
    client,
    now,
    log: write,
    maxAgeMs: (rules().rereadMinutes || 10) * MINUTE_MS,
  });
  let haltedUntil = 0;
  const followsOn = isFollowsOn(env);

  // One member's changes run one after another
  const turns = new Map();
  const inTurn = (userId, work) => {
    const before = turns.get(userId) || Promise.resolve();
    const mine = before.catch(() => null).then(work);
    turns.set(userId, mine);
    const done = () => {
      if (turns.get(userId) === mine) {
        turns.delete(userId);
      }
    };
    mine.then(done, done);
    return mine;
  };

  const readUser = async userId => {
    try {
      const response = await client.get('users/show', { id: userId });
      return response?.data || null;
    } catch (e) {
      if (e?.status === 404) {
        return null;
      }
      throw e;
    }
  };
  const stateOf = user => core.alertsOf(user?.attributes?.profile?.privateData);
  const save = async (user, state) => {
    await client.post('users/update_profile', {
      id: idOf(user.id),
      privateData: { [core.ALERTS_KEY]: state },
    });
    members.put(user, state);
  };

  /**
   * Read a member's alerts, change them, save them.
   *
   * @param {string} userId
   * @param {Function} change (state, user) => { state?, ...answer }: with a new state it is saved
   * @returns {Promise<Object>} the answer, with the state as it is now; { gone: true } when the
   *   account does not exist
   */
  const change = (userId, fn) =>
    inTurn(userId, async () => {
      const user = await readUser(userId);
      if (!user) {
        return { gone: true };
      }
      const state = stateOf(user);
      const { state: next, ...answer } = (await fn(state, user)) || {};
      if (next && next !== state) {
        await save(user, next);
      }
      return { ...answer, state: next || state };
    });

  // ---------------- Emails ---------------- //

  const mayEmail = user => {
    const { banned, deleted, email, emailVerified, profile } = user?.attributes || {};
    return (
      !banned &&
      !deleted &&
      isText(email) &&
      emailVerified === true &&
      !isOff(profile?.metadata, 'alerts')
    );
  };

  // The finds of an email, by what they were found for, with the listings as they are now.
  // What can no longer be bought, and what the member no longer waits for, is left out.
  const groupsFor = async (user, state, matches) => {
    const privateData = user.attributes?.profile?.privateData || {};
    const wishes = wishesOf(privateData);
    // The sellers the member still follows, without anyone they have a block with
    const following = followsOn ? followsCore.shownFollowingOf(privateData) : [];
    const familyMode = privateData.familyMode === true;
    const listings = new Map();
    for (const id of [...new Set(matches.map(m => m.l))]) {
      const listing = await readListing(client, id);
      const check = buyableNow(listing, now());
      if (check.ok && !(check.mature && familyMode) && listing.authorId !== idOf(user.id)) {
        listings.set(id, listing);
      }
    }
    const groups = [];
    const groupOf = (key, kind, label) => {
      const known = groups.find(g => g.key === key);
      if (known) {
        return known;
      }
      groups.push({ key, kind, label, finds: [] });
      return groups[groups.length - 1];
    };
    matches.forEach(match => {
      const listing = listings.get(match.l);
      if (!listing) {
        return;
      }
      if (match.k.startsWith('a:')) {
        const alert = state.saved.find(a => core.sourceKeyOf.alert(a.id) === match.k);
        if (alert && !alert.paused) {
          groupOf(match.k, 'alert', alert.label).finds.push({ match, listing });
        }
      } else if (match.k.startsWith('w:')) {
        const wish = wishes.find(w => core.sourceKeyOf.wish(w.id) === match.k);
        if (wish) {
          groupOf(match.k, 'wish', wish.title).finds.push({ match, listing });
        }
      } else if (core.followedSellerOf(match.k)) {
        // Only while the member still follows the seller who listed it, and it is still
        // that seller's listing
        const sellerId = core.followedSellerOf(match.k);
        if (following.includes(sellerId) && lower(listing.authorId || '') === sellerId) {
          groupOf('follows', 'follows', '').finds.push({ match, listing });
        }
      } else {
        groupOf('hearts', 'hearts', '').finds.push({ match, listing });
      }
    });
    return groups.filter(group => group.finds.length > 0);
  };

  /**
   * Sends a member the email that is due now, if one is.
   *
   * @returns {Promise<string|Object>} 'nothing' | 'waiting' (a find waits for its day to pass)
   *   | 'no-email' (emails are off for this member, or there is no email service) | 'stale'
   *   (nothing of it can be bought any more) | 'emailed' | 'would-email' (practice run)
   *   | 'send-failed' | 'held' | { halted } (the email service takes no more for now)
   */
  const deliver = userId =>
    inTurn(userId, async () => {
      const user = await readUser(userId);
      if (!user) {
        return 'nothing';
      }
      const state = stateOf(user);
      const at = now();
      const due = core.dueFor(state, at);
      if (!due) {
        return core.hasUnmailed(state) ? 'waiting' : 'nothing';
      }
      if (!sender || !mayEmail(user)) {
        // No email will come for these: they stay on the Alerts page
        await save(user, core.afterEmail(state, due.matches, { now: at, emailed: false }));
        return 'no-email';
      }
      if (at < haltedUntil) {
        return 'held';
      }
      const groups = await groupsFor(user, state, due.matches);
      if (groups.length === 0) {
        await save(user, core.afterEmail(state, due.matches, { now: at, emailed: false }));
        return 'stale';
      }
      const email = buildAlertsEmail({
        rootUrl,
        userId,
        firstName: user.attributes?.profile?.firstName,
        groups,
        postalAddress,
        env,
        now: new Date(at),
      });
      // The note first: what is written down is never emailed about again
      await save(user, core.afterEmail(state, due.matches, { now: at, emailed: true }));
      if (sender.dryRun) {
        await sender.send(email);
        return 'would-email';
      }
      let result = null;
      try {
        result = await sender.send({
          to: user.attributes.email,
          ...email,
          // Asking again never sends the same email twice
          idempotencyKey: `capeswap-alerts-${userId}-${at}`,
        });
      } catch (e) {
        return 'send-failed';
      }
      if (result?.ok) {
        return 'emailed';
      }
      if (result?.notSent && result.stop) {
        // The service took nothing, and not because of this email: the note is taken back,
        // so the member is told once the service sends again
        await save(user, state);
        haltedUntil = now() + HALT_MS;
        return { halted: result.stop };
      }
      // Refused for good, or nobody knows whether it went out: the note stays
      return 'send-failed';
    });

  const count = (counts, outcome) => {
    const key = typeof outcome === 'string' ? outcome : 'halted';
    return { ...counts, [key]: (counts[key] || 0) + 1 };
  };

  // ---------------- New and changed listings ---------------- //

  /**
   * Writes the finds down, member by member, and sends what is due.
   *
   * @param {Map<string, Array>} found member ID -> finds
   */
  const tell = async found => {
    let counts = {};
    let added = 0;
    for (const [userId, finds] of found) {
      const answer = await change(userId, state => {
        const next = core.withMatches(state, finds);
        return next.added > 0 ? { state: next.state, added: next.added } : { added: 0 };
      });
      if (answer.added > 0) {
        added += answer.added;
        counts = count(counts, await deliver(userId));
      }
    }
    return { added, counts };
  };

  const merge = (all, more) => {
    more.forEach((finds, userId) => all.set(userId, [...(all.get(userId) || []), ...finds]));
    return all;
  };

  /**
   * The event watcher's handler: listings that were listed or changed.
   *
   * @param {Object?} handlerOptions
   * @param {Function?} handlerOptions.uncheckedIds () => the listings whose listing checks
   *   failed in this look: they are left for the next look
   */
  const createHandler = ({ uncheckedIds = () => [] } = {}) => ({
    name: 'alerts',
    eventTypes: ['listing/created', 'listing/updated'],
    handle: async events => {
      const { live, changes } = readEvents(events);
      if (live.length === 0 && changes.length === 0) {
        return {};
      }
      const waitingForChecks = (uncheckedIds() || []).map(lower);
      const known = await members.fresh();
      if (known.size === 0) {
        return {};
      }
      let failed = 0;
      const found = new Map();
      const listings = new Map();
      const fresh = async id => {
        if (!listings.has(id)) {
          listings.set(id, await readListing(client, id));
        }
        return listings.get(id);
      };
      for (const id of live) {
        if (waitingForChecks.includes(id)) {
          continue;
        }
        try {
          const listing = await fresh(id);
          const check = buyableNow(listing, now());
          if (check.ok) {
            const at = new Date(now()).toISOString();
            merge(
              found,
              findsForNew(listing, known, { mature: check.mature, at, follows: followsOn })
            );
          }
        } catch (e) {
          failed += 1;
          write({ event: 'step-failed', step: 'new-listing', status: e?.status || null });
        }
      }
      for (const item of changes) {
        // A listing that was listed in the same look is told as new, not as changed
        if (live.includes(item.id)) {
          continue;
        }
        try {
          const listing = await fresh(item.id);
          const check = buyableNow(listing, now());
          const priceCents = priceCentsOf(listing?.attributes?.price);
          const still =
            check.ok &&
            (item.reason === core.REASON_DROP
              ? core.priceDropOf(item.before, priceCents) != null
              : item.reason === core.REASON_OFFER
              ? !!offersCore.heartsOfferOf(listing.attributes.metadata, { now: now() })
              : Number.isInteger(listing.stock) && listing.stock >= 1);
          if (still) {
            merge(
              found,
              findsForHearts(listing, known, item, { mature: check.mature, priceCents })
            );
          }
        } catch (e) {
          failed += 1;
          write({ event: 'step-failed', step: 'changed-listing', status: e?.status || null });
        }
      }
      let told = { added: 0, counts: {} };
      try {
        told = await tell(found);
      } catch (e) {
        failed += 1;
        write({ event: 'step-failed', step: 'tell', status: e?.status || null });
      }
      if (told.added > 0 || failed > 0) {
        write({
          event: 'finds',
          listed: live.length,
          changed: changes.length,
          members: found.size,
          added: told.added,
          ...told.counts,
          failed,
        });
      }
      return failed > 0 ? { failed } : {};
    },
  });

  /**
   * The look at waiting emails: a find whose alert had an email less than a day ago, or whose
   * member had 3 emails that day, goes out once its time has come.
   */
  const sweep = async () => {
    const known = await members.read();
    let counts = {};
    for (const member of Array.from(known.values()).filter(m => m.waiting)) {
      if (now() < haltedUntil) {
        break;
      }
      try {
        counts = count(counts, await deliver(member.id));
      } catch (e) {
        counts = count(counts, 'failed');
      }
    }
    if (Object.keys(counts).length > 0) {
      write({ event: 'sweep', ...counts });
    }
    return counts;
  };

  // ---------------- What the member does ---------------- //

  /**
   * Saves an alert. { ok, id, existed, count } or { problem: 'limit' | 'nothing' | 'gone' }.
   *
   * @param {string} userId
   * @param {Object} alert { kind: 'search', query, label } | { kind: 'item', listingId }
   */
  const add = async (userId, alert) => {
    let wanted = null;
    if (alert?.kind === core.KIND_ITEM) {
      const listing = await readListing(client, alert.listingId);
      const item = listing && !listing.attributes.deleted ? core.itemOf(listing) : null;
      if (!item) {
        return { problem: 'nothing' };
      }
      wanted = {
        kind: core.KIND_ITEM,
        item,
        label: `${listing.attributes.title || ''}`.trim(),
        from: listing.id,
      };
    } else {
      const query = core.cleanQuery(alert?.query);
      if (!query) {
        return { problem: 'nothing' };
      }
      wanted = { kind: core.KIND_SEARCH, query, label: alert.label };
    }
    const answer = await change(userId, state => {
      const made = core.withAlert(state, wanted, { now: now() });
      return made.problem
        ? { problem: made.problem }
        : { state: made.state, id: made.id, existed: made.existed === true };
    });
    if (answer.gone || answer.problem) {
      return { problem: answer.problem || 'gone' };
    }
    return { ok: true, id: answer.id, existed: answer.existed, count: answer.state.saved.length };
  };

  const remove = async (userId, id) => {
    const answer = await change(userId, state =>
      state.saved.some(a => a.id === id) ? { state: core.withoutAlert(state, id) } : {}
    );
    return answer.gone ? { problem: 'gone' } : { ok: true, count: answer.state.saved.length };
  };

  const pause = async (userId, id, paused) => {
    const answer = await change(userId, state =>
      state.saved.some(a => a.id === id && a.paused !== (paused === true))
        ? { state: core.withPaused(state, id, paused) }
        : {}
    );
    return answer.gone ? { problem: 'gone' } : { ok: true };
  };

  return { add, remove, pause, deliver, sweep, createHandler, members, emails: !!sender };
};

// ================ The one this server uses ================ //

let shared = null;

/**
 * @returns {Object|null} null while alerts are off or the Integration API keys are not set
 */
const getAlerts = (env = process.env) => {
  if (!isAlertsOn(env)) {
    return null;
  }
  if (!shared) {
    const client = getIntegrationClient();
    if (!client) {
      return null;
    }
    shared = createAlerts({
      client,
      sender: createSender(env),
      env,
      postalAddress: emailSettings(env).postalAddress,
    });
  }
  return shared;
};

// Tests only: a stand-in service (or null to go back)
const setAlertsForTests = alerts => {
  shared = alerts;
};

/**
 * Is there anything for the event watcher to do for alerts?
 */
const alertsWanted = (env = process.env) => !!getAlerts(env);

/**
 * The event watcher's handler (see capeswapEvents/index.js).
 */
const createAlertsHandler = ({ env = process.env, uncheckedIds } = {}) =>
  getAlerts(env).createHandler({ uncheckedIds });

/**
 * Starts the look at waiting emails. Called once from server/index.js.
 *
 * @returns {{ stop: Function }|null} null while alerts are off or the keys are not set
 */
const startAlerts = (env = process.env) => {
  if (!isAlertsOn(env)) {
    return null;
  }
  const alerts = getAlerts(env);
  if (!alerts) {
    log({ event: 'off', reason: 'no-integration-keys' });
    return null;
  }
  const every = (rules().sweepMinutes || 15) * MINUTE_MS;
  const run = () =>
    alerts.sweep().catch(e => log({ event: 'sweep-failed', status: e?.status || null }));
  const first = setTimeout(run, FIRST_SWEEP_MS);
  const interval = setInterval(run, every);
  // Never keep the process alive just for this
  first.unref && first.unref();
  interval.unref && interval.unref();
  const email = emailSettings(env);
  log({
    event: 'started',
    // false: no email service is set, so finds show on the Alerts page only
    emails: alerts.emails,
    practiceRun: alerts.emails && email.provider === 'log',
  });
  return {
    stop: () => {
      clearTimeout(first);
      clearInterval(interval);
    },
  };
};

module.exports = {
  isAlertsOn,
  alertsWanted,
  createAlerts,
  createAlertsHandler,
  getAlerts,
  setAlertsForTests,
  startAlerts,
  readEvents,
  readListing,
  buyableNow,
  findsForNew,
  findsForHearts,
};
