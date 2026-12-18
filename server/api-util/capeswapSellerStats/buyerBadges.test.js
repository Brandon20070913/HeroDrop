/**
 * CapeSwap trust rebuild (6-2): a buyer's five badges, counted by the same server job as the
 * seller badges and saved in the user's metadata as "buyerBadges", true or false only.
 */
const trust = require('../../../src/config/configCapeSwapTrust');
const {
  buyerNumbersOf,
  buyerBadgesFromOrders,
} = require('../../../src/util/capeswapBuyerBadgesCore');
const { recountSeller } = require('./recountSeller');
const { createDailyPass, isMemberToCount } = require('./dailyPass');
const { createEventPoller } = require('./eventPoller');

const MEMBER = '33333333-3333-4333-8333-333333333333';
// Wednesday 9 December 2026, noon in New York
const NOW = Date.parse('2026-12-09T17:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const iso = ms => new Date(ms).toISOString();

// Every test here runs with the buyer badge switch on and ranks off (ranks.test.js), and puts
// them back after
let before;
let ranksBefore;
beforeAll(() => {
  before = trust.switches.buyerBadges;
  ranksBefore = trust.switches.ranks;
  trust.switches.buyerBadges = true;
  trust.switches.ranks = false;
});
afterAll(() => {
  trust.switches.buyerBadges = before;
  trust.switches.ranks = ranksBefore;
});

// ================ Stand-ins for Sharetribe ================ //

// One order the member bought. kind: completed (marked received by the buyer), auto-received
// (CapeSwap marked it received after 14 days), refunded (cancelled before shipping), expired
// (started, never paid for), claim-denied (claim closed by paying the seller), claim-refunded.
const purchase = (n, options = {}) => {
  const {
    paidDaysAgo = 20 + n,
    kind = 'completed',
    receivedAfterDays = 2,
    reviewed = true,
    paidCents = 5000,
    currency = 'USD',
  } = options;
  const paidAt = NOW - paidDaysAgo * DAY;
  const shippedAt = paidAt + DAY;
  const requested = { transition: 'transition/request-payment', createdAt: iso(paidAt) };
  const paid = [requested, { transition: 'transition/confirm-payment', createdAt: iso(paidAt) }];
  const shipped = [...paid, { transition: 'transition/mark-delivered', createdAt: iso(shippedAt) }];
  const receivedAt = shippedAt + receivedAfterDays * DAY;
  const review = reviewed
    ? [{ transition: 'transition/review-1-by-customer', createdAt: iso(receivedAt + DAY) }]
    : [];
  const claim = { transition: 'transition/dispute', createdAt: iso(shippedAt + DAY) };
  const steps = {
    completed: [
      ...shipped,
      { transition: 'transition/mark-received', createdAt: iso(receivedAt) },
      ...review,
      { transition: 'transition/auto-complete', createdAt: iso(receivedAt + 2 * DAY) },
    ],
    'auto-received': [
      ...shipped,
      { transition: 'transition/auto-mark-received', createdAt: iso(shippedAt + 14 * DAY) },
      ...review,
      { transition: 'transition/auto-complete', createdAt: iso(shippedAt + 16 * DAY) },
    ],
    refunded: [...paid, { transition: 'transition/cancel', createdAt: iso(paidAt + DAY) }],
    expired: [
      requested,
      { transition: 'transition/expire-payment', createdAt: iso(paidAt + 60 * 60 * 1000) },
    ],
    // Klarna at checkout: the buyer went to Klarna and nobody paid in time
    'klarna-expired': [
      { transition: 'transition/request-klarna-payment', createdAt: iso(paidAt) },
      { transition: 'transition/expire-klarna-payment', createdAt: iso(paidAt + 30 * 60 * 1000) },
    ],
    // CapeSwap offers: the seller accepted, and the buyer did not pay in the 24 hours
    'offer-unpaid': [
      { transition: 'transition/make-offer-1', createdAt: iso(paidAt) },
      { transition: 'transition/accept-offer-1', createdAt: iso(paidAt + 60 * 60 * 1000) },
      { transition: 'transition/expire-offer-hold', createdAt: iso(paidAt + 25 * 60 * 60 * 1000) },
    ],
    // The same, when the buyer had started to pay
    'offer-payment-unpaid': [
      { transition: 'transition/make-offer-1', createdAt: iso(paidAt) },
      { transition: 'transition/accept-offer-1', createdAt: iso(paidAt + 60 * 60 * 1000) },
      {
        transition: 'transition/request-offer-payment',
        createdAt: iso(paidAt + 2 * 60 * 60 * 1000),
      },
      {
        transition: 'transition/expire-offer-payment',
        createdAt: iso(paidAt + 25 * 60 * 60 * 1000),
      },
    ],
    'claim-denied': [
      ...shipped,
      claim,
      {
        transition: 'transition/mark-received-from-disputed',
        createdAt: iso(shippedAt + 3 * DAY),
      },
      { transition: 'transition/auto-complete', createdAt: iso(shippedAt + 4 * DAY) },
    ],
    'claim-refunded': [
      ...shipped,
      claim,
      { transition: 'transition/cancel-from-disputed', createdAt: iso(shippedAt + 3 * DAY) },
    ],
  }[kind];
  return {
    id: `tx-${n}`,
    type: 'transaction',
    attributes: {
      lastTransition: steps[steps.length - 1].transition,
      transitions: steps,
      payinTotal: { amount: paidCents, currency },
    },
    relationships: { customer: { data: { id: MEMBER, type: 'user' } } },
  };
};
const purchases = (count, options = {}, from = 0) =>
  Array.from({ length: count }, (_, i) => purchase(from + i, options));

const badgesOf = (txs, now = NOW) => buyerBadgesFromOrders(txs, { now });

// ================ The five badges ================ //

describe('Good Citizen (clean record): 10+ orders, no failed deal, no denied claim', () => {
  it('earned with 10 completed orders', () => {
    expect(badgesOf(purchases(10))['good-citizen']).toBe(true);
  });

  it('not with 9, and refunded orders are not orders', () => {
    expect(badgesOf(purchases(9))['good-citizen']).toBe(false);
    const nineAndARefund = [...purchases(9), purchase(9, { kind: 'refunded' })];
    expect(badgesOf(nineAndARefund)['good-citizen']).toBe(false);
  });

  it('lost with a failed deal (an accepted offer left unpaid) in the last 12 months', () => {
    const txs = [...purchases(10), purchase(10, { kind: 'offer-unpaid', paidDaysAgo: 100 })];
    expect(badgesOf(txs)['good-citizen']).toBe(false);
    const started = [
      ...purchases(10),
      purchase(10, { kind: 'offer-payment-unpaid', paidDaysAgo: 100 }),
    ];
    expect(badgesOf(started)['good-citizen']).toBe(false);
  });

  it('comes back once the failed deal is over 12 months old', () => {
    const txs = [...purchases(10), purchase(10, { kind: 'offer-unpaid', paidDaysAgo: 367 })];
    expect(badgesOf(txs)['good-citizen']).toBe(true);
  });

  // Pre-launch fix 1: a declined card, a closed page or a wallet payment that did not go
  // through leaves a "Payment expired" order. It is an unfinished checkout, never a failed deal.
  it('kept with unfinished checkouts (payments that expired), however many', () => {
    const tries = Array.from({ length: 6 }, (_, i) =>
      purchase(10 + i, { kind: 'expired', paidDaysAgo: 1 })
    );
    const txs = [...purchases(10), ...tries, purchase(16, { kind: 'klarna-expired' })];
    expect(badgesOf(txs)['good-citizen']).toBe(true);
    expect(buyerNumbersOf(txs, { now: NOW }).failedDeals).toBe(0);
  });

  it('lost with a denied claim, but a claim that ended in a refund is not held against them', () => {
    const denied = [...purchases(10), purchase(10, { kind: 'claim-denied' })];
    expect(badgesOf(denied)['good-citizen']).toBe(false);
    const refunded = [...purchases(10), purchase(10, { kind: 'claim-refunded' })];
    expect(badgesOf(refunded)['good-citizen']).toBe(true);
  });
});

describe('Lightning Hands (quick to confirm): marked received within 7 days, last 10 orders', () => {
  it('earned when the buyer marked each of the last 10 received within 7 days of shipping', () => {
    expect(badgesOf(purchases(10, { receivedAfterDays: 7 }))['lightning-hands']).toBe(true);
  });

  it('not when one of them took 8 days', () => {
    const txs = [...purchases(9), purchase(9, { receivedAfterDays: 8, paidDaysAgo: 1 })];
    expect(badgesOf(txs)['lightning-hands']).toBe(false);
  });

  it('not when CapeSwap had to mark one received after 14 days', () => {
    const txs = [...purchases(9), purchase(9, { kind: 'auto-received', paidDaysAgo: 18 })];
    expect(badgesOf(txs)['lightning-hands']).toBe(false);
  });

  it('only the last 10 count: a slow order before them no longer matters', () => {
    const txs = [
      ...purchases(10, { paidDaysAgo: 10 }),
      purchase(10, { kind: 'auto-received', paidDaysAgo: 200 }),
    ];
    expect(badgesOf(txs)['lightning-hands']).toBe(true);
  });

  it('not before 10 orders', () => {
    expect(badgesOf(purchases(9))['lightning-hands']).toBe(false);
  });
});

describe('Completionist (frequent buyer): 5+ orders in the last 30 days', () => {
  it('earned with 5 paid in 30 days, even before they arrive', () => {
    expect(badgesOf(purchases(5, { paidDaysAgo: 3 })).completionist).toBe(true);
  });

  it('refunded orders and orders never paid for do not count', () => {
    const txs = [
      ...purchases(4, { paidDaysAgo: 3 }),
      purchase(4, { paidDaysAgo: 3, kind: 'refunded' }),
      purchase(5, { paidDaysAgo: 3, kind: 'expired' }),
    ];
    expect(badgesOf(txs).completionist).toBe(false);
  });

  it('drops off by itself when the 30 days pass', () => {
    const txs = purchases(5, { paidDaysAgo: 3 });
    expect(badgesOf(txs, NOW + 28 * DAY).completionist).toBe(false);
  });
});

describe('Billionaire by Day (big spender): $2,000+ paid in the last 90 days', () => {
  it('earned at $2,000 exactly', () => {
    expect(badgesOf(purchases(4, { paidCents: 50000 }))['billionaire-by-day']).toBe(true);
  });

  it('not at $1,999.99', () => {
    const txs = [...purchases(3, { paidCents: 50000 }), purchase(3, { paidCents: 49999 })];
    expect(badgesOf(txs)['billionaire-by-day']).toBe(false);
  });

  it('refunded orders and orders over 90 days old are left out', () => {
    const txs = [
      ...purchases(3, { paidCents: 50000 }),
      purchase(3, { paidCents: 50000, kind: 'refunded' }),
      purchase(4, { paidCents: 50000, paidDaysAgo: 91 }),
    ];
    expect(badgesOf(txs)['billionaire-by-day']).toBe(false);
  });
});

describe('Eyewitness (helpful reviewer): reviewed 9+ of the last 10 orders', () => {
  it('earned with 9 of 10 reviewed', () => {
    const txs = [...purchases(9), purchase(9, { reviewed: false, paidDaysAgo: 1 })];
    expect(badgesOf(txs).eyewitness).toBe(true);
  });

  it('not with 8 of 10', () => {
    const txs = [...purchases(8), ...purchases(2, { reviewed: false, paidDaysAgo: 1 }, 8)];
    expect(badgesOf(txs).eyewitness).toBe(false);
  });
});

describe('Every buyer rule number comes from the trust config', () => {
  it('changing a number in the config changes the badge', () => {
    const b = trust.buyerBadges;
    const saved = { ...b };
    try {
      expect(badgesOf(purchases(10))['good-citizen']).toBe(true);
      b.goodCitizenMinOrders = 11;
      expect(badgesOf(purchases(10))['good-citizen']).toBe(false);

      expect(badgesOf(purchases(10, { receivedAfterDays: 7 }))['lightning-hands']).toBe(true);
      b.lightningHandsMaxDays = 6;
      expect(badgesOf(purchases(10, { receivedAfterDays: 7 }))['lightning-hands']).toBe(false);

      b.completionistOrders = 6;
      expect(badgesOf(purchases(5, { paidDaysAgo: 3 })).completionist).toBe(false);

      b.bigSpenderMinUsd = 100;
      expect(badgesOf(purchases(2, { paidCents: 5000 }))['billionaire-by-day']).toBe(true);

      b.eyewitnessMinReviewed = 10;
      const nineOfTen = [...purchases(9), purchase(9, { reviewed: false, paidDaysAgo: 1 })];
      expect(badgesOf(nineOfTen).eyewitness).toBe(false);
    } finally {
      Object.assign(b, saved);
    }
  });
});

describe('Counted for ranks', () => {
  it('counts completed orders in a time span', () => {
    const txs = [...purchases(3, { paidDaysAgo: 10 }), purchase(3, { paidDaysAgo: 400 })];
    const n = buyerNumbersOf(txs, { now: NOW });
    expect(n.orders).toBe(4);
    expect(n.ordersSince(365)).toBe(3);
  });
});

// ================ The job ================ //

const fakeSharetribe = ({ bought = [], sold = [], metadata = {}, user = {} } = {}) => {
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
        return { data: sold, included: [], meta: { totalPages: 1 } };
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

describe('The job saves only whether each buyer badge is held', () => {
  const now = () => new Date(NOW);

  it('saves "buyerBadges" as true or false per badge, and nothing else about the buyer', async () => {
    const { client, writes } = fakeSharetribe({
      bought: purchases(10, { paidCents: 500000, paidDaysAgo: 5 }),
    });
    await recountSeller(client, MEMBER, { now });
    expect(writes).toHaveLength(1);
    const metadata = writes[0][1].metadata;
    expect(metadata.buyerBadges).toEqual({
      'good-citizen': true,
      'lightning-hands': true,
      completionist: true,
      'billionaire-by-day': true,
      eyewitness: true,
    });
    Object.values(metadata.buyerBadges).forEach(v => expect(typeof v).toBe('boolean'));
    // A member who never sold gets no seller numbers ("0 sales" would show on their profile)
    expect(Object.keys(metadata).sort()).toEqual(['buyerBadges', 'statsUpdatedAt']);
  });

  it('never saves the amount spent or any count', async () => {
    const { client, writes } = fakeSharetribe({
      bought: purchases(4, { paidCents: 123457, paidDaysAgo: 5 }),
    });
    await recountSeller(client, MEMBER, { now });
    const written = JSON.stringify(writes);
    // $4,938.28 in all, $1,234.57 each
    expect(written).not.toMatch(/493828|4938|123457|1234\.57/);
    expect(written).not.toMatch(/spent|amount|orders/i);
  });

  it('a member who buys and sells gets both', async () => {
    const { client, writes } = fakeSharetribe({
      bought: purchases(1),
      user: { stripeConnected: true },
    });
    await recountSeller(client, MEMBER, { now });
    const metadata = writes[0][1].metadata;
    expect(metadata).toHaveProperty('buyerBadges');
    expect(metadata).toHaveProperty('sellerTrust');
  });

  it('badges drop off on the next run, and an unchanged run writes nothing', async () => {
    const txs = purchases(5, { paidDaysAgo: 3 });
    const first = fakeSharetribe({ bought: txs });
    await recountSeller(first.client, MEMBER, { now });
    const saved = first.writes[0][1].metadata;
    expect(saved.buyerBadges.completionist).toBe(true);

    const again = fakeSharetribe({ bought: txs, metadata: saved });
    expect((await recountSeller(again.client, MEMBER, { now })).changed).toEqual([]);

    const later = fakeSharetribe({ bought: txs, metadata: saved });
    await recountSeller(later.client, MEMBER, { now: () => new Date(NOW + 30 * DAY) });
    expect(later.writes[0][1].metadata.buyerBadges.completionist).toBe(false);
  });

  it('saves no buyer badges while the switch is off', async () => {
    trust.switches.buyerBadges = false;
    try {
      const { client, writes } = fakeSharetribe({
        bought: purchases(10),
        user: { stripeConnected: true },
      });
      await recountSeller(client, MEMBER, { now });
      expect(writes[0][1].metadata).not.toHaveProperty('buyerBadges');
    } finally {
      trust.switches.buyerBadges = true;
    }
  });
});

describe('Who is counted', () => {
  const userOf = (id, attributes = {}) => ({
    id: { uuid: id },
    type: 'user',
    attributes: { profile: { metadata: {} }, ...attributes },
  });

  it('the daily pass counts every member with buyer badges on, never banned or deleted ones', async () => {
    expect(isMemberToCount(userOf('a'))).toBe(true);
    expect(isMemberToCount(userOf('b', { banned: true }))).toBe(false);
    expect(isMemberToCount(userOf('c', { deleted: true }))).toBe(false);

    const client = {
      get: async () => ({ data: [userOf('a'), userOf('b', { banned: true })], meta: {} }),
    };
    const counted = [];
    const pass = createDailyPass({
      client,
      recount: async id => {
        counted.push(id);
        return { changed: [] };
      },
    });
    await pass.runOnce();
    expect(counted).toEqual(['a']);
  });

  it('with buyer badges off, the daily pass counts sellers only', () => {
    trust.switches.buyerBadges = false;
    try {
      expect(isMemberToCount(userOf('a'))).toBe(false);
      expect(isMemberToCount(userOf('b', { stripeConnected: true }))).toBe(true);
    } finally {
      trust.switches.buyerBadges = true;
    }
  });

  it('an order step counts its buyer again too: paid, received, reviewed, claim, failed deal', async () => {
    const event = (sequenceId, lastTransition, customerId) => ({
      id: `e-${sequenceId}`,
      type: 'event',
      attributes: {
        sequenceId,
        resourceId: `tx-${sequenceId}`,
        resource: {
          attributes: { lastTransition },
          relationships: {
            provider: { data: { id: 'seller' } },
            customer: { data: { id: customerId } },
          },
        },
      },
    });
    const events = [
      event(1, 'transition/mark-received', 'buyer-a'),
      event(2, 'transition/expire-offer-hold', 'buyer-b'),
      event(3, 'transition/mark-received-from-disputed', 'buyer-c'),
      event(4, 'transition/review-1-by-customer', 'buyer-d'),
      event(5, 'transition/request-payment', 'buyer-e'),
    ];
    const client = {
      get: async (path, query) => ({
        data: events.filter(e => e.attributes.sequenceId > (query.startAfterSequenceId ?? -1)),
      }),
    };
    const recount = jest.fn(async () => ({ changed: [] }));
    const poller = createEventPoller({ client, recount, lookbackMs: 1000, now: () => 0 });
    await poller.pollOnce();
    const counted = recount.mock.calls.map(c => c[0]);
    expect(counted).toEqual(expect.arrayContaining(['buyer-a', 'buyer-b', 'buyer-c', 'buyer-d']));
    expect(counted).not.toContain('buyer-e');
    // Only the seller is counted as one (collection values follow sellers only)
    expect(recount).toHaveBeenCalledWith('buyer-a', { asSeller: false });
    expect(recount).toHaveBeenCalledWith('seller', { asSeller: true });
  });
});
