import {
  CAPESWAP_SOURCE,
  ESTIMATE_SOURCE,
  MAX_HISTORY_POINTS,
  OTHER_CATEGORY,
  capeswapValueFor,
  chartLine,
  chipChange,
  collectionTotal,
  currentValueOf,
  gainVsPaid,
  historyWithSnapshot,
  identityKey,
  itemRefreshParams,
  itemTrend,
  itemValueParams,
  itemsWithoutValue,
  middlePrice,
  priceChangeOnDay,
  saleOf,
  snapshotOf,
  valueByCategory,
  weekStart,
} from './capeswapValueCore';

const NOW = new Date('2026-12-07T12:00:00Z'); // a Monday
const usd = amount => ({ amount, currency: 'USD' });
const daysAgo = n => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const IDENTITY = { brand: 'Hasbro', line: 'Marvel Legends', itemNumber: 'F0185', edition: '' };

const item = ({
  id = 'i1',
  estimate,
  paid,
  category = 'comics',
  condition = 'like-new',
  grade,
  history,
  createdDaysAgo = 400,
  state = 'published',
  sold = false,
  source,
  used,
  suggestion,
  capeswapHistory,
  keep,
  identity = IDENTITY,
} = {}) => ({
  id: { uuid: id },
  attributes: {
    state,
    createdAt: new Date(NOW.getTime() - createdDaysAgo * 86400000),
    publicData: {
      listingType: 'capeswap-collection',
      collectionCategory: category,
      collectionCondition: condition,
      ...(grade ? { collectionGrade: grade } : {}),
      ...(sold ? { collectionState: 'sold' } : {}),
    },
    privateData: {
      ...(estimate != null ? { estimatedValue: usd(estimate) } : {}),
      ...(paid != null ? { paidPrice: usd(paid) } : {}),
      ...(history ? { valueHistory: history } : {}),
      ...(source ? { valueSource: source } : {}),
      ...(used ? { capeswapUsed: used } : {}),
      ...(suggestion ? { capeswapValue: suggestion } : {}),
      ...(capeswapHistory ? { capeswapHistory } : {}),
      ...(keep ? { keepCapeswapUpdated: true } : {}),
      ...(identity ? { itemIdentity: identity } : {}),
    },
  },
});

describe('the total', () => {
  it('adds up the current values of the items in the collection now', () => {
    const items = [
      item({ id: 'a', estimate: 10000 }),
      item({ id: 'b', estimate: 2550 }),
      item({ id: 'c' }), // no value yet: counts as $0
      item({ id: 'd', estimate: 5000, sold: true }), // sold
      item({ id: 'e', estimate: 7000, state: 'closed' }), // removed
    ];
    expect(collectionTotal(items)).toBe(12550);
    expect(itemsWithoutValue(items)).toBe(1);
  });

  it('uses the CapeSwap value only when the owner chose it', () => {
    const cs = { amount: 9000, currency: 'USD', sales: 3, updatedAt: '2026-12-07' };
    expect(collectionTotal([item({ estimate: 10000, suggestion: cs })])).toBe(10000);
    expect(
      collectionTotal([item({ estimate: 10000, suggestion: cs, source: 'capeswap', used: cs })])
    ).toBe(9000);
    expect(currentValueOf(item({ estimate: 10000, source: 'capeswap' })).source).toBe(
      ESTIMATE_SOURCE
    );
  });

  it('is 0 for an empty collection', () => {
    expect(collectionTotal([])).toBe(0);
    expect(collectionTotal(undefined)).toBe(0);
  });
});

