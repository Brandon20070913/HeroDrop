/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): who follows whom, and each seller's
 * follower count.
 *
 * Where it is kept: the sellers a member follows are one short list in the private part of
 * that member's own account (privateData.capeswapFollowing, see
 * src/util/capeswapFollowsCore.js). Only this server writes it.
 *
 * What a seller can learn: how many members follow them. That number is counted here, from
 * every member's list, and kept in this server's memory. No list of followers is ever built
 * for a seller, sent to a browser or written to a log.
 *
 * Blocks: a member who has a block with a seller (either way) cannot follow that seller, and a
 * new block ends a follow between the two, both ways (endBetween, called from the block
 * address in server/api/capeswapSafety.js).
 *
 * This server's memory is used for two things: one member's changes run one after another,
 * and the follower counts. Both assume ONE running server, which is how staging runs.
 *
 * Every log line is "[capeswap-follows] {...}" with counts only: never a name or an ID.
 */
const settings = require('../../../src/config/configCapeSwapBuying');
const core = require('../../../src/util/capeswapFollowsCore');
const { getIntegrationClient } = require('../capeswapIntegration');
const { isBuyingOn } = require('../capeswapBuying/switches');

const MINUTE_MS = 60 * 1000;
const PER_PAGE = 100;
const MAX_PAGES = 100;

const rules = () => settings.follows || {};
const lower = value => `${value}`.toLowerCase();

