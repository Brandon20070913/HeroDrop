import { reportWindowOf, timeLeftOf } from './capeswapReportWindowCore';

const HOUR = 60 * 60 * 1000;
const ARRIVED = '2026-12-05T12:00:00.000Z';
const base = {
  lastTransition: 'transition/mark-delivered',
  deliveryMethod: 'shipping',
  reportDays: 3,
};

describe('reportWindowOf (fix #19)', () => {
  it('waits for "It arrived" while the order is on its way', () => {
    expect(reportWindowOf({ ...base, metadata: {}, now: Date.parse(ARRIVED) })).toEqual({
      status: 'waiting',
    });
  });

  it('counts 3 days from the moment it arrived', () => {
    const now = Date.parse(ARRIVED) + 18 * HOUR;
    const state = reportWindowOf({ ...base, metadata: { capeswapArrivedAt: ARRIVED }, now });
    expect(state.status).toBe('open');
    expect(timeLeftOf(state.msLeft)).toEqual({ days: 2, hours: 6 });
  });

  it('ends after 3 days', () => {
    const now = Date.parse(ARRIVED) + 72 * HOUR;
    const state = reportWindowOf({ ...base, metadata: { capeswapArrivedAt: ARRIVED }, now });
    expect(state.status).toBe('ended');
    expect(new Date(state.endsAt).toISOString()).toBe('2026-12-08T12:00:00.000Z');
  });

  it('shows nothing for pickups and for orders not on their way', () => {
    const now = Date.parse(ARRIVED);
    expect(reportWindowOf({ ...base, deliveryMethod: 'pickup', now }).status).toBe('none');
    expect(
      reportWindowOf({ ...base, lastTransition: 'transition/mark-received', now }).status
    ).toBe('none');
    expect(reportWindowOf({ ...base, lastTransition: 'transition/dispute', now }).status).toBe(
      'none'
    );
  });
});

describe('timeLeftOf', () => {
  it('counts a started hour as a whole one', () => {
    expect(timeLeftOf(3 * 24 * HOUR - 5)).toEqual({ days: 3, hours: 0 });
    expect(timeLeftOf(2 * 24 * HOUR + 5 * HOUR + 1)).toEqual({ days: 2, hours: 6 });
    expect(timeLeftOf(30 * 60 * 1000)).toEqual({ days: 0, hours: 1 });
    expect(timeLeftOf(-5)).toEqual({ days: 0, hours: 0 });
  });
});
