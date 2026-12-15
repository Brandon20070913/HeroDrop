const shipBy = require('./capeswapShipByCore');
const core = require('./capeswapLateShippingCore');

const DAY = 24 * 60 * 60 * 1000;
const COUNT_FROM = '2026-12-01';

// Paid Thursday Dec 17, 10:00 in New York: ship by Tuesday Dec 22, late from Wed Dec 23 00:00 NY
const PAID = '2026-12-17T15:00:00.000Z';
const DEADLINE = Date.parse('2026-12-23T05:00:00.000Z');

const order = ({
  id = 'aaaaaaaa-0000-4000-8000-000000000001',
  paidAt = PAID,
  shippedAt = null,
  cancelledAt = null,
  cancel = 'transition/auto-cancel',
  shipAfter,
  deliveryMethod = 'shipping',
  metadata = {},
  processVersion = 3,
} = {}) => ({
  id: { uuid: id },
  attributes: {
    processName: 'default-purchase',
    processVersion,
    protectedData: { deliveryMethod, ...(shipAfter ? { shipAfter } : {}) },
    metadata,
    transitions: [
      { transition: 'transition/request-payment', createdAt: paidAt },
      paidAt ? { transition: 'transition/confirm-payment', createdAt: paidAt } : null,
      shippedAt ? { transition: 'transition/mark-delivered', createdAt: shippedAt } : null,
      cancelledAt ? { transition: cancel, createdAt: cancelledAt } : null,
    ].filter(Boolean),
  },
});

const options = (now, extra = {}) => ({ now, countFrom: COUNT_FROM, ...extra });

describe('ship-by date', () => {
  it('counts 3 business days from the New York day of payment', () => {
    expect(shipBy.shipByDayOf(order())).toBe('2026-12-22');
    expect(shipBy.deadlineMsOf('2026-12-22')).toBe(DEADLINE);
  });

  it('uses the New York day for a payment late at night', () => {
    // 23:30 in New York on Thursday Dec 17 is already Friday in UTC
    expect(shipBy.shipByDayOf(order({ paidAt: '2026-12-18T04:30:00.000Z' }))).toBe('2026-12-22');
  });

  it('skips weekends and US federal holidays, like the ship-by dates at checkout', () => {
    // Paid Tuesday Dec 22: Wed 23, Thu 24, (Fri 25 Christmas), Mon 28
    expect(shipBy.shipByDayOf(order({ paidAt: '2026-12-22T15:00:00.000Z' }))).toBe('2026-12-28');
    // Paid Saturday Dec 19: Mon 21, Tue 22, Wed 23
    expect(shipBy.shipByDayOf(order({ paidAt: '2026-12-19T15:00:00.000Z' }))).toBe('2026-12-23');
  });

  it('counts from the "Ship after" day the buyer chose', () => {
    expect(shipBy.shipByDayOf(order({ shipAfter: '2026-12-21' }))).toBe('2026-12-24');
    // A "Ship after" day before the payment changes nothing
    expect(shipBy.shipByDayOf(order({ shipAfter: '2026-12-10' }))).toBe('2026-12-22');
  });

  it('ends the ship-by day at midnight in New York, summer time too', () => {
    expect(new Date(shipBy.deadlineMsOf('2027-03-15')).toISOString()).toBe(
      '2027-03-16T04:00:00.000Z'
    );
  });

  it('has no ship-by date for an order that was never paid', () => {
    expect(shipBy.shipByDayOf(order({ paidAt: null }))).toBeNull();
  });
});

