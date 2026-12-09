const {
  cleanChips,
  packingAverageOf,
  packingBadgeOf,
  packingStateOf,
} = require('./capeswapPackingScoreCore');

const at = (transition, createdAt) => ({ transition, createdAt });
const paid = at('transition/confirm-payment', '2026-12-01T10:00:00Z');
const delivered = at('transition/mark-delivered', '2026-12-03T10:00:00Z');
const received = at('transition/mark-received', '2026-12-04T09:00:00Z');
const rating = (score, ratedAt = '2026-12-05T10:00:00Z') => ({
  score,
  chips: [],
  ratedAt,
  changedAt: ratedAt,
});

describe('Packing Score (15): when the buyer is asked', () => {
  const base = { deliveryMethod: 'shipping', saved: null };

  it('opens when the order is marked received', () => {
    const state = packingStateOf({
      ...base,
      lastTransition: received.transition,
      transitions: [paid, delivered, received],
      now: '2026-12-04T09:01:00Z',
    });
    expect(state.status).toBe('open');
  });

  it('or 2 days after it was marked delivered', () => {
    const params = {
      ...base,
      lastTransition: delivered.transition,
      transitions: [paid, delivered],
    };
    expect(packingStateOf({ ...params, now: '2026-12-05T09:59:00Z' }).status).toBe('none');
    expect(packingStateOf({ ...params, now: '2026-12-05T10:00:00Z' }).status).toBe('open');
  });

  it('not for pickup, before delivery, after a cancel or during a claim', () => {
    const now = '2026-12-20T10:00:00Z';
    const transitions = [paid, delivered, received];
    expect(
      packingStateOf({
        ...base,
        deliveryMethod: 'pickup',
        lastTransition: received.transition,
        transitions,
        now,
      }).status
    ).toBe('none');
    for (const lastTransition of [
      'transition/confirm-payment',
      'transition/cancel',
      'transition/dispute',
    ]) {
      expect(packingStateOf({ ...base, lastTransition, transitions, now }).status).toBe('none');
    }
  });

  it('can be changed for 7 days after the first answer, then stays as it is', () => {
    const params = {
      deliveryMethod: 'shipping',
      lastTransition: received.transition,
      transitions: [paid, delivered, received],
      saved: rating(4),
    };
    const day7 = packingStateOf({ ...params, now: '2026-12-12T10:00:00Z' });
    expect(day7).toEqual({
      status: 'open',
      saved: rating(4),
      changeUntil: '2026-12-12T10:00:00.000Z',
    });
    expect(packingStateOf({ ...params, now: '2026-12-12T10:00:01Z' }).status).toBe('locked');
  });

  it('takes only the three known chips', () => {
    expect(cleanChips(['box-crushed', 'double-boxed', 'double-boxed'])).toEqual([
      'double-boxed',
      'box-crushed',
    ]);
    expect(cleanChips(undefined)).toEqual([]);
    expect(cleanChips(['great!'])).toBe(null);
  });
});

describe('Packing Score (15): packing averages', () => {
  it('averages the orders’ ratings to 2 decimals, leaving out anything broken', () => {
    expect(
      packingAverageOf([rating(5), rating(4), rating(5), { score: 9 }, null, rating(5)])
    ).toEqual({ avg: 4.75, count: 4 });
    expect(packingAverageOf([rating(4), rating(5), rating(5)])).toEqual({ avg: 4.67, count: 3 });
    expect(packingAverageOf([])).toBe(null);
  });

  it('shows the seller’s line from 3 ratings: "pro" at 4.5 or more', () => {
    expect(packingBadgeOf({ avg: 5, count: 2 })).toBe(null);
    expect(packingBadgeOf({ avg: 4.67, count: 3 })).toEqual({
      pro: true,
      average: '4.6',
      count: 3,
    });
    expect(packingBadgeOf({ avg: 4.5, count: 10 })).toEqual({
      pro: true,
      average: '4.5',
      count: 10,
    });
    expect(packingBadgeOf({ avg: 4.9, count: 40 }).average).toBe('4.9');
    expect(packingBadgeOf({ avg: 4.49, count: 12 })).toEqual({
      pro: false,
      average: '4.4',
      count: 12,
    });
    expect(packingBadgeOf({ avg: 4.12, count: 12 })).toEqual({
      pro: false,
      average: '4.1',
      count: 12,
    });
  });
});