describe('where the value is', () => {
  it('shows the 4 biggest categories, then Other, with shares adding up to 100%', () => {
    const categories = [
      'comics',
      'action-figures',
      'statues',
      'trading-cards',
      'vinyl-figures',
      'lego-sets',
      'apparel',
      'cosplay-props',
    ];
    // 40 items across 8 categories, with uneven values
    const items = Array.from({ length: 40 }, (_, i) =>
      item({ id: `i${i}`, category: categories[i % 8], estimate: 1000 + i * 337 })
    );
    const rows = valueByCategory(items);
    expect(rows).toHaveLength(5);
    expect(rows[4].category).toBe(OTHER_CATEGORY);
    const named = rows.slice(0, 4).map(r => r.amount);
    expect([...named].sort((a, b) => b - a)).toEqual(named);
    expect(rows.reduce((s, r) => s + r.share, 0)).toBe(100);
    expect(rows.reduce((s, r) => s + r.amount, 0)).toBe(collectionTotal(items));
    expect(rows.reduce((s, r) => s + r.fraction, 0)).toBeCloseTo(1, 10);
  });

  it('adds up to 100% when the exact shares are thirds', () => {
    const rows = valueByCategory([
      item({ id: 'a', category: 'comics', estimate: 100 }),
      item({ id: 'b', category: 'statues', estimate: 100 }),
      item({ id: 'c', category: 'apparel', estimate: 100 }),
    ]);
    expect(rows.map(r => r.share).sort()).toEqual([33, 33, 34]);
  });

  it('gives one category one full bar', () => {
    const rows = valueByCategory([
      item({ id: 'a', estimate: 100 }),
      item({ id: 'b', estimate: 900 }),
    ]);
    expect(rows).toEqual([{ category: 'comics', amount: 1000, share: 100, fraction: 1 }]);
  });

  it('puts items without a category in Other, and leaves out sold items and items without value', () => {
    const rows = valueByCategory([
      item({ id: 'a', estimate: 300 }),
      item({ id: 'b', estimate: 100, category: null }),
      item({ id: 'c', estimate: 999, sold: true }),
      item({ id: 'd' }),
    ]);
    expect(rows.map(r => [r.category, r.amount, r.share])).toEqual([
      ['comics', 300, 75],
      [OTHER_CATEGORY, 100, 25],
    ]);
  });
});

describe('the chip: price changes only', () => {
  // An item added 400 days ago at $100, worth $120 a year ago and $150 now
  const old = item({
    id: 'old',
    estimate: 15000,
    history: [
      { d: daysAgo(400), v: 10000 },
      { d: daysAgo(380), v: 12000 },
      { d: daysAgo(30), v: 15000 },
    ],
  });

  it('compares each item with its value 12 months ago', () => {
    expect(chipChange({ items: [old], history: [], now: NOW })).toEqual({
      change: 3000,
      isYear: true,
    });
  });

  it('does not move when an item is added', () => {
    const added = item({
      id: 'new',
      estimate: 50000,
      createdDaysAgo: 0,
      history: [{ d: daysAgo(0), v: 50000 }],
    });
    expect(chipChange({ items: [old, added], history: [], now: NOW }).change).toBe(3000);
    // The total moves, the chip does not
    expect(collectionTotal([old, added])).toBe(65000);
  });

  it('counts an item added this year from the day it was added', () => {
    const later = item({
      id: 'later',
      estimate: 9000,
      createdDaysAgo: 100,
      history: [{ d: daysAgo(100), v: 10000 }, { d: daysAgo(10), v: 9000 }],
    });
    expect(chipChange({ items: [old, later], history: [], now: NOW }).change).toBe(2000);
  });

  it('does not move when an item is removed or sold', () => {
    const gone = item({
      id: 'gone',
      estimate: 13000,
      createdDaysAgo: 200,
      history: [{ d: daysAgo(200), v: 10000 }, { d: daysAgo(50), v: 13000 }],
    });
    const before = chipChange({ items: [old, gone], history: [], now: NOW }).change;
    const removed = { ...gone, attributes: { ...gone.attributes, state: 'closed' } };
    const sold = item({
      id: 'gone',
      estimate: 13000,
      createdDaysAgo: 200,
      sold: true,
      state: 'closed',
      history: gone.attributes.privateData.valueHistory,
    });
    expect(chipChange({ items: [old, removed], history: [], now: NOW }).change).toBe(before);
    expect(chipChange({ items: [old, sold], history: [], now: NOW }).change).toBe(before);
    // ... while the total drops by the item's value
    expect(collectionTotal([old, removed])).toBe(15000);
  });

  it('goes down when values drop', () => {
    const dropping = item({
      id: 'drop',
      estimate: 7000,
      createdDaysAgo: 500,
      history: [{ d: daysAgo(500), v: 10000 }, { d: daysAgo(20), v: 7000 }],
    });
    expect(chipChange({ items: [dropping], history: [], now: NOW })).toEqual({
      change: -3000,
      isYear: true,
    });
  });

  it('says "since you started" for a collection under 12 months old', () => {
    const young = item({
      id: 'young',
      estimate: 11000,
      createdDaysAgo: 120,
      history: [{ d: daysAgo(120), v: 10000 }, { d: daysAgo(5), v: 11000 }],
    });
    expect(chipChange({ items: [young], history: [], now: NOW })).toEqual({
      change: 1000,
      isYear: false,
    });
  });

  it('uses the price-change part of the snapshot saved 12 months ago', () => {
    const history = [{ d: weekStart(daysAgo(365)), v: 12000, c: 2500, at: daysAgo(364) }];
    // Now: +5000 since added; then: +2500 (saved). The chip is the difference.
    expect(chipChange({ items: [old], history, now: NOW })).toEqual({
      change: 2500,
      isYear: true,
    });
  });

  it('is null with no collection at all', () => {
    expect(chipChange({ items: [], history: [], now: NOW })).toBeNull();
  });

  it('the price-change part ignores the first value of each item', () => {
    expect(priceChangeOnDay([old], daysAgo(0))).toBe(5000);
    expect(priceChangeOnDay([old], daysAgo(390))).toBe(0);
  });
});

