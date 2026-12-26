/**
 * CapeSwap memberships: moves the billing records of members who joined before December 24, 2026
 * from metadata, which everyone can read, to privateData (record.js says why and where).
 *
 * It runs by itself a few minutes after the server starts: it reads the accounts, moves each
 * record it finds and takes the public copy away in the same write. The perks (premium, gold)
 * are not touched, Stripe is not asked and nobody gets an email. It looks again every 10 minutes
 * until a look finds none: while a new version starts, the older one still runs for a moment and
 * may save one more public record.
 *
 * Nothing to switch on, and nothing to do again: with no public record left it only reads.
 */
const { getIntegrationClient } = require('../capeswapIntegration');
const { idOf } = require('../capeswapFirsts/integration');
const { eachUser, oneAtATime } = require('./members');
const { changesFor, hasPublicCopy, readMembership } = require('./record');

// Late enough that the older version, which runs on for a moment during a deploy, has stopped
const FIRST_LOOK_MS = 3 * 60 * 1000;
const NEXT_LOOK_MS = 10 * 60 * 1000;
const MAX_LOOKS = 6;

const defaultLog = entry => {
  // Counts only. Never a person, an ID or an amount.
  console.log(`[capeswap-membership-move] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * One look at every account.
 *
 * @param {Object} options { client, env? }
 * @returns {Promise<{ found: number, moved: number, failed: number }>}
 * @throws when the accounts can't be read
 */
const moveOnce = async ({ client, env = process.env }) => {
  const ids = [];
  await eachUser(client, user => {
    const id = idOf(user?.id);
    if (id && !user.attributes?.deleted && hasPublicCopy(user)) {
      ids.push(id);
    }
  });
  const counts = { found: ids.length, moved: 0, failed: 0 };
  for (const id of ids) {
    try {
      // In the member's queue, and read again there: a notice from Stripe may have just moved it
      await oneAtATime(id, async () => {
        const user = (await client.get('users/show', { id }))?.data;
        if (hasPublicCopy(user)) {
          const { membership } = readMembership(env, user);
          await client.post('users/update_profile', { id, ...changesFor(env, user, membership) });
        }
      });
      counts.moved += 1;
    } catch (e) {
      counts.failed += 1;
    }
  }
  return counts;
};

/**
 * Looks until nothing is left, at most MAX_LOOKS times.
 *
 * @param {Object} options { client, env?, log?, wait?, lookOnce? } lookOnce: another look at the
 *   accounts that answers the same counts (capeswapPrivate/move.js)
 * @returns {Promise<boolean>} true when no public record is left
 */
const moveAll = async ({
  client,
  env = process.env,
  log = defaultLog,
  wait,
  lookOnce = moveOnce,
}) => {
  for (let look = 1; look <= MAX_LOOKS; look += 1) {
    let counts = null;
    try {
      counts = await lookOnce({ client, env });
      log({ event: 'look', look, ...counts });
    } catch (e) {
      log({ event: 'failed', look, status: e?.status || null });
    }
    if (counts?.found === 0) {
      return true;
    }
    if (look < MAX_LOOKS) {
      await wait(NEXT_LOOK_MS);
    }
  }
  log({ event: 'stopped', reason: 'public records may be left; a restart looks again' });
  return false;
};

// Never keep the process alive just for this
const waitQuietly = ms =>
  new Promise(resolve => {
    const timer = setTimeout(resolve, ms);
    if (timer.unref) {
      timer.unref();
    }
  });

const startPrivateMove = (env = process.env) => {
  const client = getIntegrationClient();
  if (!client || !env.SHARETRIBE_INTEGRATION_CLIENT_SECRET) {
    return null;
  }
  return waitQuietly(FIRST_LOOK_MS).then(() => moveAll({ client, env, wait: waitQuietly }));
};

module.exports = { FIRST_LOOK_MS, MAX_LOOKS, moveAll, moveOnce, startPrivateMove, waitQuietly };
