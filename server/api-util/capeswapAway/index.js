/**
 * CapeSwap away mode (fix #34): opens a seller's listings again when their "away until" date
 * comes.
 *
 * How it runs: inside the site's own server, every 15 minutes (configCapeSwapAway.js), with
 * Sharetribe's Integration API (no extra package; the same small client as the seller numbers).
 * It reads the users, finds sellers whose date has come, opens the listings away mode closed
 * (never one a review or the In-Hand check keeps closed, and never one the seller closed
 * themselves), then removes "Away until" from the profile. If the server was down at that
 * moment, the next look after it starts does it.
 *
 * Off unless CAPESWAP_AWAY_MODE_ENABLED=true and the Integration API keys are set. While it's
 * off, the away settings don't show, so no seller can go away without coming back.
 */
const { getIntegrationClient, hasIntegrationKeys } = require('../capeswapIntegration');
const configAway = require('../../../src/config/configCapeSwapAway');
const core = require('./core');

const SWITCH_VAR = 'CAPESWAP_AWAY_MODE_ENABLED';
const FIRST_LOOK_DELAY_MS = 60 * 1000;
const USERS_PER_PAGE = 100;
const MAX_USER_PAGES = 100;

const log = entry => {
  console.log(`[capeswap-away] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const isOn = (env = process.env) => env[SWITCH_VAR] === 'true' && hasIntegrationKeys(env);

/**
 * Opens one seller's listings again and ends their away mode.
 *
 * @returns {Promise<{ reopened: number, keptClosed: number }>}
 */
const endAwayFor = async (client, user) => {
  const userId = user?.id && typeof user.id === 'object' ? user.id.uuid : user?.id;
  const ids = core.listingIdsOf(user?.attributes?.profile?.privateData);
  let reopened = 0;
  let keptClosed = 0;
  for (const id of ids) {
    try {
      const shown = await client.get('listings/show', { id, include: 'author' });
      const listing = shown?.data;
      // The list is in the seller's private data, which they can also write themselves, so only
      // their own listings are ever opened
      const authorRef = listing?.relationships?.author?.data?.id;
      const authorId = authorRef && typeof authorRef === 'object' ? authorRef.uuid : authorRef;
      if (!authorId || authorId !== userId) {
        continue;
      }
      if (core.shouldReopen(listing)) {
        await client.post('listings/open', { id });
        reopened += 1;
      } else if (listing?.attributes?.state === 'closed') {
        keptClosed += 1;
      }
    } catch (e) {
      if (!e || e.status !== 404) {
        throw e;
      }
    }
  }
  await client.post('users/update_profile', { id: userId, ...core.backProfile() });
  return { reopened, keptClosed };
};

/**
 * One look: every seller whose date has come.
 */
const lookOnce = async ({ client, now = Date.now() }) => {
  const due = [];
  for (let page = 1; page <= MAX_USER_PAGES; page += 1) {
    const res = await client.get('users/query', { perPage: USERS_PER_PAGE, page });
    (res?.data || []).filter(u => core.isDue(u, now)).forEach(u => due.push(u));
    if (page >= (res?.meta?.totalPages || 1)) {
      break;
    }
  }
  let sellers = 0;
  let failed = 0;
  let reopened = 0;
  let keptClosed = 0;
  for (const user of due) {
    try {
      const result = await endAwayFor(client, user);
      sellers += 1;
      reopened += result.reopened;
      keptClosed += result.keptClosed;
    } catch (e) {
      failed += 1;
    }
  }
  if (due.length > 0) {
    log({ event: 'back', sellers, listingsOpened: reopened, keptClosed, failed });
  }
  return { sellers, reopened, keptClosed, failed };
};

/**
 * Starts the looks. Called once from server/index.js.
 *
 * @returns {{ stop: Function }|null} null when away mode is off
 */
const startAwayMode = (env = process.env) => {
  if (!isOn(env)) {
    return null;
  }
  let running = false;
  const look = async () => {
    const client = getIntegrationClient();
    if (!client || running) {
      return;
    }
    running = true;
    try {
      await lookOnce({ client });
    } catch (e) {
      log({ event: 'look-failed', status: e?.status || null });
    } finally {
      running = false;
    }
  };
  const everyMs = (configAway.checkEveryMinutes || 15) * 60 * 1000;
  const first = setTimeout(look, FIRST_LOOK_DELAY_MS);
  const timer = setInterval(look, everyMs);
  first.unref?.();
  timer.unref?.();
  log({ event: 'on', everyMinutes: everyMs / 60000 });
  return {
    stop: () => {
      clearTimeout(first);
      clearInterval(timer);
    },
  };
};

module.exports = { isOn, startAwayMode, lookOnce, endAwayFor, SWITCH_VAR };
