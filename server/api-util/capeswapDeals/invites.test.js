/**
 * CapeSwap Seller invite reward (22 features, 29): who invited whom, and the reward.
 */
const { types } = require('sharetribe-flex-sdk');
const invites = require('./invites');
const { expectMemberNotesPrivate } = require('../capeswapPrivate/publicTestHelpers');

const { UUID } = types;

const INVITER = '6b1260c9-5fc6-4123-ac37-32b8a7061aaa';
const NEW_SELLER = '6b126070-7743-46ae-ae02-e562907cb120';
const BUYER = '6b126070-0000-4000-8000-00000000000b';
const now = new Date('2026-12-15T20:00:00Z');

// The server's own secret, for the check codes (capeswapPrivate/memberNotes.js)
const secretBefore = process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET;
beforeAll(() => {
  process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET = 'test-secret';
});
afterAll(() => {
  if (secretBefore === undefined) {
    delete process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET;
  } else {
    process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET = secretBefore;
  }
});

const sdkUser = (id, options = {}) => {
  const { createdAt = '2026-12-15T19:00:00Z', metadata = {}, privateData = {} } = options;
  return {
    id: new UUID(id),
    attributes: { createdAt: new Date(createdAt), profile: { metadata, privateData } },
  };
};

// A stand-in for the Integration API that keeps users' data like Sharetribe does (a save
// replaces the top-level keys it names, null takes one away, and the others stay)
const merged = (before, changes = {}) => {
  const after = { ...(before || {}), ...changes };
  Object.keys(changes).forEach(key => {
    if (changes[key] === null) {
      delete after[key];
    }
  });
  return after;
};
const fakeClient = ({ users = {}, orders = {} } = {}) => {
  const store = JSON.parse(JSON.stringify(users));
  const posts = [];
  return {
    store,
    posts,
    get: async (path, query) => {
      if (path === 'users/show') {
        const user = store[query.id];
        if (!user) {
          const error = new Error('not found');
          error.status = 404;
          throw error;
        }
        return {
          data: {
            id: query.id,
            attributes: {
              ...user.attributes,
              profile: { metadata: user.metadata || {}, privateData: user.privateData || {} },
            },
          },
        };
      }
      if (path === 'transactions/query') {
        return { data: orders[query.providerId] || [], included: [], meta: { totalPages: 1 } };
      }
      throw new Error(`unexpected ${path}`);
    },
    post: async (path, body) => {
      posts.push({ path, body });
      if (path === 'users/update_profile') {
        // Who invited whom is nobody else's business
        expectMemberNotesPrivate(body, [INVITER, NEW_SELLER, BUYER]);
        const user = store[body.id] || {};
        store[body.id] = {
          ...user,
          metadata: merged(user.metadata, body.metadata),
          privateData: merged(user.privateData, body.privateData),
        };
      }
      return { data: {} };
    },
  };
};

const fakeKeeper = () => {
  const notes = {};
  return {
    notes,
    read: async key => notes[key],
    update: async (key, change) => {
      const next = change(notes[key]);
      if (next !== undefined) {
        notes[key] = next;
      }
    },
  };
};

const sale = (customerId, last = 'transition/auto-complete') => ({
  attributes: { lastTransition: last, transitions: [{ transition: last }] },
  relationships: { customer: { data: { id: customerId } } },
});

