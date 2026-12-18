/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): following, unfollowing, blocks and the
 * follower count, with a fake Sharetribe.
 */
const core = require('../../../src/util/capeswapFollowsCore');
const {
  createFollows,
  endFollowsAfterBlock,
  getFollows,
  isFollowsOn,
  setFollowsForTests,
} = require('./index');

const id = n => `00000000-0000-4000-8000-${`${n}`.padStart(12, '0')}`;
const ANN = id(1);
const BEN = id(2);
const SELLER = id(10);
const OTHER = id(11);
const MINUTE = 60 * 1000;

const member = (userId, privateData = {}, more = {}) => ({
  id: userId,
  attributes: { banned: false, deleted: false, ...more, profile: { privateData } },
});
const following = (...ids) => ({ [core.FOLLOWING_KEY]: ids });

/**
 * A small Sharetribe: members in memory. A saved profile changes the member, the way the real
 * one merges private data key by key.
 */
const world = (users = [], { perPage = 100 } = {}) => {
  const people = users.reduce((all, u) => ({ ...all, [u.id]: u }), {});
  const posts = [];
  const notFound = () => Object.assign(new Error('not found'), { status: 404 });
  const client = {
    get: jest.fn(async (path, query) => {
      if (path === 'users/query') {
        const all = Object.values(people);
        const size = Math.min(query.perPage, perPage);
        const start = (query.page - 1) * size;
        return {
          data: all.slice(start, start + size),
          meta: { totalPages: Math.max(1, Math.ceil(all.length / size)) },
        };
      }
      if (path === 'users/show') {
        if (!people[query.id]) {
          throw notFound();
        }
        return { data: people[query.id] };
      }
      throw new Error(`unexpected read: ${path}`);
    }),
    post: jest.fn(async (path, body) => {
      posts.push({ path, body });
      const user = people[body.id];
      user.attributes.profile.privateData = {
        ...user.attributes.profile.privateData,
        ...body.privateData,
      };
      return { data: user };
    }),
  };
  const listOf = userId => core.followingOf(people[userId].attributes.profile.privateData);
  return { client, posts, people, listOf };
};

const setup = (users, options = {}) => {
  const w = world(users, options);
  const lines = [];
  let time = Date.parse('2026-12-18T10:00:00.000Z');
  const follows = createFollows({
    client: w.client,
    now: () => time,
    log: entry => lines.push(entry),
    maxAgeMs: 30 * MINUTE,
  });
  return {
    ...w,
    follows,
    lines,
    wait: ms => {
      time += ms;
    },
  };
};

describe('the switch', () => {
  it('is on only when FOLLOW_SELLERS is the word true', () => {
    expect(isFollowsOn({})).toBe(false);
    expect(isFollowsOn({ FOLLOW_SELLERS: 'yes' })).toBe(false);
    expect(isFollowsOn({ FOLLOW_SELLERS: 'true' })).toBe(true);
  });

  it('has no service while it is off', () => {
    expect(getFollows({})).toBeNull();
  });
});

