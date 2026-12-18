/**
 * CapeSwap trust rebuild (3-3): the seller's four numbers and six badges, counted by the server
 * job and saved in the seller's metadata as "sellerTrust".
 */
const trust = require('../../../src/config/configCapeSwapTrust');
const {
  businessDaysBetween,
  sellerNumbersOf,
  sellerTrustOf,
  isStripeIdentityVerified,
  isNotAsDescribedClaim,
} = require('../../../src/util/capeswapSellerBadgesCore');
const { recountSeller } = require('./recountSeller');
const { createDailyPass, isSellerToCount } = require('./dailyPass');
const { createStripeIdentity } = require('./stripeIdentity');
const settings = require('./settings');

// This file tests the seller numbers. Buyer badges (6-2) and ranks (6-3) have their own tests
// (buyerBadges.test.js, ranks.test.js), so they are switched off here.
let buyerBadgesBefore;
let ranksBefore;
beforeAll(() => {
  buyerBadgesBefore = trust.switches.buyerBadges;
  ranksBefore = trust.switches.ranks;
  trust.switches.buyerBadges = false;
  trust.switches.ranks = false;
});
afterAll(() => {
  trust.switches.buyerBadges = buyerBadgesBefore;
  trust.switches.ranks = ranksBefore;
});

const SELLER = '11111111-1111-4111-8111-111111111111';
// Wednesday 9 December 2026, noon in New York
const NOW = Date.parse('2026-12-09T17:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const iso = ms => new Date(ms).toISOString();

// ================ Stand-ins for Sharetribe ================ //

// One sale. paidDaysAgo: when the buyer paid. kind: completed, received ("Waiting for review",
// not completed yet), paid (not shipped), shipped (not delivered), refunded (cancelled before
// shipping), claim-refunded, claim-paid (claim, seller paid anyway)
const sale = (n, options = {}) => {
  const {
    paidDaysAgo = 40 + n,
    shipHours = 2,
    kind = 'completed',
    buyer = `buyer-${n}`,
    reason,
    claimDaysAgo,
  } = options;
  const paidAt = NOW - paidDaysAgo * DAY;
  const shippedAt = paidAt + shipHours * HOUR;
  const claimAt = claimDaysAgo != null ? NOW - claimDaysAgo * DAY : shippedAt + DAY;
  const paid = [
    { transition: 'transition/request-payment', createdAt: iso(paidAt) },
    { transition: 'transition/confirm-payment', createdAt: iso(paidAt) },
  ];
  const shipped = [...paid, { transition: 'transition/mark-delivered', createdAt: iso(shippedAt) }];
  const claim = { transition: 'transition/dispute', createdAt: iso(claimAt) };
  const steps = {
    completed: [
      ...shipped,
      { transition: 'transition/mark-received', createdAt: iso(shippedAt + 2 * DAY) },
      { transition: 'transition/auto-complete', createdAt: iso(shippedAt + 3 * DAY) },
    ],
    received: [
      ...shipped,
      { transition: 'transition/mark-received', createdAt: iso(shippedAt + 2 * DAY) },
    ],
    paid,
    shipped,
    refunded: [...paid, { transition: 'transition/cancel', createdAt: iso(paidAt + DAY) }],
    'claim-refunded': [
      ...shipped,
      claim,
      { transition: 'transition/cancel-from-disputed', createdAt: iso(claimAt + DAY) },
    ],
    'claim-paid': [
      ...shipped,
      claim,
      { transition: 'transition/mark-received-from-disputed', createdAt: iso(claimAt + DAY) },
      { transition: 'transition/auto-complete', createdAt: iso(claimAt + 2 * DAY) },
    ],
  }[kind];
  return {
    id: `tx-${n}`,
    type: 'transaction',
    attributes: {
      lastTransition: steps[steps.length - 1].transition,
      transitions: steps,
      lineItems: [
        {
          code: 'line-item/item',
          lineTotal: { amount: 5000, currency: 'USD' },
          includeFor: ['customer', 'provider'],
        },
      ],
      protectedData: reason ? { disputeReasonType: reason } : {},
    },
    relationships: { customer: { data: { id: buyer, type: 'user' } } },
  };
};
const sales = (count, options = {}, from = 0) =>
  Array.from({ length: count }, (_, i) => sale(from + i, options));

const review = (n, rating, daysAgo = n) => ({
  id: `review-${n}`,
  type: 'review',
  attributes: {
    type: 'ofProvider',
    state: 'public',
    rating,
    content: 'x',
    createdAt: iso(NOW - daysAgo * DAY),
  },
  relationships: { subject: { data: { id: SELLER, type: 'user' } } },
});
const reviews = (count, rating, from = 0) =>
  Array.from({ length: count }, (_, i) => review(from + i, rating));

const trustOf = (txs, revs = [], idVerified = null, now = NOW) =>
  sellerTrustOf(txs, revs, { sellerId: SELLER, now, idVerified });

// ================ Business days ================ //

describe('Business days from payment to marked shipped (New York time)', () => {
  const tz = 'America/New_York';
  it('shipped the same day is 0', () => {
    expect(
      businessDaysBetween(
        Date.parse('2026-12-07T14:00:00Z'),
        Date.parse('2026-12-07T22:00:00Z'),
        tz
      )
    ).toBe(0);
  });
  it('paid Friday, shipped Monday is 1', () => {
    expect(
      businessDaysBetween(
        Date.parse('2026-12-04T20:00:00Z'),
        Date.parse('2026-12-07T15:00:00Z'),
        tz
      )
    ).toBe(1);
  });
  it('uses the New York calendar day: Monday 11:30 pm to Tuesday morning is 1', () => {
    // In UTC both are on Tuesday
    expect(
      businessDaysBetween(
        Date.parse('2026-12-08T04:30:00Z'),
        Date.parse('2026-12-08T15:00:00Z'),
        tz
      )
    ).toBe(1);
  });
  it('a full week is 5', () => {
    expect(
      businessDaysBetween(
        Date.parse('2026-12-01T15:00:00Z'),
        Date.parse('2026-12-08T15:00:00Z'),
        tz
      )
    ).toBe(5);
  });
});

// ================ The four numbers ================ //

describe('The four numbers', () => {
  it('sales: delivered ("Waiting for review" or "Completed") and never cancelled or refunded', () => {
    const txs = [
      ...sales(2),
      sale(5, { kind: 'received' }),
      sale(9, { kind: 'paid' }),
      sale(10, { kind: 'shipped' }),
      sale(11, { kind: 'refunded' }),
      sale(12, { kind: 'claim-refunded' }),
      sale(13, { kind: 'claim-paid' }),
    ];
    expect(trustOf(txs).sales).toBe(4);
  });

  it('% positive: the last 20 public reviews, 4 stars or more', () => {
    // 20 newest: 18 positive, 2 negative. Older reviews are left out.
    const revs = [...reviews(18, 5), ...reviews(2, 1, 18), ...reviews(10, 1, 30)];
    const t = trustOf(sales(5), revs);
    expect(t.positivePercent).toBe(90);
    expect(t.positiveOf).toBe(20);
    expect(t.reviewCount).toBe(30);
  });

  it('% positive: reviews of the buyer, pending ones and other sellers are left out', () => {
    const revs = [
      review(1, 5),
      { ...review(2, 1), attributes: { ...review(2, 1).attributes, type: 'ofCustomer' } },
      { ...review(3, 1), attributes: { ...review(3, 1).attributes, state: 'pending' } },
      { ...review(4, 1), relationships: { subject: { data: { id: 'someone-else' } } } },
    ];
    const t = trustOf(sales(1), revs);
    expect(t.positivePercent).toBe(100);
    expect(t.positiveOf).toBe(1);
  });

  it('no reviews: no % (the page says "No reviews yet")', () => {
    expect(trustOf(sales(2)).positivePercent).toBeNull();
  });

  it('days to ship: business days, average of the last 20 shipped sales', () => {
    // Paid Monday 7 Dec, 10 am New York; shipped 2 days later: 2 business days each
    const monday = (NOW - Date.parse('2026-12-07T15:00:00Z')) / DAY;
    const t = trustOf(sales(3, { paidDaysAgo: monday, shipHours: 48 }));
    expect(t.shipDays).toBe(2);
    expect(t.shipOrders).toBe(3);
  });

  it('claims: opened in the last 90 days', () => {
    const txs = [
      sale(1, { kind: 'claim-paid', claimDaysAgo: 10 }),
      sale(2, { kind: 'claim-refunded', claimDaysAgo: 89 }),
      sale(3, { kind: 'claim-refunded', paidDaysAgo: 200, claimDaysAgo: 120 }),
    ];
    expect(trustOf(txs).claims90).toBe(2);
  });

  it('a seller with nothing: zeros and nulls, and "New seller"', () => {
    const t = trustOf([]);
    expect(t).toMatchObject({
      sales: 0,
      positivePercent: null,
      shipDays: null,
      claims90: 0,
      newSeller: true,
    });
    Object.values(t.badges).forEach(b => expect(b.earned).toBe(false));
  });
});

// ================ Fix round 2, fix 4: one rule for a sale ================ //

describe('Fix round 2: one rule for a sale feeds the number and every badge', () => {
  it('a seller with 5 paid orders that are not delivered shows 0 sales and no On Patrol badge', () => {
    const txs = [
      ...sales(3, { kind: 'paid', paidDaysAgo: 2 }),
      ...sales(2, { kind: 'shipped', paidDaysAgo: 3 }, 3),
    ];
    const t = trustOf(txs);
    expect(t.sales).toBe(0);
    expect(t.newSeller).toBe(true);
    expect(t.badges['on-patrol']).toMatchObject({ earned: false, have: 0, need: 5 });
    // The progress lines read the same number: "0 of 5 sales needed"
    expect(t.badges['truth-teller']).toMatchObject({ earned: false, have: 0, need: 5 });
    expect(t.badges.speedster).toMatchObject({ earned: false, have: 0, need: 5 });
  });

  it('the same 5 orders count once they are delivered', () => {
    const txs = sales(5, { kind: 'received', paidDaysAgo: 5 });
    const t = trustOf(txs);
    expect(t.sales).toBe(5);
    expect(t.newSeller).toBe(false);
    expect(t.badges['on-patrol'].earned).toBe(true);
  });
});

// ================ The six badges ================ //

describe('Truth Teller: no "not as described" claim in the last 20 sales, 5+ sales', () => {
  it('earned with 5 clean sales', () => {
    expect(trustOf(sales(5)).badges['truth-teller'].earned).toBe(true);
  });
  it('not before 5 sales, with progress', () => {
    expect(trustOf(sales(4)).badges['truth-teller']).toMatchObject({
      earned: false,
      have: 4,
      need: 5,
      note: 'sales',
    });
  });
  it('lost with a "not as described" claim on a recent sale', () => {
    const txs = [...sales(6, {}, 10), sale(1, { kind: 'claim-paid', reason: 'not-as-described' })];
    expect(trustOf(txs).badges['truth-teller']).toMatchObject({ earned: false, note: 'claim' });
  });
  it('a "damaged in shipping" claim does not count against it', () => {
    const txs = [...sales(6, {}, 10), sale(1, { kind: 'claim-paid', reason: 'damaged' })];
    expect(trustOf(txs).badges['truth-teller'].earned).toBe(true);
  });
  it('a claim with no reason (older claims) counts against it, to be safe', () => {
    const txs = [...sales(6, {}, 10), sale(1, { kind: 'claim-paid' })];
    expect(trustOf(txs).badges['truth-teller'].earned).toBe(false);
  });
  it('comes back once the claim is older than the last 20 sales', () => {
    const old = sale(100, { kind: 'claim-paid', reason: 'not-as-described', paidDaysAgo: 300 });
    expect(trustOf([...sales(20), old]).badges['truth-teller'].earned).toBe(true);
    expect(trustOf([...sales(19), old]).badges['truth-teller'].earned).toBe(false);
  });
  it('knows a claim reason', () => {
    expect(isNotAsDescribedClaim(sale(1, { kind: 'claim-paid', reason: 'other' }))).toBe(false);
    expect(isNotAsDescribedClaim(sale(1, { kind: 'completed' }))).toBe(false);
  });
});

describe('Secret Identity: Verified, from Stripe', () => {
  it('earned only when Stripe says verified', () => {
    expect(trustOf([], [], true).badges['id-verified'].earned).toBe(true);
    expect(trustOf([], [], false).badges['id-verified']).toMatchObject({
      earned: false,
      note: 'not-verified',
    });
    expect(trustOf([], [], null).badges['id-verified']).toMatchObject({
      earned: false,
      note: 'unchecked',
    });
  });
  it("reads Stripe's account: a person verified by Stripe", () => {
    expect(isStripeIdentityVerified({ individual: { verification: { status: 'verified' } } })).toBe(
      true
    );
    expect(isStripeIdentityVerified({ individual: { verification: { status: 'pending' } } })).toBe(
      false
    );
    expect(isStripeIdentityVerified(null)).toBe(false);
  });
  it("reads Stripe's account: a company with payouts on and no identity check due", () => {
    const company = { payouts_enabled: true, requirements: { currently_due: [] } };
    expect(isStripeIdentityVerified(company)).toBe(true);
    const due = {
      payouts_enabled: true,
      requirements: { currently_due: ['representative.verification.document'] },
    };
    expect(isStripeIdentityVerified(due)).toBe(false);
    expect(isStripeIdentityVerified({ ...company, payouts_enabled: false })).toBe(false);
  });
});

describe('Speedster: ships within 1 business day on average, last 20 sales, 5+ sales', () => {
  // Paid Monday 7 Dec 10 am New York
  const monday = (NOW - Date.parse('2026-12-07T15:00:00Z')) / DAY;
  it('earned shipping the same or next day', () => {
    const txs = [
      ...sales(3, { paidDaysAgo: monday }),
      ...sales(2, { paidDaysAgo: monday, shipHours: 24 }, 3),
    ];
    const t = trustOf(txs);
    expect(t.shipDays).toBe(0.4);
    expect(t.badges.speedster.earned).toBe(true);
  });
  it('lost when the average is over 1 day', () => {
    const txs = sales(5, { paidDaysAgo: monday, shipHours: 48 });
    expect(trustOf(txs).badges.speedster).toMatchObject({
      earned: false,
      have: 2,
      need: 1,
      note: 'slow',
    });
  });
  it('not before 5 sales', () => {
    expect(trustOf(sales(4, { paidDaysAgo: monday })).badges.speedster.note).toBe('sales');
  });
});

describe('On Patrol: 5 or more completed sales in the last 30 days', () => {
  it('earned with 5 sales delivered in 30 days, refunds left out', () => {
    const txs = [...sales(5, { paidDaysAgo: 10 }), sale(20, { kind: 'refunded', paidDaysAgo: 5 })];
    expect(trustOf(txs).badges['on-patrol'].earned).toBe(true);
  });
  it('fix round 2: a paid order still waiting for delivery does not count yet', () => {
    const txs = [...sales(4, { paidDaysAgo: 10 }), sale(9, { kind: 'shipped', paidDaysAgo: 1 })];
    expect(trustOf(txs).badges['on-patrol']).toMatchObject({
      earned: false,
      have: 4,
      need: 5,
      note: 'recent-sales',
    });
  });
  it('counts from the day the order was delivered, not the day it was paid', () => {
    // Paid 31 days ago, delivered 2 days after shipping: 29 days ago
    expect(trustOf(sales(5, { paidDaysAgo: 31 })).badges['on-patrol'].earned).toBe(true);
  });
  it('drops off by itself when the 30 days pass', () => {
    // Delivered about 23 days ago
    const txs = sales(5, { paidDaysAgo: 25 });
    expect(trustOf(txs).badges['on-patrol'].earned).toBe(true);
    const nineDaysLater = trustOf(txs, [], null, NOW + 9 * DAY);
    expect(nineDaysLater.badges['on-patrol']).toMatchObject({
      earned: false,
      have: 0,
      need: 5,
      note: 'recent-sales',
    });
  });
});

describe('Fan Favorite: 20 or more reviews and 95% or more positive', () => {
  it('earned at 19 of the last 20 positive', () => {
    const t = trustOf(sales(20), [...reviews(19, 5), review(19, 1)]);
    expect(t.positivePercent).toBe(95);
    expect(t.badges['fan-favorite'].earned).toBe(true);
  });
  it('not at 18 of 20, with the % as progress', () => {
    const t = trustOf(sales(20), [...reviews(18, 5), ...reviews(2, 1, 18)]);
    expect(t.badges['fan-favorite']).toMatchObject({
      earned: false,
      have: 90,
      need: 95,
      note: 'percent',
    });
  });
  it('not with 19 reviews: "19 of 20"', () => {
    expect(trustOf(sales(19), reviews(19, 5)).badges['fan-favorite']).toMatchObject({
      earned: false,
      have: 19,
      need: 20,
      note: 'reviews',
    });
  });
});

describe('Team-Up: 3 or more buyers who ordered again', () => {
  it('earned with 3 buyers who each bought twice', () => {
    const txs = ['a', 'b', 'c'].flatMap((buyer, i) => [
      sale(i * 2, { buyer }),
      sale(i * 2 + 1, { buyer }),
    ]);
    expect(trustOf(txs).badges['team-up'].earned).toBe(true);
  });
  it('a refunded second order does not count', () => {
    const txs = [
      ...['a', 'b'].flatMap((buyer, i) => [sale(i * 2, { buyer }), sale(i * 2 + 1, { buyer })]),
      sale(10, { buyer: 'c' }),
      sale(11, { buyer: 'c', kind: 'refunded' }),
    ];
    expect(trustOf(txs).badges['team-up']).toMatchObject({ earned: false, have: 2, need: 3 });
  });
});

describe('Origin Story ("New seller"): until the first 5 sales', () => {
  it('is a label until 5 completed sales', () => {
    expect(trustOf(sales(4)).newSeller).toBe(true);
    expect(trustOf(sales(5)).newSeller).toBe(false);
  });
});

describe('Every rule number comes from the trust config', () => {
  it('changing a number in the config changes the badge', () => {
    const before = trust.sellerBadges.onPatrolSales;
    trust.sellerBadges.onPatrolSales = 3;
    try {
      expect(trustOf(sales(3, { paidDaysAgo: 5 })).badges['on-patrol'].earned).toBe(true);
    } finally {
      trust.sellerBadges.onPatrolSales = before;
    }
  });
});

// ================ The job ================ //

const fakeSharetribe = ({ txs = [], revs = [], metadata = {}, user = {}, account } = {}) => {
  const writes = [];
  const reads = [];
  const client = {
    get: async (path, query) => {
      reads.push([path, query]);
      if (path === 'users/show') {
        return {
          data: {
            id: { uuid: SELLER },
            type: 'user',
            attributes: { banned: false, deleted: false, ...user, profile: { metadata } },
            relationships: account
              ? { stripeAccount: { data: { id: 'sa-1', type: 'stripeAccount' } } }
              : {},
          },
          included: account
            ? [{ id: 'sa-1', type: 'stripeAccount', attributes: { stripeAccountId: account } }]
            : [],
        };
      }
      if (path === 'transactions/query' && query.customerId) {
        return { data: [], meta: { totalPages: 1 } };
      }
      if (path === 'transactions/query') {
        return { data: txs, included: revs, meta: { totalPages: 1 } };
      }
      throw new Error(`unexpected ${path}`);
    },
    post: async (path, body) => {
      writes.push([path, body]);
      return { data: {} };
    },
  };
  return { client, writes, reads };
};

describe('The job saves the badges in the seller metadata', () => {
  const now = () => new Date(NOW);

  it('saves "sellerTrust" with the numbers and badges', async () => {
    const { client, writes } = fakeSharetribe({ txs: sales(5, { paidDaysAgo: 3 }) });
    await recountSeller(client, SELLER, { now });
    expect(writes).toHaveLength(1);
    expect(writes[0][0]).toBe('users/update_profile');
    const saved = writes[0][1].metadata.sellerTrust;
    expect(saved.sales).toBe(5);
    expect(saved.badges['on-patrol'].earned).toBe(true);
    expect(saved.badges['id-verified'].note).toBe('unchecked');
  });

  it('a changed order changes the badge on the next run, and an unchanged run writes nothing', async () => {
    const first = fakeSharetribe({ txs: sales(5, { paidDaysAgo: 3 }) });
    await recountSeller(first.client, SELLER, { now });
    const saved = first.writes[0][1].metadata;

    // Same orders, saved values read back with their keys in another order: no write
    const reordered = JSON.parse(
      JSON.stringify(saved, (k, v) =>
        v && typeof v === 'object' && !Array.isArray(v)
          ? Object.fromEntries(Object.entries(v).reverse())
          : v
      )
    );
    const again = fakeSharetribe({ txs: sales(5, { paidDaysAgo: 3 }), metadata: reordered });
    expect((await recountSeller(again.client, SELLER, { now })).changed).toEqual([]);
    expect(again.writes).toHaveLength(0);

    // One of those sales is refunded: On Patrol drops
    const changed = [
      ...sales(4, { paidDaysAgo: 3 }),
      sale(4, { kind: 'refunded', paidDaysAgo: 3 }),
    ];
    const later = fakeSharetribe({ txs: changed, metadata: saved });
    await recountSeller(later.client, SELLER, { now });
    expect(later.writes[0][1].metadata.sellerTrust.badges['on-patrol'].earned).toBe(false);
  });

  it("asks Stripe for ID verified with the seller's Stripe account", async () => {
    const asked = [];
    const stripeIdentity = {
      isVerified: async id => {
        asked.push(id);
        return true;
      },
    };
    const { client, reads, writes } = fakeSharetribe({
      user: { stripeConnected: true },
      account: 'acct_1TestAccount',
    });
    await recountSeller(client, SELLER, { now, stripeIdentity });
    expect(reads[0][1].include).toBe('stripeAccount');
    expect(asked).toEqual(['acct_1TestAccount']);
    expect(writes[0][1].metadata.sellerTrust.badges['id-verified'].earned).toBe(true);
  });

  it('keeps the saved ID verified when Stripe cannot be asked right now', async () => {
    const stripeIdentity = {
      isVerified: async () => {
        throw new Error('Stripe answered 503');
      },
    };
    const metadata = { sellerTrust: { badges: { 'id-verified': { earned: true } } } };
    const { client, writes } = fakeSharetribe({
      user: { stripeConnected: true },
      account: 'acct_1TestAccount',
      metadata,
    });
    await recountSeller(client, SELLER, { now, stripeIdentity });
    expect(writes[0][1].metadata.sellerTrust.badges['id-verified'].earned).toBe(true);
  });

  it('a seller without Stripe connected is not ID verified', async () => {
    const stripeIdentity = { isVerified: async () => true };
    const { client, writes } = fakeSharetribe({
      txs: sales(1),
      user: { stripeConnected: false },
    });
    await recountSeller(client, SELLER, { now, stripeIdentity });
    expect(writes[0][1].metadata.sellerTrust.badges['id-verified'].note).toBe('not-verified');
  });

  it('saves no badges while the switch is off', async () => {
    const before = trust.switches.sellerBadges;
    trust.switches.sellerBadges = false;
    try {
      const { client, writes } = fakeSharetribe({ txs: sales(5) });
      await recountSeller(client, SELLER, { now });
      expect(writes[0][1].metadata).not.toHaveProperty('sellerTrust');
    } finally {
      trust.switches.sellerBadges = before;
    }
  });
});

describe('The daily pass', () => {
  const userOf = (id, attributes = {}) => ({
    id: { uuid: id },
    type: 'user',
    attributes: { profile: { metadata: {} }, ...attributes },
  });

  it('counts sellers only: Stripe connected, sold before, or with saved badges', () => {
    expect(isSellerToCount(userOf('a', { stripeConnected: true }))).toBe(true);
    expect(isSellerToCount(userOf('b', { profile: { metadata: { successfulSales: 2 } } }))).toBe(
      true
    );
    expect(isSellerToCount(userOf('c', { profile: { metadata: { sellerTrust: {} } } }))).toBe(true);
    expect(isSellerToCount(userOf('d'))).toBe(false);
    expect(isSellerToCount(userOf('e', { stripeConnected: true, banned: true }))).toBe(false);
  });

  it('goes through every page and keeps going when one seller fails', async () => {
    const pages = {
      1: [userOf('a', { stripeConnected: true }), userOf('b')],
      2: [userOf('c', { stripeConnected: true })],
    };
    const client = {
      get: async (path, query) => ({ data: pages[query.page], meta: { totalPages: 2 } }),
    };
    const counted = [];
    const pass = createDailyPass({
      client,
      recount: async id => {
        counted.push(id);
        if (id === 'a') throw new Error('boom');
        return { changed: ['sellerTrust'] };
      },
    });
    expect(await pass.runOnce()).toEqual({ users: 3, sellers: 2, updated: 1, failed: 1 });
    expect(counted).toEqual(['a', 'c']);
  });
});

describe('Asking Stripe', () => {
  it('reads the account with the key in the header only', async () => {
    const sent = [];
    const stripe = createStripeIdentity({
      key: 'rk_test_abcdefgh12345678',
      transport: async (url, options) => {
        sent.push([url, options]);
        return {
          ok: true,
          json: async () => ({ individual: { verification: { status: 'verified' } } }),
        };
      },
    });
    expect(await stripe.isVerified('acct_1TestAccount')).toBe(true);
    expect(sent[0][0]).toBe('https://api.stripe.com/v1/accounts/acct_1TestAccount');
    expect(sent[0][1].headers.Authorization).toBe('Bearer rk_test_abcdefgh12345678');
  });

  it('never asks for an odd account ID, and fails without the key in the message', async () => {
    let called = false;
    const stripe = createStripeIdentity({
      key: 'rk_test_abcdefgh12345678',
      transport: async () => {
        called = true;
        return { ok: false, status: 401 };
      },
    });
    expect(await stripe.isVerified('../users')).toBe(false);
    expect(called).toBe(false);
    await expect(stripe.isVerified('acct_1TestAccount')).rejects.toThrow('Stripe answered 401');
    await stripe.isVerified('acct_1TestAccount').catch(e => {
      expect(e.message).not.toContain('rk_test');
    });
  });

  it('takes only a Stripe key from the environment', () => {
    expect(settings.stripeKey({ CAPESWAP_STRIPE_READ_KEY: 'rk_test_abcdefgh12345678' })).toBe(
      'rk_test_abcdefgh12345678'
    );
    expect(settings.stripeKey({ CAPESWAP_STRIPE_READ_KEY: 'pk_test_abcdefgh12345678' })).toBeNull();
    expect(settings.stripeKey({})).toBeNull();
  });

  it('runs the daily pass every 24 hours unless told otherwise', () => {
    expect(settings.dailyMs({})).toBe(24 * HOUR);
    expect(settings.dailyMs({ CAPESWAP_SELLER_BADGES_EVERY_HOURS: '6' })).toBe(6 * HOUR);
    expect(settings.dailyMs({ CAPESWAP_SELLER_BADGES_EVERY_HOURS: '0' })).toBe(24 * HOUR);
  });
});

describe('Counted numbers for the page', () => {
  it('sellerNumbersOf gives the counts the progress uses', () => {
    const n = sellerNumbersOf(sales(3, { paidDaysAgo: 5 }), [], { sellerId: SELLER, now: NOW });
    expect(n).toMatchObject({ sales: 3, recentSales: 3, repeatBuyers: 0, notAsDescribed: 0 });
  });
});