describe('late orders', () => {
  it('is not late before the ship-by day ends', () => {
    expect(core.lateOrderOf(order(), options(DEADLINE - 1))).toBeNull();
  });

  it('is late once the ship-by day ends without being marked shipped', () => {
    const late = core.lateOrderOf(order(), options(DEADLINE));
    expect(late).toMatchObject({
      reason: 'not-shipped',
      lateAt: DEADLINE,
      shipByDay: '2026-12-22',
    });
  });

  it('is not late when marked shipped by the end of the ship-by day', () => {
    const shipped = order({ shippedAt: '2026-12-23T04:59:00.000Z' });
    expect(core.lateOrderOf(shipped, options(DEADLINE + 5 * DAY))).toBeNull();
  });

  it('is not late when shipped inside the day the seller added ("Need one more day?")', () => {
    const extended = order({
      shippedAt: '2026-12-23T20:00:00.000Z',
      metadata: { capeswapShipBy: { extraDays: 1, shipBy: '2026-12-23' } },
    });
    expect(shipBy.shipByDayOf(extended)).toBe('2026-12-23');
    expect(core.lateOrderOf(extended, options(DEADLINE + 5 * DAY))).toBeNull();
    // Only one day can be added, whatever the metadata says
    const odd = order({ metadata: { capeswapShipBy: { extraDays: 5 } } });
    expect(shipBy.shipByDayOf(odd)).toBe('2026-12-23');
  });

  it('is late when marked shipped after the ship-by day', () => {
    const shipped = order({ shippedAt: '2026-12-23T05:00:00.000Z' });
    expect(core.lateOrderOf(shipped, options(DEADLINE + DAY)).reason).toBe('shipped-late');
  });

  it('counts an order shipped without a tracking number as not shipped, where tracking is asked', () => {
    const noTracking = order({ shippedAt: '2026-12-18T15:00:00.000Z' });
    const opts = options(DEADLINE + DAY, { trackingFromVersion: 3 });
    expect(core.lateOrderOf(noTracking, opts).reason).toBe('no-tracking');
    const withTracking = order({
      shippedAt: '2026-12-18T15:00:00.000Z',
      metadata: { capeswapTracking: { carrier: 'usps', number: '9400100000000000000000' } },
    });
    expect(core.lateOrderOf(withTracking, opts)).toBeNull();
    // An older order, whose "Mark as shipped" window didn't ask for tracking
    expect(
      core.lateOrderOf(order({ shippedAt: '2026-12-18T15:00:00.000Z', processVersion: 2 }), opts)
    ).toBeNull();
    // While launch basics Build 5 is off, no order asks for it
    expect(core.lateOrderOf(noTracking, options(DEADLINE + DAY))).toBeNull();
  });

  it('counts an order cancelled after the ship-by day while not shipped', () => {
    const cancelled = order({ cancelledAt: '2026-12-31T15:00:00.000Z' });
    expect(core.lateOrderOf(cancelled, options(DEADLINE + 30 * DAY)).reason).toBe('cancelled');
  });

  it('does not count an order cancelled before the ship-by day ended, unless the owner marked it', () => {
    const cancelled = order({
      cancelledAt: '2026-12-18T15:00:00.000Z',
      cancel: 'transition/cancel',
    });
    expect(core.lateOrderOf(cancelled, options(DEADLINE + DAY))).toBeNull();
    const marked = order({
      cancelledAt: '2026-12-18T15:00:00.000Z',
      cancel: 'transition/cancel',
      metadata: { capeswapLate: { sellerCancel: { at: '2026-12-19T00:00:00.000Z' } } },
    });
    const late = core.lateOrderOf(marked, options(DEADLINE + DAY));
    expect(late.reason).toBe('seller-cancel');
    expect(late.lateAt).toBe(Date.parse('2026-12-18T15:00:00.000Z'));
  });

  it('leaves out local pickup and orders paid before the count started', () => {
    expect(
      core.lateOrderOf(order({ deliveryMethod: 'pickup' }), options(DEADLINE + DAY))
    ).toBeNull();
    expect(core.lateOrderOf(order(), { now: DEADLINE + DAY, countFrom: '2026-12-18' })).toBeNull();
    // Without a start day nothing counts
    expect(core.lateOrderOf(order(), { now: DEADLINE + DAY, countFrom: null })).toBeNull();
  });

  it('counts the late orders of the last 90 days, without the ones the owner took away', () => {
    const txs = [
      order({ id: 'a1' }),
      order({ id: 'a2', metadata: { capeswapLate: { removed: { at: '2026-12-24T00:00:00Z' } } } }),
      order({ id: 'a3', shippedAt: '2026-12-18T15:00:00.000Z' }),
      order({ id: 'a4', paidAt: '2026-12-02T15:00:00.000Z' }),
    ];
    const result = core.lateShippingOf(txs, options(DEADLINE + DAY));
    expect(result.orders.map(o => o.id)).toEqual(['a1', 'a2', 'a4']);
    expect(result.counted.map(o => o.id)).toEqual(['a1', 'a4']);
    expect(result.late90).toBe(2);
    // 90 days after a4 was late, it drops out
    const later = core.lateShippingOf(txs, options(Date.parse('2027-03-10T00:00:00Z')));
    expect(later.counted.map(o => o.id)).toEqual(['a1']);
  });
});