describe('following a seller', () => {
  it("writes the seller on the member's own list", async () => {
    const t = setup([member(ANN), member(SELLER)]);
    const answer = await t.follows.follow(ANN, SELLER);
    expect(answer).toEqual({ ok: true, count: 1, existed: false });
    expect(t.listOf(ANN)).toEqual([SELLER]);
    // One save, to the member's own account, with nothing else in it
    expect(t.posts).toEqual([
      { path: 'users/update_profile', body: { id: ANN, privateData: following(SELLER) } },
    ]);
  });

  it('adds to the sellers the member follows already, the newest last', async () => {
    const t = setup([member(ANN, following(OTHER)), member(SELLER), member(OTHER)]);
    await t.follows.follow(ANN, SELLER);
    expect(t.listOf(ANN)).toEqual([OTHER, SELLER]);
  });

  it('saves nothing when the member follows the seller already', async () => {
    const t = setup([member(ANN, following(SELLER)), member(SELLER)]);
    expect(await t.follows.follow(ANN, SELLER)).toEqual({ ok: true, count: 1, existed: true });
    expect(t.posts).toHaveLength(0);
  });

  it('reads capital letters in an ID as the same member', async () => {
    const t = setup([member(ANN), member(SELLER)]);
    await t.follows.follow(ANN, SELLER.toUpperCase());
    expect(t.listOf(ANN)).toEqual([SELLER]);
  });

  it('refuses following yourself, without asking Sharetribe', async () => {
    const t = setup([member(ANN)]);
    expect(await t.follows.follow(ANN, ANN)).toEqual({ problem: 'self' });
    expect(t.client.get).not.toHaveBeenCalled();
  });

  it('refuses a seller who does not exist, is banned or is deleted', async () => {
    const t = setup([
      member(ANN),
      member(SELLER, {}, { banned: true }),
      member(OTHER, {}, { deleted: true }),
    ]);
    expect(await t.follows.follow(ANN, id(999))).toEqual({ problem: 'not-found' });
    expect(await t.follows.follow(ANN, SELLER)).toEqual({ problem: 'not-found' });
    expect(await t.follows.follow(ANN, OTHER)).toEqual({ problem: 'not-found' });
    expect(t.posts).toHaveLength(0);
  });

  it('says the account is gone when the member no longer exists', async () => {
    const t = setup([member(SELLER)]);
    expect(await t.follows.follow(ANN, SELLER)).toEqual({ problem: 'gone' });
  });

  it('refuses the 101st seller', async () => {
    const many = Array.from({ length: 100 }, (_, i) => id(1000 + i));
    const t = setup([member(ANN, following(...many)), member(SELLER)]);
    expect(await t.follows.follow(ANN, SELLER)).toEqual({ problem: 'limit' });
    expect(t.posts).toHaveLength(0);
  });

  it('passes a Sharetribe failure on, so the page can say it did not work', async () => {
    const t = setup([member(ANN), member(SELLER)]);
    t.client.post.mockRejectedValueOnce(Object.assign(new Error('down'), { status: 500 }));
    await expect(t.follows.follow(ANN, SELLER)).rejects.toThrow('down');
    expect(t.listOf(ANN)).toEqual([]);
    // The next try works
    expect((await t.follows.follow(ANN, SELLER)).ok).toBe(true);
  });

  it('runs two changes of one member one after another, so neither is lost', async () => {
    const t = setup([member(ANN), member(SELLER), member(OTHER)]);
    await Promise.all([t.follows.follow(ANN, SELLER), t.follows.follow(ANN, OTHER)]);
    expect(t.listOf(ANN)).toEqual([SELLER, OTHER]);
  });
});

describe('a blocked member cannot follow', () => {
  it('refuses when the seller blocked the member', async () => {
    const t = setup([member(ANN), member(SELLER, { capeswapBlocked: [ANN] })]);
    expect(await t.follows.follow(ANN, SELLER)).toEqual({ problem: 'blocked' });
    expect(t.posts).toHaveLength(0);
    expect(t.listOf(ANN)).toEqual([]);
  });

  it('refuses when only the copy on the member says the seller blocked them', async () => {
    const t = setup([member(ANN, { capeswapBlockedBy: [SELLER] }), member(SELLER)]);
    expect(await t.follows.follow(ANN, SELLER)).toEqual({ problem: 'blocked' });
  });

  it('refuses when the member blocked the seller', async () => {
    const t = setup([member(ANN, { capeswapBlocked: [SELLER] }), member(SELLER)]);
    expect(await t.follows.follow(ANN, SELLER)).toEqual({ problem: 'blocked' });
    const copyOnly = setup([member(ANN), member(SELLER, { capeswapBlockedBy: [ANN] })]);
    expect(await copyOnly.follows.follow(ANN, SELLER)).toEqual({ problem: 'blocked' });
  });

  it("is not stopped by somebody else's block", async () => {
    const t = setup([member(ANN), member(BEN), member(SELLER, { capeswapBlocked: [BEN] })]);
    expect((await t.follows.follow(ANN, SELLER)).ok).toBe(true);
  });

  it('never writes down who was refused', async () => {
    const t = setup([member(ANN), member(SELLER, { capeswapBlocked: [ANN] })]);
    await t.follows.follow(ANN, SELLER);
    expect(t.lines).toEqual([{ event: 'refused', why: 'blocked' }]);
  });
});