describe('CapeSwap Seller invite reward: saving who invited whom', () => {
  it('saves the inviter on a new account, and the new seller on the inviter’s list', async () => {
    const client = fakeClient({ users: { [INVITER]: {} } });
    const keeper = fakeKeeper();
    const result = await invites.claimInvite({
      client,
      keeper,
      user: sdkUser(NEW_SELLER),
      inviterId: INVITER,
      now,
    });
    expect(result).toEqual({ ok: true });
    expect(client.store[NEW_SELLER].privateData.capeswapInvite).toEqual({
      by: INVITER,
      at: now.toISOString(),
    });
    expect(client.store[INVITER].privateData.capeswapInvited).toEqual({
      [NEW_SELLER]: { at: now.toISOString(), sales: 0 },
    });
    expect(await invites.readStats(keeper)).toEqual({ claimed: 1, rewarded: 0 });
  });

  it('never replaces an inviter, and never counts your own link', async () => {
    const client = fakeClient({ users: { [INVITER]: {} } });
    const already = sdkUser(NEW_SELLER, { metadata: { capeswapInvite: { by: BUYER, at: 'x' } } });
    expect(await invites.claimInvite({ client, user: already, inviterId: INVITER, now })).toEqual({
      ok: true,
      already: true,
    });
    expect(
      await invites.claimInvite({ client, user: sdkUser(INVITER), inviterId: INVITER, now })
    ).toEqual({ ok: false, error: 'bad-request' });
    expect(client.posts).toHaveLength(0);
  });

  it('only counts for an account made in the last 7 days', async () => {
    const client = fakeClient({ users: { [INVITER]: {} } });
    const old = sdkUser(NEW_SELLER, { createdAt: '2026-12-01T00:00:00Z' });
    expect(await invites.claimInvite({ client, user: old, inviterId: INVITER, now })).toEqual({
      ok: false,
      error: 'too-late',
    });
    expect(client.posts).toHaveLength(0);
  });

  it('refuses a link to nobody, a banned seller, text that is no ID, and a server without keys', async () => {
    const user = sdkUser(NEW_SELLER);
    const empty = fakeClient();
    expect(
      (await invites.claimInvite({ client: empty, user, inviterId: INVITER, now })).error
    ).toBe('not-found');
    const banned = fakeClient({ users: { [INVITER]: { attributes: { banned: true } } } });
    expect(
      (await invites.claimInvite({ client: banned, user, inviterId: INVITER, now })).error
    ).toBe('not-found');
    expect((await invites.claimInvite({ client: empty, user, inviterId: 'me', now })).error).toBe(
      'bad-request'
    );
    expect((await invites.claimInvite({ client: null, user, inviterId: INVITER, now })).error).toBe(
      'setup-needed'
    );
  });
});