const log = entry => {
  console.log(`[capeswap-follows] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const isFollowsOn = (env = process.env) => isBuyingOn('followSellers', env);

/**
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {Function?} options.now () => milliseconds
 * @param {number?} options.maxAgeMs how old the follower counts may be before they are counted
 *   again
 * @param {Function?} options.log
 */
const createFollows = options => {
  const {
    client,
    now = () => Date.now(),
    maxAgeMs = (rules().countEveryMinutes || 30) * MINUTE_MS,
    log: write = log,
  } = options;

  // ---------------- Follower counts ---------------- //

  // seller ID -> the IDs of their followers. For counting only.
  let followers = null;
  let readAt = null;
  let reading = null;

  const read = () => {
    if (reading) {
      return reading;
    }
    reading = (async () => {
      const users = [];
      let page = 1;
      let totalPages = 1;
      while (page <= totalPages && page <= MAX_PAGES) {
        const response = await client.get('users/query', { page, perPage: PER_PAGE });
        totalPages = response?.meta?.totalPages || 1;
        (response?.data || []).forEach(user => users.push(user));
        page += 1;
      }
      followers = core.followersBySeller(users);
      readAt = now();
      write({
        event: 'counted',
        members: users.length,
        followedSellers: followers.size,
        capped: totalPages > MAX_PAGES,
      });
      return followers;
    })();
    const done = () => {
      reading = null;
    };
    reading.then(done, done);
    return reading;
  };

  const fresh = async () => (readAt == null || now() - readAt >= maxAgeMs ? read() : followers);

  /**
   * How many members follow this seller. null when it cannot be counted right now.
   */
  const countOf = async sellerId => {
    try {
      const counted = await fresh();
      return counted.get(lower(sellerId))?.size || 0;
    } catch (e) {
      write({ event: 'count-failed', status: e?.status || null });
      return null;
    }
  };

  // A follow made or ended here counts at once
  const remember = (sellerId, followerId, on) => {
    if (!followers) {
      return;
    }
    const known = followers.get(sellerId);
    if (on) {
      followers.set(sellerId, (known || new Set()).add(followerId));
    } else if (known) {
      known.delete(followerId);
    }
  };

  // ---------------- One member's changes, one after another ---------------- //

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

  const readUser = async id => {
    try {
      const response = await client.get('users/show', { id });
      return response?.data || null;
    } catch (e) {
      if (e?.status === 404) {
        return null;
      }
      throw e;
    }
  };
  const privateDataOf = user => user?.attributes?.profile?.privateData || {};
  const save = (userId, list) =>
    client.post('users/update_profile', {
      id: userId,
      privateData: { [core.FOLLOWING_KEY]: list },
    });

  /**
   * The member starts following a seller.
   *
   * @returns {Promise<Object>} { ok, count, existed } or { problem }: 'self', 'gone' (the
   *   member's account is gone), 'not-found' (no such seller, or banned or deleted), 'blocked'
   *   (a block between the two, either way), 'limit' (100 sellers)
   */
  const follow = (followerRef, sellerRef) => {
    const followerId = lower(followerRef);
    const sellerId = lower(sellerRef);
    if (followerId === sellerId) {
      return Promise.resolve({ problem: 'self' });
    }
    return inTurn(followerId, async () => {
      const [me, seller] = await Promise.all([readUser(followerId), readUser(sellerId)]);
      if (!me) {
        return { problem: 'gone' };
      }
      if (!seller || seller.attributes?.deleted || seller.attributes?.banned) {
        return { problem: 'not-found' };
      }
      if (
        core.blockedWith(privateDataOf(me)).includes(sellerId) ||
        core.blockedWith(privateDataOf(seller)).includes(followerId)
      ) {
        write({ event: 'refused', why: 'blocked' });
        return { problem: 'blocked' };
      }
      const next = core.withFollow(core.followingOf(privateDataOf(me)), sellerId);
      if (next.problem) {
        return { problem: next.problem };
      }
      if (!next.existed) {
        await save(followerId, next.list);
        write({ event: 'followed', following: next.list.length });
      }
      remember(sellerId, followerId, true);
      return { ok: true, count: next.list.length, existed: next.existed };
    });
  };

  /**
   * The member stops following a seller. Fine when they did not follow them.
   *
   * @returns {Promise<Object>} { ok, count, removed } or { problem: 'gone' }
   */
  const unfollow = (followerRef, sellerRef) => {
    const followerId = lower(followerRef);
    const sellerId = lower(sellerRef);
    return inTurn(followerId, async () => {
      const me = await readUser(followerId);
      if (!me) {
        return { problem: 'gone' };
      }
      const list = core.followingOf(privateDataOf(me));
      const next = core.withoutFollow(list, sellerId);
      const removed = next !== list;
      if (removed) {
        await save(followerId, next);
        write({ event: 'unfollowed', following: next.length });
      }
      remember(sellerId, followerId, false);
      return { ok: true, count: next.length, removed };
    });
  };

  /**
   * After a block: a follow between the two ends, both ways. It never throws, so it can never
   * get in the way of the block itself.
   *
   * @returns {Promise<{ removed: number, failed: number }>}
   */
  const endBetween = async (aRef, bRef) => {
    const pairs = [[aRef, bRef], [bRef, aRef]];
    const answers = await Promise.all(
      pairs.map(([followerId, sellerId]) =>
        unfollow(followerId, sellerId).then(
          answer => (answer.removed ? 'removed' : 'nothing'),
          () => 'failed'
        )
      )
    );
    const removed = answers.filter(a => a === 'removed').length;
    const failed = answers.filter(a => a === 'failed').length;
    if (removed > 0 || failed > 0) {
      write({ event: 'ended-by-block', removed, failed });
    }
    return { removed, failed };
  };

  return { follow, unfollow, endBetween, countOf, read };
};

// ================ The one this server uses ================ //

let shared = null;

/**
 * @returns {Object|null} null while FOLLOW_SELLERS is off or the Integration API keys are not
 *   set
 */
const getFollows = (env = process.env) => {
  if (!isFollowsOn(env)) {
    return null;
  }
  if (!shared) {
    const client = getIntegrationClient();
    if (!client) {
      return null;
    }
    shared = createFollows({ client });
  }
  return shared;
};

// Tests only: a stand-in service (or null to go back)
const setFollowsForTests = follows => {
  shared = follows;
};

/**
 * For the block address: ends a follow between the two people, in the background. Nothing
 * happens while FOLLOW_SELLERS is off.
 *
 * @returns {Promise<Object|null>} never rejects
 */
const endFollowsAfterBlock = ({ blockerId, targetId, env = process.env }) => {
  const service = getFollows(env);
  if (!service || !core.isId(blockerId) || !core.isId(targetId)) {
    return Promise.resolve(null);
  }
  return service.endBetween(blockerId, targetId).catch(() => null);
};

module.exports = {
  isFollowsOn,
  createFollows,
  getFollows,
  setFollowsForTests,
  endFollowsAfterBlock,
};