describe('unfollowing', () => {
  it('takes the seller off the list and keeps the others', async () => {
    const t = setup([member(ANN, following(SELLER, OTHER)), member(SELLER)]);
    expect(await t.follows.unfollow(ANN, SELLER)).toEqual({ ok: true, count: 1, removed: true });
    expect(t.listOf(ANN)).toEqual([OTHER]);
  });

  it('is fine, and saves nothing, when the member did not follow the seller', async () => {
    const t = setup([member(ANN, following(OTHER))]);
    expect(await t.follows.unfollow(ANN, SELLER)).toEqual({ ok: true, count: 1, removed: false });
    expect(t.posts).toHaveLength(0);
  });

  it('works for a seller who is gone, banned or deleted', async () => {
    const t = setup([member(ANN, following(SELLER, id(999)))]);
    expect((await t.follows.unfollow(ANN, id(999))).removed).toBe(true);
    expect((await t.follows.unfollow(ANN, SELLER)).removed).toBe(true);
    expect(t.listOf(ANN)).toEqual([]);
  });
});

describe('a block ends a follow', () => {
  it('removes the blocked member from following the one who blocked them', async () => {
    const t = setup([member(ANN, following(SELLER, OTHER)), member(SELLER)]);
    expect(await t.follows.endBetween(SELLER, ANN)).toEqual({ removed: 1, failed: 0 });
    expect(t.listOf(ANN)).toEqual([OTHER]);
  });

  it('removes a follow the other way too', async () => {
    const t = setup([member(ANN, following(SELLER)), member(SELLER, following(ANN))]);
    expect(await t.follows.endBetween(SELLER, ANN)).toEqual({ removed: 2, failed: 0 });
    expect(t.listOf(ANN)).toEqual([]);
    expect(t.listOf(SELLER)).toEqual([]);
  });

  it('saves nothing when neither followed the other', async () => {
    const t = setup([member(ANN), member(SELLER)]);
    expect(await t.follows.endBetween(SELLER, ANN)).toEqual({ removed: 0, failed: 0 });
    expect(t.posts).toHaveLength(0);
    expect(t.lines).toEqual([]);
  });

  it('never throws, so it cannot get in the way of the block', async () => {
    const t = setup([member(ANN, following(SELLER)), member(SELLER)]);
    t.client.post.mockRejectedValue(Object.assign(new Error('down'), { status: 500 }));
    expect(await t.follows.endBetween(SELLER, ANN)).toEqual({ removed: 0, failed: 1 });
  });

  it('does nothing from the block address while FOLLOW_SELLERS is off', async () => {
    const fake = { endBetween: jest.fn(async () => ({ removed: 1, failed: 0 })) };
    setFollowsForTests(fake);
    expect(await endFollowsAfterBlock({ blockerId: SELLER, targetId: ANN, env: {} })).toBeNull();
    expect(fake.endBetween).not.toHaveBeenCalled();
    setFollowsForTests(null);
  });

  it('ends the follows from the block address while it is on, and swallows a failure', async () => {
    const env = { FOLLOW_SELLERS: 'true' };
    const fake = { endBetween: jest.fn(async () => ({ removed: 1, failed: 0 })) };
    setFollowsForTests(fake);
    expect(await endFollowsAfterBlock({ blockerId: SELLER, targetId: ANN, env })).toEqual({
      removed: 1,
      failed: 0,
    });
    expect(fake.endBetween).toHaveBeenCalledWith(SELLER, ANN);
    fake.endBetween.mockRejectedValueOnce(new Error('down'));
    expect(await endFollowsAfterBlock({ blockerId: SELLER, targetId: ANN, env })).toBeNull();
    // Not a member ID: nothing is asked
    fake.endBetween.mockClear();
    expect(await endFollowsAfterBlock({ blockerId: 'x', targetId: ANN, env })).toBeNull();
    expect(fake.endBetween).not.toHaveBeenCalled();
    setFollowsForTests(null);
  });
});

