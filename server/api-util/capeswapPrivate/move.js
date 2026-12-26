/**
 * CapeSwap private notes: takes the notes saved before December 27, 2026 out of metadata, which
 * everyone can read. Notes about a member go to their privateData (memberNotes.js, and the link
 * requests of capeswapSafety/links.js); notes about a listing are sealed (listingNotes.js).
 *
 * It runs by itself a few minutes after the server starts, like the move of the billing records
 * (capeswapMembership/privateMove.js), and in the same way: each note and its public copy change
 * in one write, nobody gets an email, no listing opens or closes, and it looks again every 10
 * minutes until a look finds nothing. With nothing left it only reads.
 */
const { getIntegrationClient } = require('../capeswapIntegration');
const { idOf } = require('../capeswapFirsts/integration');
const { eachUser, oneAtATime } = require('../capeswapMembership/members');
const { FIRST_LOOK_MS, moveAll, waitQuietly } = require('../capeswapMembership/privateMove');
const { scanListings } = require('../capeswapReview/listingScan');
const { publicRequestsMove } = require('../capeswapSafety/links');
const { publicNotesOf } = require('./listingNotes');
const { publicNotesMove } = require('./memberNotes');

const LISTING_STATES = 'draft,pendingApproval,published,closed';

const log = entry => {
  // Counts only. Never a person, a listing or what a note says.
  console.log(`[capeswap-notes-move] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * What to save on a member's account, or null when no note is public.
 */
const memberChanges = (user, env) => {
  const notes = publicNotesMove(user, env);
  const links = publicRequestsMove(user);
  return notes || links
    ? {
        privateData: { ...notes?.privateData, ...links?.privateData },
        metadata: { ...notes?.metadata, ...links?.metadata },
      }
    : null;
};

const moveMember = (client, id, env) =>
  // In the member's queue, and read again there: the site may have just saved a note
  oneAtATime(id, async () => {
    const user = (await client.get('users/show', { id }))?.data;
    const changes = memberChanges(user, env);
    if (changes) {
      await client.post('users/update_profile', { id, ...changes });
    }
  });

const moveListing = async (client, id) => {
  const listing = (await client.getAsSaved('listings/show', { id }))?.data;
  const metadata = publicNotesOf(listing);
  if (metadata) {
    // The client seals them
    await client.post('listings/update', { id, metadata });
  }
};

/**
 * One look at every account and every listing.
 *
 * @param {Object} options { client, env? } the client from createIntegrationClient
 * @returns {Promise<{ found: number, moved: number, failed: number }>}
 * @throws when the accounts or the listings can't be read
 */
const moveNotesOnce = async ({ client, env = process.env }) => {
  const moves = [];
  await eachUser(client, user => {
    const id = idOf(user?.id);
    if (id && !user.attributes?.deleted && memberChanges(user, env)) {
      moves.push(() => moveMember(client, id, env));
    }
  });
  const { data } = await scanListings(
    { get: client.getAsSaved },
    { states: LISTING_STATES, 'fields.listing': 'metadata' }
  );
  data
    .filter(listing => publicNotesOf(listing))
    .forEach(listing => moves.push(() => moveListing(client, idOf(listing.id))));

  const counts = { found: moves.length, moved: 0, failed: 0 };
  for (const move of moves) {
    try {
      await move();
      counts.moved += 1;
    } catch (e) {
      counts.failed += 1;
    }
  }
  return counts;
};

const startNotesMove = (env = process.env) => {
  const client = getIntegrationClient();
  if (!client || !env.SHARETRIBE_INTEGRATION_CLIENT_SECRET) {
    return null;
  }
  return waitQuietly(FIRST_LOOK_MS).then(() =>
    moveAll({ client, env, log, wait: waitQuietly, lookOnce: moveNotesOnce })
  );
};

module.exports = { memberChanges, moveNotesOnce, startNotesMove };
