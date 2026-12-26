/**
 * CapeSwap Seller invite reward (22 features, 29): who invited whom, and the reward.
 *
 * Every seller has an invite link with their user ID in it. A new member who signed up
 * through it is saved as "invited by" that seller. When the invited seller has completed
 * enough sales (3), both sellers pay a lower fee (5%) for a while (60 days). The numbers are
 * in src/config/configFeatures22.js.
 *
 * Who invited whom is in each member's private data, with a check code that only this server can
 * make (capeswapPrivate/memberNotes.js). A note that was changed or taken away earns nothing:
 *   - on the invited seller: capeswapInvite { by, at, rewardedAt? }
 *   - on the inviter: capeswapInvited { [invited user's ID]: { at, sales, rewardedAt? } }
 * In user metadata, which everyone can read and only this server can write:
 *   - on both, once earned: capeswapFeeBreak { until }, which the price lines read
 *     (server/api-util/capeswapDeals/resolve.js)
 *
 * The admin notebook keeps two counts for the admin page: links used and rewards given.
 */
const configFeatures22 = require('../../../src/config/configFeatures22');
const core = require('../../../src/util/capeswapDealsCore');
const { isCompletedOrder } = require('../../../src/util/capeswapSellerStatsCore');
const { fetchSellerOrders } = require('../capeswapSellerStats/recountSeller');
const { oneAtATime } = require('../capeswapMembership/members');
const { noteChanges, readNote, wasSaved } = require('../capeswapPrivate/memberNotes');
const { isUuid } = require('./creatorStore');

const STATS_KEY = 'capeswapInviteStats';
const DAY_MS = 24 * 60 * 60 * 1000;

const idOf = ref => (ref && typeof ref === 'object' ? ref.uuid || ref.id : ref) || null;