describe("a seller's follower count", () => {
  it('counts the members who follow the seller', async () => {
    const t = setup([
      member(SELLER),
      member(ANN, following(SELLER)),
      member(BEN, following(SELLER, OTHER)),
      member(OTHER),
    ]);
    expect(await t.follows.countOf(SELLER)).toBe(2);
    expect(await t.follows.countOf(OTHER)).toBe(1);
    expect(await t.follows.countOf(ANN)).toBe(0);
  });

  it('reads every page of members', async () => {
    const fans = Array.from({ length: 7 }, (_, i) => member(id(500 + i), following(SELLER)));
    const t = setup([member(SELLER), ...fans], { perPage: 3 });
    expect(await t.follows.countOf(SELLER)).toBe(7);
    expect(t.client.get.mock.calls.filter(c => c[0] === 'users/query')).toHaveLength(3);
  });

  it('counts a follow and an unfollow made here at once, without reading everyone again', async () => {
    const t = setup([member(SELLER), member(ANN), member(BEN, following(SELLER))]);
    expect(await t.follows.countOf(SELLER)).toBe(1);
    await t.follows.follow(ANN, SELLER);
    expect(await t.follows.countOf(SELLER)).toBe(2);
    await t.follows.unfollow(BEN, SELLER);
    expect(await t.follows.countOf(SELLER)).toBe(1);
    expect(t.client.get.mock.calls.filter(c => c[0] === 'users/query')).toHaveLength(1);
  });

  it('counts everyone again once the count is 30 minutes old', async () => {
    const t = setup([member(SELLER), member(ANN, following(SELLER))]);
    expect(await t.follows.countOf(SELLER)).toBe(1);
    // A follow saved somewhere else
    t.people[BEN] = member(BEN, following(SELLER));
    t.wait(29 * MINUTE);
    expect(await t.follows.countOf(SELLER)).toBe(1);
    t.wait(2 * MINUTE);
    expect(await t.follows.countOf(SELLER)).toBe(2);
  });

  it('does not count a blocked follow, a banned follower or a self-follow', async () => {
    const t = setup([
      member(SELLER, { capeswapBlocked: [ANN], ...following(SELLER) }),
      member(ANN, following(SELLER)),
      member(BEN, following(SELLER), { banned: true }),
    ]);
    expect(await t.follows.countOf(SELLER)).toBe(0);
  });

  it('drops a follower from the count when a block ends their follow', async () => {
    const t = setup([member(SELLER), member(ANN, following(SELLER))]);
    expect(await t.follows.countOf(SELLER)).toBe(1);
    await t.follows.endBetween(SELLER, ANN);
    expect(await t.follows.countOf(SELLER)).toBe(0);
  });

  it('is null, not a wrong number, when the members cannot be read', async () => {
    const t = setup([member(SELLER)]);
    t.client.get.mockRejectedValueOnce(Object.assign(new Error('down'), { status: 503 }));
    expect(await t.follows.countOf(SELLER)).toBeNull();
    // And it is counted the next time
    expect(await t.follows.countOf(SELLER)).toBe(0);
  });

  it('logs counts only, never a member', async () => {
    const t = setup([member(SELLER), member(ANN)]);
    await t.follows.countOf(SELLER);
    await t.follows.follow(ANN, SELLER);
    await t.follows.unfollow(ANN, SELLER);
    const text = JSON.stringify(t.lines);
    expect(text).not.toContain(ANN);
    expect(text).not.toContain(SELLER);
    expect(t.lines.map(l => l.event)).toEqual(['counted', 'followed', 'unfollowed']);
  });
});
