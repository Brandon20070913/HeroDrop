/**
 * CapeSwap new 12, feature 10: the buyer pause tools on /admin/review, with a fake Sharetribe.
 * The fake answers like the Integration API does: plain string ids, and only the relationships
 * that were asked for.
 */
jest.mock('../api-util/sdk', () => ({ getSdk: jest.fn() }));

const { getSdk } = require('../api-util/sdk');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const { lookup, recent, changeOrder, lift, clearCacheForTests } = require('./capeswapBuyerPause');

const ADMIN = '00000000-0000-4000-8000-0000000000d1';
const MEMBER = '00000000-0000-4000-8000-0000000000e1';
const BUYER = '00000000-0000-4000-8000-0000000000b1';
const OTHER_BUYER = '00000000-0000-4000-8000-0000000000b2';
const SELLER = '00000000-0000-4000-8000-0000000000a1';
const LISTING = '00000000-0000-4000-8000-0000000000c1';
const txId = n => `00000000-0000-4000-8000-0000000001${`${n}`.padStart(2, '0')}`;
const ON = { NEW12_BUYER_PAUSE_ENABLED: 'true' };
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-20T12:00:00.000Z');
const iso = ms => new Date(ms).toISOString();

const step = (transition, at) => ({ transition, createdAt: iso(at), by: 'operator' });
const order = (n, { buyer = BUYER, steps = [], markedAt = null, liftedAt = null } = {}) => ({
  id: txId(n),
  type: 'transaction',
  attributes: {
    lastTransition: steps.length > 0 ? steps[steps.length - 1].transition : 'transition/inquire',
    transitions: steps,
    metadata:
      markedAt || liftedAt
        ? {
            capeswapBuyerFault: {
              ...(markedAt ? { markedAt: iso(markedAt) } : {}),
              ...(liftedAt ? { liftedAt: iso(liftedAt) } : {}),
            },
          }
        : {},
  },
  relationships: {
    customer: { data: { id: buyer, type: 'user' } },
    provider: { data: { id: SELLER, type: 'user' } },
    listing: { data: { id: LISTING, type: 'listing' } },
  },
});
const cancelled = (n, extra = {}) =>
  order(n, { steps: [step('transition/cancel', NOW - (10 - n) * DAY)], ...extra });
const user = (id, name) => ({
  id,
  type: 'user',
  attributes: { profile: { displayName: name } },
});
const users = [user(BUYER, 'Sam B'), user(OTHER_BUYER, 'Alex B')];
const listing = { id: LISTING, type: 'listing', attributes: { title: 'Comic #1' } };

// The fake keeps what was saved, but answers reads with the old copy (Sharetribe can be a
// moment behind), so the endpoint must show what it saved itself
const world = (txs, { signedIn = ADMIN } = {}) => {
  const posts = [];
  const relatedOf = (list, include = '') =>
    [
      ...(include.includes('customer')
        ? users.filter(u => list.some(t => t.relationships.customer.data.id === u.id))
        : []),
      ...(include.includes('listing') ? [listing] : []),
    ].filter(Boolean);
  const client = {
    get: jest.fn(async (path, query = {}) => {
      if (path === 'transactions/show') {
        const tx = txs.find(t => t.id === query.id);
        if (!tx) {
          throw Object.assign(new Error('not found'), { status: 404 });
        }
        return { data: tx, included: relatedOf([tx], query.include) };
      }
      if (path === 'users/show') {
        const u = users.find(x => x.id === query.id);
        if (!u) {
          throw Object.assign(new Error('not found'), { status: 404 });
        }
        return { data: u };
      }
      if (path === 'transactions/query') {
        const list = query.customerId
          ? txs.filter(t => t.relationships.customer.data.id === query.customerId)
          : txs;
        return { data: list, included: relatedOf(list, query.include), meta: { totalPages: 1 } };
      }
      throw new Error(`unexpected ${path}`);
    }),
    post: jest.fn(async (path, body) => {
      posts.push([path, body]);
      return { data: {} };
    }),
  };
  setIntegrationClientForTests(client);
  getSdk.mockReturnValue({
    currentUser: {
      show: signedIn
        ? jest.fn().mockResolvedValue({ data: { data: { id: { uuid: signedIn } } } })
        : jest.fn().mockRejectedValue({ status: 401 }),
    },
  });
  return { client, posts };
};