describe('CapeSwap Seller invite reward: the reward', () => {
  const invited = at => ({
    [INVITER]: { metadata: { capeswapInvited: { [NEW_SELLER]: { at, sales: 0 } } } },
    [NEW_SELLER]: { metadata: { capeswapInvite: { by: INVITER, at } } },
  });
  const at = '2026-12-01T00:00:00.000Z';

  it('does nothing for a seller nobody invited', async () => {
    const client = fakeClient({ users: { [NEW_SELLER]: {} } });
    expect(await invites.onSaleCompleted({ client, sellerId: NEW_SELLER, now })).toEqual({
      invited: false,
    });
    expect(client.posts).toHaveLength(0);
  });

  it('shows the inviter the progress before the 3rd sale', async () => {
    const client = fakeClient({
      users: invited(at),
      orders: { [NEW_SELLER]: [sale(BUYER), sale(BUYER)] },
    });
    const result = await invites.onSaleCompleted({ client, sellerId: NEW_SELLER, now });
    expect(result).toEqual({ invited: true, sales: 2, rewarded: false });
    expect(client.store[INVITER].privateData.capeswapInvited[NEW_SELLER]).toEqual({ at, sales: 2 });
    expect(client.store[INVITER].metadata.capeswapFeeBreak).toBeUndefined();
    expect(client.store[NEW_SELLER].metadata.capeswapFeeBreak).toBeUndefined();
  });

  it('gives both sellers 60 days at the 3rd completed sale', async () => {
    const client = fakeClient({
      users: invited(at),
      orders: { [NEW_SELLER]: [sale(BUYER), sale(BUYER), sale(BUYER)] },
    });
    const keeper = fakeKeeper();
    const result = await invites.onSaleCompleted({ client, keeper, sellerId: NEW_SELLER, now });
    expect(result).toEqual({ invited: true, sales: 3, rewarded: true });
    const until = '2027-02-13T20:00:00.000Z';
    expect(client.store[NEW_SELLER].metadata.capeswapFeeBreak).toEqual({ until });
    expect(client.store[INVITER].metadata.capeswapFeeBreak).toEqual({ until });
    expect(client.store[NEW_SELLER].privateData.capeswapInvite.rewardedAt).toBe(now.toISOString());
    expect(client.store[INVITER].privateData.capeswapInvited[NEW_SELLER].rewardedAt).toBe(
      now.toISOString()
    );
    expect(await invites.readStats(keeper)).toEqual({ claimed: 0, rewarded: 1 });
  });

  it('gives the reward once, however often the same order is read', async () => {
    const client = fakeClient({
      users: invited(at),
      orders: { [NEW_SELLER]: [sale(BUYER), sale(BUYER), sale(BUYER), sale(BUYER)] },
    });
    await invites.onSaleCompleted({ client, sellerId: NEW_SELLER, now });
    const writes = client.posts.length;
    const later = new Date('2026-12-20T20:00:00Z');
    const again = await invites.onSaleCompleted({ client, sellerId: NEW_SELLER, now: later });
    expect(again).toEqual({ invited: true, rewarded: true, done: true });
    expect(client.posts).toHaveLength(writes);
    expect(client.store[INVITER].metadata.capeswapFeeBreak.until).toBe('2027-02-13T20:00:00.000Z');
  });

  it('adds 60 more days for an inviter whose reward is still running', async () => {
    const users = invited(at);
    users[INVITER].metadata.capeswapFeeBreak = { until: '2027-01-10T00:00:00.000Z' };
    const client = fakeClient({
      users,
      orders: { [NEW_SELLER]: [sale(BUYER), sale(BUYER), sale(BUYER)] },
    });
    await invites.onSaleCompleted({ client, sellerId: NEW_SELLER, now });
    expect(client.store[INVITER].metadata.capeswapFeeBreak.until).toBe('2027-03-11T00:00:00.000Z');
  });

  // Members can write their own private data
  const orders = { [NEW_SELLER]: [sale(BUYER), sale(BUYER), sale(BUYER)] };
  const tampered = async changes => {
    const client = fakeClient({ users: { [INVITER]: {}, [NEW_SELLER]: {} }, orders });
    await invites.claimInvite({ client, user: sdkUser(NEW_SELLER), inviterId: INVITER, now });
    changes(client.store);
    return client;
  };
  const feeOf = (client, id) => client.store[id].metadata?.capeswapFeeBreak;

  it('gives nothing for an invite the seller changed, took away or made up', async () => {
    const changed = await tampered(store => {
      store[NEW_SELLER].privateData.capeswapInvite.by = BUYER;
    });
    const gone = await tampered(store => {
      delete store[NEW_SELLER].privateData.capeswapInvite;
    });
    const madeUp = fakeClient({
      users: {
        [INVITER]: {},
        [NEW_SELLER]: { privateData: { capeswapInvite: { by: INVITER, at } } },
      },
      orders,
    });
    for (const client of [changed, gone, madeUp]) {
      const result = await invites.onSaleCompleted({ client, sellerId: NEW_SELLER, now });
      expect(result).toEqual({ invited: false });
      expect(feeOf(client, NEW_SELLER)).toBeUndefined();
      expect(feeOf(client, INVITER)).toBeUndefined();
    }
    // Nor can they be invited a second time, to earn the reward again
    const { metadata, privateData } = gone.store[NEW_SELLER];
    const user = sdkUser(NEW_SELLER, { metadata, privateData });
    expect(await invites.claimInvite({ client: gone, user, inviterId: INVITER, now })).toEqual({
      ok: true,
      already: true,
    });
  });

  it('gives an inviter who changed their list nothing, and the invited seller their reward', async () => {
    const client = fakeClient({ users: { [INVITER]: {}, [NEW_SELLER]: {} }, orders });
    await invites.claimInvite({ client, user: sdkUser(NEW_SELLER), inviterId: INVITER, now });
    await invites.onSaleCompleted({ client, sellerId: NEW_SELLER, now });
    const before = feeOf(client, INVITER);
    // Taking the "rewarded" mark away doesn't bring a second reward
    delete client.store[INVITER].privateData.capeswapInvited[NEW_SELLER].rewardedAt;
    await invites.onSaleCompleted({ client, sellerId: NEW_SELLER, now });
    expect(feeOf(client, INVITER)).toEqual(before);
    delete client.store[INVITER].privateData.capeswapInvited;
    await invites.onSaleCompleted({ client, sellerId: NEW_SELLER, now });
    expect(feeOf(client, INVITER)).toEqual(before);
    expect(feeOf(client, NEW_SELLER)).toBeDefined();
    // And nobody else can be added to a list that is not the server's
    const user = sdkUser(BUYER);
    expect((await invites.claimInvite({ client, user, inviterId: INVITER, now })).error).toBe(
      'not-found'
    );
  });

  it('does not count cancelled orders, or sales to the inviter', async () => {
    const client = fakeClient({
      users: invited(at),
      orders: {
        [NEW_SELLER]: [sale(BUYER), sale(INVITER), sale(INVITER), sale(BUYER, 'transition/cancel')],
      },
    });
    const result = await invites.onSaleCompleted({ client, sellerId: NEW_SELLER, now });
    expect(result).toEqual({ invited: true, sales: 1, rewarded: false });
  });
});
