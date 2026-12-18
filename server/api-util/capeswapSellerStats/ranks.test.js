/**
 * CapeSwap trust rebuild (6-3): ranks. Rookie, Hero or Legend from the last 12 months, worked
 * out by the same daily job and saved in the member's metadata as "rank".
 */
const trust = require('../../../src/config/configCapeSwapTrust');
const {
  rankFromOrders,
  sellerRankNumbersOf,
  sellerRankOf,
  buyerRankOf,
  higherRank,
} = require('../../../src/util/capeswapRanksCore');
const { isNotAsDescribedClaim } = require('../../../src/util/capeswapSellerBadgesCore');
const { recountSeller } = require('./recountSeller');
const { isMemberToCount } = require('./dailyPass');

const MEMBER = '44444444-4444-4444-8444-444444444444';
const NOW = Date.parse('2026-12-09T17:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const iso = ms => new Date(ms).toISOString();

// Ranks on, buyer badges off (they have their own tests)
let before;
beforeAll(() => {
  before = { ...trust.switches };
  trust.switches.ranks = true;
  trust.switches.buyerBadges = false;
});
afterAll(() => {
  Object.assign(trust.switches, before);
});

// ================ Stand-ins for Sharetribe ================ //

// One order, from either side. kind: completed, fake-refunded (a "Fake or bootleg" claim that
// ended in a refund), fake-denied (the same claim, closed by paying the seller), expired (never
// paid for)
const order = (n, options = {}) => {
  const { daysAgo = 10, kind = 'completed', reason = 'fake' } = options;
  const at = NOW - daysAgo * DAY;
  const paid = [
    { transition: 'transition/request-payment', createdAt: iso(at - 6 * DAY) },
    { transition: 'transition/confirm-payment', createdAt: iso(at - 6 * DAY) },
    { transition: 'transition/mark-delivered', createdAt: iso(at - 5 * DAY) },
  ];
  const claim = { transition: 'transition/dispute', createdAt: iso(at - 3 * DAY) };
  const steps = {
    completed: [
      ...paid,
      { transition: 'transition/mark-received', createdAt: iso(at - 2 * DAY) },
      { transition: 'transition/auto-complete', createdAt: iso(at) },
    ],
    'fake-refunded': [
      ...paid,
      claim,
      { transition: 'transition/cancel-from-disputed', createdAt: iso(at) },
    ],
    'fake-denied': [
      ...paid,
      claim,
      { transition: 'transition/mark-received-from-disputed', createdAt: iso(at - DAY) },
      { transition: 'transition/auto-complete', createdAt: iso(at) },
    ],
    expired: [
      { transition: 'transition/request-payment', createdAt: iso(at) },
      { transition: 'transition/expire-payment', createdAt: iso(at + 60 * 60 * 1000) },
    ],
    // CapeSwap offers: the seller accepted, and the buyer did not pay in the 24 hours
    'offer-unpaid': [
      { transition: 'transition/make-offer-1', createdAt: iso(at) },
      { transition: 'transition/accept-offer-1', createdAt: iso(at + 60 * 60 * 1000) },
      { transition: 'transition/expire-offer-hold', createdAt: iso(at + 25 * 60 * 60 * 1000) },
    ],
  }[kind];
  return {
    id: `tx-${n}`,
    type: 'transaction',
    attributes: {
      lastTransition: steps[steps.length - 1].transition,
      transitions: steps,
      payinTotal: { amount: 5000, currency: 'USD' },
      protectedData: kind.startsWith('fake') ? { disputeReasonType: reason } : {},
    },
  };
};
const orders = (count, options = {}, from = 0) =>
  Array.from({ length: count }, (_, i) => order(from + i, options));

const review = (n, rating, daysAgo = 5) => ({
  id: `review-${n}`,
  type: 'review',
  attributes: {
    type: 'ofProvider',
    state: 'public',
    rating,
    content: 'x',
    createdAt: iso(NOW - daysAgo * DAY),
  },
  relationships: { subject: { data: { id: MEMBER, type: 'user' } } },
});
// positive of total, written daysAgo
const reviews = (positive, total, daysAgo = 5) =>
  Array.from({ length: total }, (_, i) => review(i, i < positive ? 5 : 1, daysAgo));

const sellerRank = (txs, revs, now = NOW) =>
  sellerRankOf(sellerRankNumbersOf(txs, revs, { sellerId: MEMBER, now }));

// ================ Seller ranks ================ //

describe('Seller ranks, last 12 months', () => {
  it('Rookie under 10 sales', () => {
    expect(sellerRank(orders(9), reviews(9, 9))).toBe('rookie');
  });

  it('Hero at 10 sales and 95% positive', () => {
    expect(sellerRank(orders(10), reviews(19, 20))).toBe('hero');
  });

  it('not Hero at 94% positive, or with no reviews yet', () => {
    expect(sellerRank(orders(10), reviews(47, 50))).toBe('rookie');
    expect(sellerRank(orders(10), [])).toBe('rookie');
  });

  it('Legend at 100 sales, 98% positive and no confirmed fakes', () => {
    expect(sellerRank(orders(100), reviews(49, 50))).toBe('legend');
  });

  it('a confirmed fake (a "Fake or bootleg" claim refunded) keeps a seller from Legend', () => {
    const txs = [...orders(100), order(100, { kind: 'fake-refunded' })];
    expect(sellerRank(txs, reviews(49, 50))).toBe('hero');
  });

  it('a "Fake or bootleg" claim that was denied is not a confirmed fake', () => {
    const txs = [...orders(99), order(99, { kind: 'fake-denied' })];
    expect(sellerRank(txs, reviews(49, 50))).toBe('legend');
  });

  it('goes down when sales and reviews are older than 12 months', () => {
    const txs = orders(10, { daysAgo: 300 });
    const revs = reviews(10, 10, 300);
    expect(sellerRank(txs, revs)).toBe('hero');
    expect(sellerRank(txs, revs, NOW + 70 * DAY)).toBe('rookie');
  });

  it('reviews older than 12 months are left out of the %', () => {
    const revs = [...reviews(19, 19), review(99, 1, 400), review(98, 1, 400)];
    expect(sellerRank(orders(10), revs)).toBe('hero');
  });
});

// ================ Buyer ranks ================ //

describe('Buyer ranks, last 12 months', () => {
  it('Rookie under 10 orders, Hero at 10 with a clean record, Legend at 50', () => {
    expect(buyerRankOf(orders(9), NOW)).toBe('rookie');
    expect(buyerRankOf(orders(10), NOW)).toBe('hero');
    expect(buyerRankOf(orders(50), NOW)).toBe('legend');
  });

  it('no Hero or Legend without a clean record (a failed deal in the last 12 months)', () => {
    expect(buyerRankOf([...orders(50), order(50, { kind: 'offer-unpaid' })], NOW)).toBe('rookie');
  });

  // Pre-launch fix 1
  it('an unfinished checkout (the payment expired) is not a failed deal', () => {
    const tries = Array.from({ length: 6 }, (_, i) => order(50 + i, { kind: 'expired' }));
    expect(buyerRankOf([...orders(50), ...tries], NOW)).toBe('legend');
  });

  it('orders over 12 months old do not count', () => {
    expect(buyerRankOf([...orders(9), order(9, { daysAgo: 400 })], NOW)).toBe('rookie');
  });
});

describe('A member who buys and sells', () => {
  it('gets the higher of the two, and both are kept', () => {
    expect(higherRank('hero', 'legend')).toBe('legend');
    expect(higherRank('legend', 'rookie')).toBe('legend');
    const rank = rankFromOrders({
      soldTxs: orders(10),
      reviews: reviews(20, 20),
      boughtTxs: orders(50),
      sellerId: MEMBER,
      now: NOW,
    });
    expect(rank).toEqual({ level: 'legend', seller: 'hero', buyer: 'legend' });
  });
});

describe('"Fake or bootleg" counts against Truth Teller like "Not as described"', () => {
  it('a fake claim, refunded or not, counts; a damaged one does not', () => {
    expect(isNotAsDescribedClaim(order(1, { kind: 'fake-refunded' }))).toBe(true);
    expect(isNotAsDescribedClaim(order(1, { kind: 'fake-denied' }))).toBe(true);
    expect(isNotAsDescribedClaim(order(1, { kind: 'fake-denied', reason: 'damaged' }))).toBe(false);
  });
});

describe('Every rank number comes from the trust config', () => {
  it('changing a number changes the rank', () => {
    const saved = JSON.parse(JSON.stringify(trust.ranks));
    try {
      expect(sellerRank(orders(10), reviews(19, 20))).toBe('hero');
      trust.ranks.hero.sellerSales = 11;
      expect(sellerRank(orders(10), reviews(19, 20))).toBe('rookie');
      trust.ranks.hero.buyerOrders = 3;
      expect(buyerRankOf(orders(3), NOW)).toBe('hero');
      trust.ranks.days = 5;
      expect(buyerRankOf(orders(3), NOW)).toBe('rookie');
    } finally {
      trust.ranks = saved;
    }
  });
});

// ================ The job ================ //

const fakeSharetribe = ({ bought = [], sold = [], revs = [], metadata = {}, user = {} } = {}) => {
  const writes = [];
  const client = {
    get: async (path, query) => {
      if (path === 'users/show') {
        return {
          data: {
            id: { uuid: MEMBER },
            type: 'user',
            attributes: { banned: false, deleted: false, ...user, profile: { metadata } },
          },
        };
      }
      if (path === 'transactions/query' && query.customerId) {
        return { data: bought, meta: { totalPages: 1 } };
      }
      if (path === 'transactions/query') {
        return { data: sold, included: revs, meta: { totalPages: 1 } };
      }
      throw new Error(`unexpected ${path}`);
    },
    post: async (path, body) => {
      writes.push([path, body]);
      return { data: {} };
    },
  };
  return { client, writes };
};

describe('The job saves the rank', () => {
  const now = () => new Date(NOW);

  it('saves "rank" as three words, and no count or %', async () => {
    const { client, writes } = fakeSharetribe({
      sold: orders(10),
      revs: reviews(20, 20),
      bought: orders(3),
    });
    await recountSeller(client, MEMBER, { now });
    const metadata = writes[0][1].metadata;
    expect(metadata.rank).toEqual({ level: 'hero', seller: 'hero', buyer: 'rookie' });
  });

  it('a member who only buys gets a rank too', async () => {
    const { client, writes } = fakeSharetribe({ bought: orders(10) });
    await recountSeller(client, MEMBER, { now });
    expect(writes[0][1].metadata).toEqual({
      rank: { level: 'hero', seller: 'rookie', buyer: 'hero' },
      statsUpdatedAt: expect.any(String),
    });
  });

  it('the rank goes down on a later run once the rules are no longer met', async () => {
    const bought = orders(10, { daysAgo: 300 });
    const first = fakeSharetribe({ bought });
    await recountSeller(first.client, MEMBER, { now });
    const saved = first.writes[0][1].metadata;
    expect(saved.rank.level).toBe('hero');

    const later = fakeSharetribe({ bought, metadata: saved });
    await recountSeller(later.client, MEMBER, { now: () => new Date(NOW + 70 * DAY) });
    expect(later.writes[0][1].metadata.rank.level).toBe('rookie');
  });

  it('saves no rank while the switch is off', async () => {
    trust.switches.ranks = false;
    try {
      const { client, writes } = fakeSharetribe({
        sold: orders(10),
        user: { stripeConnected: true },
      });
      await recountSeller(client, MEMBER, { now });
      expect(writes[0][1].metadata).not.toHaveProperty('rank');
    } finally {
      trust.switches.ranks = true;
    }
  });

  it('the daily pass counts every member while ranks are on', () => {
    const user = { id: { uuid: 'a' }, attributes: { profile: { metadata: {} } } };
    expect(isMemberToCount(user)).toBe(true);
  });
});