describe('the pause', () => {
  const NOW = Date.parse('2027-01-10T12:00:00.000Z');
  const iso = ms => new Date(ms).toISOString();

  it('starts a 30-day pause when an order is counted and the count reaches 3', () => {
    expect(core.nextPauseStep({ pause: null, late90: 2, newlyCounted: 1, now: NOW })).toEqual({
      action: 'none',
    });
    expect(core.nextPauseStep({ pause: null, late90: 3, newlyCounted: 1, now: NOW })).toEqual({
      action: 'pause',
      until: iso(NOW + 30 * DAY),
    });
    // No new late order: no new pause from the same orders
    expect(core.nextPauseStep({ pause: null, late90: 3, newlyCounted: 0, now: NOW }).action).toBe(
      'none'
    );
  });

  it('keeps a pause as it is when another order is late, until the count reaches 5', () => {
    const pause = { level: 'paused', since: iso(NOW - DAY), until: iso(NOW + 29 * DAY) };
    expect(core.nextPauseStep({ pause, late90: 4, newlyCounted: 1, now: NOW }).action).toBe('none');
    expect(core.nextPauseStep({ pause, late90: 5, newlyCounted: 1, now: NOW }).action).toBe('end');
  });

  it('opens the listings again when the 30 days are over', () => {
    const pause = { level: 'paused', since: iso(NOW - 31 * DAY), until: iso(NOW - DAY) };
    expect(core.nextPauseStep({ pause, late90: 3, newlyCounted: 0, now: NOW }).action).toBe(
      'reopen'
    );
  });

  it('never ends a pause at 5 by itself', () => {
    const pause = { level: 'ended', since: iso(NOW - 100 * DAY), until: null };
    expect(core.nextPauseStep({ pause, late90: 0, newlyCounted: 0, now: NOW }).action).toBe('none');
    expect(core.isPausedNow({ sellingPause: pause }, NOW)).toBe(true);
  });

  it('reads a saved pause', () => {
    expect(core.pauseOf({})).toBeNull();
    expect(core.pauseOf({ sellingPause: { level: 'odd' } })).toBeNull();
    const until = iso(NOW + DAY);
    expect(core.isPausedNow({ sellingPause: { level: 'paused', until } }, NOW)).toBe(true);
    expect(core.isPausedNow({ sellingPause: { level: 'paused', until } }, NOW + 2 * DAY)).toBe(
      false
    );
  });

  it('says where the seller stands: 1 of 3, then 3 of 5', () => {
    expect(core.standingOf(1)).toEqual({ count: 1, of: 3, next: 'pause' });
    expect(core.standingOf(3)).toEqual({ count: 3, of: 5, next: 'end' });
    expect(core.standingOf(5)).toEqual({ count: 5, of: 5, next: 'end' });
    expect(core.standingOf(6)).toEqual({ count: 6, of: 5, next: 'over' });
  });
});