describe('weekly snapshots', () => {
  it('saves this week once and replaces it later in the same week', () => {
    const first = historyWithSnapshot([], { total: 1000, change: 0 }, NOW);
    expect(first).toEqual([{ d: '2026-12-07', v: 1000, c: 0, at: '2026-12-07' }]);
    expect(historyWithSnapshot(first, { total: 1000, change: 0 }, NOW)).toBeNull();
    const later = new Date('2026-12-10T09:00:00Z');
    expect(historyWithSnapshot(first, { total: 1500, change: 200 }, later)).toEqual([
      { d: '2026-12-07', v: 1500, c: 200, at: '2026-12-10' },
    ]);
  });

  it('fills missed weeks by carrying the last value forward', () => {
    const history = [{ d: '2026-11-16', v: 1000, c: 10, at: '2026-11-17' }];
    expect(historyWithSnapshot(history, { total: 1300, change: 40 }, NOW)).toEqual([
      { d: '2026-11-16', v: 1000, c: 10, at: '2026-11-17' },
      { d: '2026-11-23', v: 1000, c: 10, f: 1 },
      { d: '2026-11-30', v: 1000, c: 10, f: 1 },
      { d: '2026-12-07', v: 1300, c: 40, at: '2026-12-07' },
    ]);
  });

  it('keeps two years of weekly points', () => {
    const history = [{ d: '2022-01-03', v: 500, c: 0 }];
    const next = historyWithSnapshot(history, { total: 900, change: 0 }, NOW);
    expect(next).toHaveLength(MAX_HISTORY_POINTS);
    expect(next[next.length - 1]).toEqual({ d: '2026-12-07', v: 900, c: 0, at: '2026-12-07' });
    expect(next.slice(0, -1).every(p => p.v === 500 && p.f === 1)).toBe(true);
  });

  it('works with the old points that had no price-change part', () => {
    const next = historyWithSnapshot([{ d: '2026-11-30', v: 700 }], { total: 800, change: 0 }, NOW);
    expect(next).toEqual([
      { d: '2026-11-30', v: 700, c: null },
      { d: '2026-12-07', v: 800, c: 0, at: '2026-12-07' },
    ]);
  });

  it('a snapshot is the total and the price-change part', () => {
    const a = item({
      estimate: 1500,
      history: [{ d: daysAgo(30), v: 1000 }, { d: daysAgo(3), v: 1500 }],
    });
    expect(snapshotOf([a], NOW)).toEqual({ total: 1500, change: 500 });
  });
});

describe('the chart', () => {
  it('is a flat line with under 2 points', () => {
    const line = chartLine([], 5000, NOW);
    expect(line.flat).toBe(true);
    expect(line.points).toHaveLength(2);
    expect(line.points[0].y).toBe(line.points[1].y);
  });

  it('draws the weekly points of the last year and today', () => {
    const history = [
      { d: '2025-12-08', v: 1000, c: 0 },
      { d: '2026-06-01', v: 1500, c: 0 },
      { d: '2026-11-30', v: 2000, c: 0 },
    ];
    const line = chartLine(history, 2500, NOW);
    expect(line.flat).toBe(false);
    expect(line.fullYear).toBe(true);
    expect(line.points).toHaveLength(4);
    expect(line.points[3]).toEqual({ x: 800, y: 40 });
  });
});