const fakeRes = () => {
  const res = { statusCode: null, body: null };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.set = () => res;
  res.json = body => {
    res.body = body;
    return res;
  };
  res.end = () => res;
  return res;
};

const call = async (handler, req, env = ON) => {
  const res = fakeRes();
  await handler({ query: {}, body: {}, ...req }, res, { now: NOW, env });
  return res;
};

const savedAdminIds = process.env.ADMIN_USER_IDS;
beforeEach(() => {
  process.env.ADMIN_USER_IDS = ADMIN;
  clearCacheForTests();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  setIntegrationClientForTests(null);
  if (savedAdminIds === undefined) {
    delete process.env.ADMIN_USER_IDS;
  } else {
    process.env.ADMIN_USER_IDS = savedAdminIds;
  }
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('buyer pause admin: who can use it', () => {
  it('is not there while the switch is off, and asks nothing', async () => {
    const { client } = world([cancelled(1)]);
    const res = await call(lookup, { query: { q: txId(1) } }, {});
    expect(res.statusCode).toBe(404);
    expect((await call(recent, {}, {})).statusCode).toBe(404);
    expect(
      (await call(changeOrder, { body: { transactionId: txId(1), action: 'mark' } }, {})).statusCode
    ).toBe(404);
    expect((await call(lift, { body: { buyerId: BUYER } }, {})).statusCode).toBe(404);
    expect(getSdk).not.toHaveBeenCalled();
    expect(client.get).not.toHaveBeenCalled();
  });

  it('refuses members who are not admins, and signed-out visitors', async () => {
    const { client, posts } = world([cancelled(1)], { signedIn: MEMBER });
    expect((await call(lookup, { query: { q: txId(1) } })).statusCode).toBe(403);
    expect((await call(recent, {})).statusCode).toBe(403);
    const marked = await call(changeOrder, { body: { transactionId: txId(1), action: 'mark' } });
    expect(marked.statusCode).toBe(403);
    expect((await call(lift, { body: { buyerId: BUYER } })).statusCode).toBe(403);
    expect(client.get).not.toHaveBeenCalled();
    expect(posts).toHaveLength(0);

    world([cancelled(1)], { signedIn: null });
    expect((await call(lookup, { query: { q: txId(1) } })).statusCode).toBe(401);
  });

  it('answers bad requests plainly', async () => {
    world([cancelled(1)]);
    expect((await call(lookup, { query: { q: 'hello' } })).body.error).toBe('bad-request');
    const res = await call(changeOrder, { body: { transactionId: txId(1), action: 'delete' } });
    expect(res.statusCode).toBe(400);
  });
});

describe('buyer pause admin: marks', () => {
  it('finds the buyer from an order link and shows their count and pause', async () => {
    world([
      cancelled(1, { markedAt: NOW - 3 * DAY }),
      cancelled(2, { markedAt: NOW - 2 * DAY }),
      cancelled(3),
      order(4, { steps: [step('transition/confirm-payment', NOW - DAY)] }),
    ]);
    const res = await call(lookup, {
      query: { q: `https://console.example.com/transactions/${txId(3)}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.buyer).toMatchObject({ id: BUYER, name: 'Sam B', count: 2, state: 'none' });
    expect(res.body.marks.map(m => m.id)).toEqual([txId(2), txId(1)]);
    expect(res.body.marks[0]).toMatchObject({
      number: txId(2)
        .slice(0, 8)
        .toUpperCase(),
    });
    expect(res.body.marks[0].title).toBe('Comic #1');
    expect(res.body.focusOrder).toMatchObject({ id: txId(3), canMark: true, markedAt: null });
    expect(res.body.rules).toEqual({ pauseAt: 3, pauseDays: 30, untilContactAt: 5 });
  });

  it('finds the buyer from a member ID too', async () => {
    world([cancelled(1, { markedAt: NOW - DAY })]);
    const res = await call(lookup, { query: { q: BUYER } });
    expect(res.body.buyer).toMatchObject({ id: BUYER, count: 1 });
    expect(res.body.focusOrder).toBe(null);
  });

  it('marks a cancelled order; the 3rd mark pauses the buyer for 30 days', async () => {
    const { posts } = world([
      cancelled(1, { markedAt: NOW - 3 * DAY }),
      cancelled(2, { markedAt: NOW - 2 * DAY }),
      cancelled(3),
    ]);
    const res = await call(changeOrder, { body: { transactionId: txId(3), action: 'mark' } });
    expect(res.statusCode).toBe(200);
    expect(posts).toEqual([
      [
        'transactions/update_metadata',
        { id: txId(3), metadata: { capeswapBuyerFault: { markedAt: iso(NOW) } } },
      ],
    ]);
    expect(res.body.buyer).toMatchObject({
      count: 3,
      state: 'days',
      until: iso(NOW + 30 * DAY),
    });
  });

  it('marks an order with a claim, but not an order that never went wrong', async () => {
    const claim = order(5, { steps: [step('transition/dispute', NOW - DAY)] });
    const fine = order(6, { steps: [step('transition/mark-received', NOW - DAY)] });
    const { posts } = world([claim, fine]);
    const ok = await call(changeOrder, { body: { transactionId: txId(5), action: 'mark' } });
    expect(ok.statusCode).toBe(200);
    const refused = await call(changeOrder, { body: { transactionId: txId(6), action: 'mark' } });
    expect(refused.statusCode).toBe(409);
    expect(posts).toHaveLength(1);
  });

  it('undoes a mistaken mark', async () => {
    const { posts } = world([
      cancelled(1, { markedAt: NOW - 3 * DAY }),
      cancelled(2, { markedAt: NOW - 2 * DAY }),
      cancelled(3, { markedAt: NOW - DAY }),
    ]);
    const res = await call(changeOrder, { body: { transactionId: txId(3), action: 'undo' } });
    expect(posts).toEqual([
      ['transactions/update_metadata', { id: txId(3), metadata: { capeswapBuyerFault: null } }],
    ]);
    expect(res.body.buyer).toMatchObject({ count: 2, state: 'none' });
  });
});

describe('buyer pause admin: turn buying back on', () => {
  const fiveMarks = () => [1, 2, 3, 4, 5].map(n => cancelled(n, { markedAt: NOW - (9 - n) * DAY }));

  it('only clears "until they contact you", on the newest marked order; the marks stay', async () => {
    const { posts } = world(fiveMarks());
    const before = await call(lookup, { query: { q: BUYER } });
    expect(before.body.buyer.state).toBe('until-contact');
    const res = await call(lift, { body: { buyerId: BUYER } });
    expect(res.statusCode).toBe(200);
    expect(posts).toEqual([
      [
        'transactions/update_metadata',
        {
          id: txId(5),
          metadata: {
            capeswapBuyerFault: { markedAt: iso(NOW - 4 * DAY), liftedAt: iso(NOW) },
          },
        },
      ],
    ]);
    expect(res.body.buyer).toMatchObject({ count: 5, state: 'none', liftedAt: iso(NOW) });
  });

  it('is refused for a buyer who is not paused until contact', async () => {
    const { posts } = world([1, 2, 3].map(n => cancelled(n, { markedAt: NOW - n * DAY })));
    const res = await call(lift, { body: { buyerId: BUYER } });
    expect(res.statusCode).toBe(409);
    expect(posts).toHaveLength(0);
  });
});

describe('buyer pause admin: recent orders', () => {
  it('lists cancelled orders and claims with the buyer, and the marked buyers', async () => {
    world([
      cancelled(1, { markedAt: NOW - DAY }),
      order(2, { buyer: OTHER_BUYER, steps: [step('transition/dispute', NOW - DAY)] }),
      order(3, { steps: [step('transition/confirm-payment', NOW - DAY)] }),
      order(4, { steps: [step('transition/expire-payment', NOW - DAY)] }),
    ]);
    const res = await call(recent, {});
    expect(res.statusCode).toBe(200);
    expect(res.body.orders.map(o => [o.id, o.what, o.buyerName, !!o.markedAt])).toEqual([
      [txId(2), 'claim', 'Alex B', false],
      [txId(1), 'cancelled', 'Sam B', true],
    ]);
    expect(res.body.buyers).toEqual([
      { id: BUYER, name: 'Sam B', count: 1, state: 'none', until: null, liftedAt: null },
    ]);
  });
});