const log = entry => {
  console.log(`[capeswap-invites] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const metadataOf = user => user?.attributes?.profile?.metadata || {};

const inviteOf = (user, env) => {
  const saved = readNote(user, core.INVITE_KEY, env).value;
  return saved && isUuid(saved.by) ? saved : null;
};

// null when the inviter changed the list or took it away: nothing is built on it any more
const invitedOf = (user, env) => {
  const { value, isBroken } = readNote(user, core.INVITED_KEY, env);
  if (isBroken) {
    return null;
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
};

// Saves notes on a member, and metadata that belongs to the same change
const saveNotes = (client, user, notes, env, metadata = {}) => {
  const id = idOf(user.id);
  const changes = noteChanges(user, notes, env);
  return oneAtATime(id, () =>
    client.post('users/update_profile', {
      id,
      privateData: changes.privateData,
      metadata: { ...changes.metadata, ...metadata },
    })
  );
};

const countStat = async (keeper, name) => {
  if (!keeper) {
    return;
  }
  try {
    await keeper.update(STATS_KEY, current => ({
      ...(current || {}),
      [name]: (Number.isInteger(current?.[name]) ? current[name] : 0) + 1,
    }));
  } catch (e) {
    log({ event: 'stat-not-saved', name, status: e?.status || null });
  }
};

/**
 * The two counts for the admin page: { claimed, rewarded }.
 */
const readStats = async keeper => {
  const saved = keeper ? await keeper.read(STATS_KEY) : null;
  const count = name => (Number.isInteger(saved?.[name]) ? saved[name] : 0);
  return { claimed: count('claimed'), rewarded: count('rewarded') };
};

/**
 * Save "this new member was invited by that seller". It only counts for a new account that
 * has no inviter yet, and never for one's own link.
 *
 * @param {Object} params
 * @param {Object|null} params.client the Integration API client
 * @param {Object|null} params.keeper the admin notebook
 * @param {Object} params.user the signed-in user, as the SDK's currentUser.show gives it
 * @param {string} params.inviterId the user ID from the invite link
 * @param {Date?} params.now
 * @param {Object?} params.settings defaults to src/config/configFeatures22.js
 * @param {Object?} params.env
 * @returns {Promise<{ ok: boolean, error?: string, already?: boolean }>}
 */
const claimInvite = async params => {
  const { client, keeper, user, inviterId, now = new Date(), settings = configFeatures22 } = params;
  const { env = process.env } = params;
  const userId = idOf(user?.id);
  if (!client) {
    return { ok: false, error: 'setup-needed' };
  }
  if (!userId || !isUuid(inviterId) || inviterId.toLowerCase() === `${userId}`.toLowerCase()) {
    return { ok: false, error: 'bad-request' };
  }
  // Also when the member changed the note or took it away: one invite for an account, ever
  if (wasSaved(user, core.INVITE_KEY, env)) {
    return { ok: true, already: true };
  }
  const createdAt = new Date(user?.attributes?.createdAt).getTime();
  if (!(now.getTime() - createdAt <= settings.inviteClaimDays * DAY_MS)) {
    return { ok: false, error: 'too-late' };
  }
  let inviter = null;
  try {
    inviter = (await client.get('users/show', { id: inviterId }))?.data || null;
  } catch (e) {
    if (e?.status !== 404) {
      throw e;
    }
  }
  const gone = !inviter || inviter.attributes?.banned || inviter.attributes?.deleted;
  const invited = gone ? null : invitedOf(inviter, env);
  if (!invited || Object.keys(invited).length >= settings.inviteMaxInvited) {
    return { ok: false, error: 'not-found' };
  }
  const at = now.toISOString();
  await saveNotes(client, user, { [core.INVITE_KEY]: { by: idOf(inviter.id), at } }, env);
  await saveNotes(
    client,
    inviter,
    { [core.INVITED_KEY]: { ...invited, [userId]: { at, sales: 0 } } },
    env
  );
  await countStat(keeper, 'claimed');
  log({ event: 'claimed' });
  return { ok: true };
};

/**
 * After one of a seller's orders completed: if that seller was invited, count their sales
 * again and, at the 3rd, give both sellers the lower fee. Safe to run twice for the same
 * order: each seller's reward is saved together with its own "done" mark.
 *
 * A sale to the inviter does not count, so two accounts can't earn the reward by buying
 * from each other.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {Object|null} params.keeper the admin notebook
 * @param {string} params.sellerId the seller of the completed order
 * @param {Date?} params.now
 * @param {Object?} params.settings defaults to src/config/configFeatures22.js
 * @param {Object?} params.env
 * @returns {Promise<Object>} { invited: false } or { sales, rewarded }
 */
const onSaleCompleted = async params => {
  const { client, keeper, sellerId, now = new Date(), settings = configFeatures22 } = params;
  const { env = process.env } = params;
  const seller = (await client.get('users/show', { id: sellerId }))?.data;
  const sellerMetadata = metadataOf(seller);
  const invite = inviteOf(seller, env);
  if (!invite) {
    return { invited: false };
  }
  const inviter = (await client.get('users/show', { id: invite.by }))?.data;
  const inviterMetadata = metadataOf(inviter);
  const invited = inviter ? invitedOf(inviter, env) : null;
  const entry = invited?.[sellerId] || { at: invite.at, sales: 0 };
  if (invite.rewardedAt && entry.rewardedAt) {
    return { invited: true, rewarded: true, done: true };
  }

  const { txs } = await fetchSellerOrders(client, sellerId);
  // Money rule: the invite reward counts completed orders, as before (fix round 2 left it as it was)
  const sales = txs.filter(
    tx => isCompletedOrder(tx) && idOf(tx?.relationships?.customer?.data?.id) !== invite.by
  ).length;
  const earned = sales >= settings.inviteSalesNeeded;
  const at = now.toISOString();

  // The inviter: the progress, and the reward together with its "done" mark
  if (invited && !entry.rewardedAt && (earned || entry.sales !== sales)) {
    await saveNotes(
      client,
      inviter,
      {
        [core.INVITED_KEY]: {
          ...invited,
          [sellerId]: { ...entry, sales, ...(earned ? { rewardedAt: at } : {}) },
        },
      },
      env,
      earned
        ? {
            [core.FEE_BREAK_KEY]: {
              until: core.extendedFeeBreakUntil(inviterMetadata, settings, now),
            },
          }
        : {}
    );
  }
  // The invited seller
  if (earned && !invite.rewardedAt) {
    await saveNotes(client, seller, { [core.INVITE_KEY]: { ...invite, rewardedAt: at } }, env, {
      [core.FEE_BREAK_KEY]: { until: core.extendedFeeBreakUntil(sellerMetadata, settings, now) },
    });
    await countStat(keeper, 'rewarded');
    log({ event: 'rewarded', sales });
  }
  return { invited: true, sales, rewarded: earned };
};

module.exports = { STATS_KEY, inviteOf, invitedOf, readStats, claimInvite, onSaleCompleted };