describe('CapeSwap value: 3 sales in 90 days', () => {
  const sale = (amount, days, extra = {}) => ({
    key: 'hasbro|marvellegends|f0185|#like-new',
    amount,
    completedAt: new Date(NOW.getTime() - days * 86400000).toISOString(),
    listingId: `l${amount}`,
    ...extra,
  });
  const collected = item({ estimate: 5000 });

  it('needs at least 3 completed sales of the same item', () => {
    expect(capeswapValueFor(collected, [sale(4000, 3), sale(5000, 10)], NOW)).toBeNull();
    expect(
      capeswapValueFor(collected, [sale(4000, 3), sale(5000, 10), sale(9000, 20)], NOW)
    ).toEqual({ amount: 5000, currency: 'USD', sales: 3, updatedAt: '2026-12-07' });
  });

  it('only counts the last 90 days', () => {
    expect(
      capeswapValueFor(collected, [sale(4000, 3), sale(5000, 10), sale(9000, 91)], NOW)
    ).toBeNull();
    expect(
      capeswapValueFor(collected, [sale(4000, 3), sale(5000, 10), sale(9000, 89)], NOW)?.sales
    ).toBe(3);
  });

  it('takes the middle price; with an even count, between the two middle ones', () => {
    expect(middlePrice([100, 900, 300])).toBe(300);
    expect(middlePrice([100, 300, 400, 1000])).toBe(350);
    expect(
      capeswapValueFor(
        collected,
        [sale(1000, 1), sale(3000, 2), sale(4000, 3), sale(100000, 4)],
        NOW
      ).amount
    ).toBe(3500);
  });

  it('matches only the same item in similar condition', () => {
    const otherCondition = [sale(4000, 3), sale(5000, 10), sale(6000, 20)].map(s => ({
      ...s,
      key: 'hasbro|marvellegends|f0185|#good',
    }));
    expect(capeswapValueFor(collected, otherCondition, NOW)).toBeNull();
    const noNumber = item({
      estimate: 5000,
      identity: { brand: 'Hasbro', line: 'Marvel Legends' },
    });
    expect(
      capeswapValueFor(noNumber, [sale(4000, 3), sale(5000, 10), sale(6000, 20)], NOW)
    ).toBeNull();
  });

  it('reads the same item written differently as the same', () => {
    expect(identityKey({ brand: 'HASBRO', line: 'Marvel  Legends', itemNumber: '#F0185' })).toBe(
      identityKey({ brand: 'hasbro', line: 'marvel-legends', itemNumber: 'f0185' })
    );
    expect(identityKey({ brand: 'Marvel', itemNumber: 'No. 007' })).toBe('marvel||7|');
    expect(identityKey({ brand: '', itemNumber: '1' })).toBeNull();
  });

  it('turns a completed order into a sale, and leaves out cancelled orders', () => {
    const listing = {
      id: { uuid: 'sale-1' },
      attributes: {
        publicData: { condition: 'like-new' },
        privateData: { capeswapAi: { identity: IDENTITY } },
      },
    };
    const tx = steps => ({
      attributes: {
        transitions: steps.map((transition, i) => ({
          transition,
          createdAt: new Date(NOW.getTime() - (10 - i) * 86400000).toISOString(),
        })),
        lineItems: [
          { code: 'line-item/item', unitPrice: usd(4500), reversal: false },
          { code: 'line-item/shipping-fee', unitPrice: usd(800), reversal: false },
        ],
      },
    });
    expect(
      saleOf(
        tx(['transition/confirm-payment', 'transition/mark-delivered', 'transition/auto-complete']),
        listing
      )
    ).toEqual({
      key: 'hasbro|marvellegends|f0185|#like-new',
      amount: 4500,
      completedAt: new Date(NOW.getTime() - 8 * 86400000).toISOString(),
      listingId: 'sale-1',
    });
    expect(saleOf(tx(['transition/confirm-payment', 'transition/cancel']), listing)).toBeNull();
    expect(
      saleOf(tx(['transition/confirm-payment', 'transition/mark-delivered']), listing)
    ).toBeNull();
  });

  it('matches a graded item only with the same grade band', () => {
    const graded = item({ condition: 'graded', grade: 'grade-9-5-to-9-9' });
    const gradedSales = [1, 2, 3].map(d =>
      sale(10000, d, { key: 'hasbro|marvellegends|f0185|#graded:grade-9-5-to-9-9' })
    );
    expect(capeswapValueFor(graded, gradedSales, NOW)?.amount).toBe(10000);
    const noGrade = item({ condition: 'graded' });
    expect(capeswapValueFor(noGrade, gradedSales, NOW)).toBeNull();
  });
});

describe('item trends', () => {
  const cs = { amount: 10800, currency: 'USD', sales: 4, updatedAt: '2026-12-07' };

  it('shows only for items on CapeSwap value with 2 points weeks apart', () => {
    const points = [{ d: daysAgo(370), v: 10000 }, { d: daysAgo(1), v: 10800 }];
    const onCapeswap = item({ source: 'capeswap', used: cs, capeswapHistory: points });
    expect(itemTrend(onCapeswap, NOW)).toEqual({ percent: 8, period: '1y' });
    const onEstimate = item({ estimate: 10800, capeswapHistory: points, suggestion: cs });
    expect(itemTrend(onEstimate, NOW)).toBeNull();
    const tooClose = item({
      source: 'capeswap',
      used: cs,
      capeswapHistory: [{ d: daysAgo(14), v: 10000 }, { d: daysAgo(1), v: 10800 }],
    });
    expect(itemTrend(tooClose, NOW)).toBeNull();
    const onePoint = item({ source: 'capeswap', used: cs, capeswapHistory: [points[1]] });
    expect(itemTrend(onePoint, NOW)).toBeNull();
  });
});

describe('changing values never overwrites the estimate without asking', () => {
  const cs = { amount: 9000, currency: 'USD', sales: 3, updatedAt: '2026-12-07' };

  it('"Use this value" keeps the estimate and switches the source', () => {
    const it1 = item({ estimate: 10000, suggestion: cs, history: [{ d: daysAgo(40), v: 10000 }] });
    const change = itemValueParams(it1, { source: CAPESWAP_SOURCE }, { now: NOW });
    expect(change.privateData.estimatedValue).toEqual(usd(10000));
    expect(change.privateData.valueSource).toBe(CAPESWAP_SOURCE);
    expect(change.privateData.capeswapUsed).toEqual(cs);
    expect(change.privateData.valueHistory[change.privateData.valueHistory.length - 1]).toEqual({
      d: '2026-12-07',
      v: 9000,
    });
    // Values stay hidden from visitors unless the owner shows them
    expect(change.publicData).toEqual({ shownValue: null, shownValueSource: null });
    const shown = itemValueParams(it1, { source: CAPESWAP_SOURCE }, { now: NOW, showValues: true });
    expect(shown.publicData).toEqual({ shownValue: usd(9000), shownValueSource: 'capeswap' });
  });

  it('the server only suggests, unless the owner asked to keep the item updated', () => {
    const it1 = item({ estimate: 10000 });
    const suggestOnly = itemRefreshParams(it1, { capeswapValue: cs, now: NOW });
    expect(suggestOnly.privateData.capeswapValue).toEqual(cs);
    expect(suggestOnly.privateData.valueSource).toBeUndefined();
    expect(suggestOnly.privateData.estimatedValue).toBeUndefined();

    const kept = itemRefreshParams(item({ estimate: 10000, keep: true }), {
      capeswapValue: cs,
      now: NOW,
    });
    expect(kept.privateData.valueSource).toBe(CAPESWAP_SOURCE);
    expect(kept.privateData.capeswapUsed).toEqual(cs);
    expect(kept.privateData.estimatedValue).toBeUndefined();

    const all = itemRefreshParams(it1, { capeswapValue: cs, keepAllUpdated: true, now: NOW });
    expect(all.privateData.valueSource).toBe(CAPESWAP_SOURCE);
  });

  it('writes nothing when nothing changed', () => {
    const it1 = item({ estimate: 10000, suggestion: cs });
    expect(itemRefreshParams(it1, { capeswapValue: cs, now: NOW })).toBeNull();
    expect(
      itemRefreshParams(item({ estimate: 10000 }), { capeswapValue: null, now: NOW })
    ).toBeNull();
  });

  it('gain or loss against what was paid', () => {
    expect(gainVsPaid(item({ estimate: 15000, paid: 10000 }))).toEqual({
      amount: 5000,
      percent: 50,
    });
    expect(gainVsPaid(item({ estimate: 8000, paid: 10000 }))).toEqual({
      amount: -2000,
      percent: -20,
    });
    expect(gainVsPaid(item({ estimate: 8000 }))).toBeNull();
  });
});
